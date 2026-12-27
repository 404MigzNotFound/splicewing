"""Extract word timestamps in bounded windows with optional highlight-first scanning."""
import json
import math
import subprocess
import sys
import tempfile
from array import array

def run(*args):
    return subprocess.check_output(args, stderr=subprocess.DEVNULL)

def analyze(source, model, language, mode, start, end):
    if model not in ('tiny.en','tiny','base.en','base','small.en','small','medium'):
        raise ValueError('Unknown model')
    if language not in ('auto','en','tl','es'):
        raise ValueError('Unknown language')
    duration=float(run('ffprobe','-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration','-of','csv=p=0',source))
    stop=min(duration,end or duration)
    fast=(mode=='fast' or (mode=='auto' and duration>7200)) and not end
    # Stream low-rate PCM to capture one loudness measure per second.
    peaks=[]
    with subprocess.Popen(['ffmpeg','-nostdin','-loglevel','error','-protocol_whitelist','file,pipe','-ss',str(start),'-i',source,'-t',str(stop-start),'-ac','1','-ar','4000','-f','s16le','pipe:1'],stdout=subprocess.PIPE) as process:
        while data:=process.stdout.read(8000):
            samples=array('h',data)
            rms=math.sqrt(sum(v*v for v in samples[::8])/max(1,len(samples[::8])))
            peaks.append({'at':start+len(peaks)+.5,'energy':round(min(1,rms/6300),3)})
    windows=list(range(start,math.ceil(stop),60))
    if fast and len(windows)>3:
        weights=[max([s['energy'] for s in peaks[i:i+60]] or [0]) for i in range(0,len(peaks),60)]
        windows=[windows[max(range(i,min(i+7,len(weights))),key=weights.__getitem__)] for i in range(0,min(len(weights),len(windows)),7)]
    from faster_whisper import WhisperModel
    engine=WhisperModel(model,device='cpu',compute_type='int8')
    cues=[]
    detected=None
    with tempfile.TemporaryDirectory() as folder:
        for begin in windows:
            audio=folder+'/window.wav'
            run('ffmpeg','-nostdin','-loglevel','error','-y','-protocol_whitelist','file,pipe','-ss',str(begin),'-i',source,'-t',str(min(60,stop-begin)),'-ac','1','-ar','16000',audio)
            segments,info=engine.transcribe(audio,word_timestamps=True,language=None if language=='auto' else language,vad_filter=True)
            detected=info.language
            for segment in segments:
                tokens=[{'start':begin+w.start,'end':min(stop,begin+w.end),'text':w.word.strip()} for w in (segment.words or []) if w.word.strip() and begin+w.start<stop and w.end>w.start]
                if tokens:
                    cues.append({'text':' '.join(w['text'] for w in tokens),'start':tokens[0]['start'],'end':tokens[-1]['end'],'words':tokens})
    return dict(cues=cues,signals=peaks,language=detected,minutes=len(windows))

if __name__=='__main__':
    print(json.dumps(analyze(*sys.argv[1:5],*map(int,sys.argv[5:7]))))
