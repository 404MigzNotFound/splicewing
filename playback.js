import {draw} from './drawing.js'
import {durationOf,words,censorWord} from './story.js'
import {landscape} from './landscape.js'
import {local,api} from './vault.js'

function waitFor(media,name,signal,ms=17000){
  return new Promise((resolve,reject)=>{
    const end=e=>{
      for(const type of [name,'error'])media.removeEventListener(type,end)
      signal?.removeEventListener('abort',end)
      clearTimeout(timer)
      if(e?.type===name)resolve()
      else reject(signal?.reason||Error('Media unavailable. Try a browser-compatible MP4 or WebM.'))
    }
    const timer=setTimeout(end,ms)
    signal?.addEventListener('abort',end,{once:true})
    for(const type of [name,'error'])media.addEventListener(type,end,{once:true})
  })
}
export const videoElement=()=>Object.assign(document.createElement('video'),{playsInline:true,preload:'auto'})
export async function loadSource(v,src){
  v.src=src
  await waitFor(v,'loadeddata')
  if(!Number.isFinite(v.duration)){
    v.currentTime=1e9;await waitFor(v,'seeked')
    const length=Number.isFinite(v.duration)?v.duration:v.currentTime
    v.currentTime=0;await waitFor(v,'seeked')
    return length
  }
  return v.duration
}
function beep(ctx,node,kind,seconds,db){
  const osc=ctx.createOscillator(), gain=ctx.createGain()
  const t=ctx.currentTime
  osc.frequency.value=kind==='beep'?820:kind==='hit'?125:520
  if(kind!=='beep')osc.frequency.exponentialRampToValueAtTime(kind==='hit'?44:180,t+seconds)
  gain.gain.value=10**(db/20)
  gain.gain.exponentialRampToValueAtTime(.0001,t+seconds)
  osc.connect(gain);gain.connect(node);osc.start();osc.stop(t+seconds)
}
const outputType=()=>['video/mp4;codecs=avc1.42E028,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(v=>window.MediaRecorder?.isTypeSupported(v))

export class Player {
  constructor(canvas){
    this.canvas=canvas
    this.g=canvas.getContext('2d',{alpha:false})
    this.v=videoElement()
    this.scene=landscape()
    this.music=new Audio()
    this.music.loop=true
    this.face=null
    if(window.FaceDetector)try{this.detector=new FaceDetector({fastMode:true,maxDetectedFaces:1})}catch{}
  }
  setMusic(file){
    this.music.pause()
    if(this.track)URL.revokeObjectURL(this.track)
    this.track=file?URL.createObjectURL(file):null
    if(this.track)this.music.src=this.track
    else this.music.removeAttribute('src')
  }
  async load(p,file){
    this.stop()
    if(this.src)URL.revokeObjectURL(this.src)
    this.src=null;this.face=null
    this.p=p
    this.v.removeAttribute('src');this.v.load()
    if(file){
      this.src=URL.createObjectURL(file)
      const duration=await loadSource(this.v,this.src)
      if(!Number.isFinite(duration)||duration<.1)throw Error('No readable video.')
      if(p.duration&&duration+.02<p.duration)throw Error('Video is shorter than this project.')
      p.duration=duration
    }
  }
  resize(format){
    const [w,h]=format==='horizontal'?[1920,1080]:[1080,1920]
    if(this.canvas.width!==w||this.canvas.height!==h){
      this.canvas.width=w;this.canvas.height=h
    }
  }
  async seek(at,signal){
    if(!this.src)return
    if(Math.abs(this.v.currentTime-at)<.001&&!this.v.seeking&&this.v.readyState>=2)return
    this.v.currentTime=at
    await waitFor(this.v,'seeked',signal)
  }
  paint(seg,at,elapsed,total,raw=false){
    const frame=this.src?this.v:this.scene(at)
    if(this.src&&!this.v.videoWidth)return
    if(this.src&&this.detector&&!this.pending&&['face','split'].includes(seg.c.style.layout)&&performance.now()-(this.lastFace||0)>400){
      this.pending=true;this.lastFace=performance.now()
      const source=this.src
      this.detector.detect(frame).then(faces=>{
        const b=faces[0]?.boundingBox
        if(b&&source===this.src)this.face={x:(b.x+b.width/2)/frame.videoWidth,y:(b.y+b.height/2)/frame.videoHeight}
      }).catch(()=>{this.detector=null}).finally(()=>{this.pending=false})
    }
    draw(this.g,frame,this.p,seg,at,elapsed,total,raw,this.face)
  }
  stop(){this.run?.abort();this.v.pause();this.music.pause()}
  async audio(){
    if(!this.ctx){
      const ctx=this.ctx=new AudioContext()
      this.mix=ctx.createGain()
      this.voice=ctx.createGain();this.bed=ctx.createGain()
      ctx.createMediaElementSource(this.v).connect(this.voice).connect(this.mix)
      ctx.createMediaElementSource(this.music).connect(this.bed).connect(this.mix)
      this.mix.connect(ctx.destination)
    }
    await this.ctx.resume()
  }
  async play(tracks,{record=false,raw=false,format,onFrame=()=>{},signal:external}={}){
    if(this.run)throw Error('Stop the current preview first.')
    if(!tracks.length)throw Error('Nothing remains after cuts.')
    if(!this.src&&!this.p.demo)throw Error('Attach a matching source before playing or exporting.')
    this.run=new AbortController()
    const {signal}=this.run
    const cancel=()=>this.stop()
    external?.addEventListener('abort',cancel)
    const total=durationOf(tracks)
    this.resize(format||tracks[0].c.style.format)
    let stream,destination,recorder,finished,elapsed=0
    const chunks=[]
    this.warnings=[]
    let meter,levels,peak=0,blank=0,checked=0,checkAt=0
    const thumbnail=document.createElement('canvas')
    thumbnail.width=24;thumbnail.height=16
    const probe=thumbnail.getContext('2d',{willReadFrequently:true})
    function inspect(canvas,seconds){
      if(seconds<checkAt)return
      checkAt=seconds+.25
      if(meter){
        meter.getFloatTimeDomainData(levels)
        for(const sample of levels)peak=Math.max(peak,Math.abs(sample))
      }
      probe.drawImage(canvas,0,0,24,16)
      const data=probe.getImageData(0,0,24,16).data
      let lit=0
      for(let i=0;i<data.length;i+=4)if(data[i]+data[i+1]+data[i+2]>45)lit++
      checked++
      if(lit<14)blank++
    }
    const blink=()=>{if(document.hidden&&record)this.stop()}
    document.addEventListener('visibilitychange',blink)
    try{
      await this.audio()
      signal.throwIfAborted()
      if(record){
        const mime=outputType()
        if(!mime||!this.canvas.captureStream)throw Error('Use desktop Chrome or Edge to export.')
        stream=this.canvas.captureStream(30)
        if(tracks.some(s=>!s.muted&&!s.card)){
          destination=this.ctx.createMediaStreamDestination()
          meter=this.ctx.createAnalyser()
          meter.fftSize=4096;levels=new Float32Array(meter.fftSize)
          this.mix.connect(meter)
          this.mix.connect(destination)
          stream.addTrack(destination.stream.getAudioTracks()[0])
        }
        recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6800000})
        finished=new Promise(resolve=>{recorder.onstop=resolve})
        recorder.onerror=()=>this.stop()
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      }
      for(const seg of tracks){
        signal.throwIfAborted()
        const s=seg.c.style
        const span=seg.end-seg.start
        const clipTime=seg.offset??elapsed
        const clipLength=tracks[0].c===tracks.at(-1).c?total+(tracks[0].offset||0):tracks.reduce((v,t)=>v+(t.c===seg.c&&!t.card?t.end-t.start:0),0)
        const still=seg.card||seg.freeze||!this.src
        const silent=seg.muted||seg.card
        if(!seg.card)await this.seek(seg.start,signal)
        signal.throwIfAborted()
        this.paint(seg,seg.start,clipTime,clipLength,raw)
        this.mix.gain.value=silent?0:1
        this.voice.gain.cancelScheduledValues(this.ctx.currentTime)
        this.voice.gain.value=silent||still?0:1
        this.bed.gain.cancelScheduledValues(this.ctx.currentTime);this.bed.gain.value=0
        if(!raw&&this.track&&s.track&&!silent){
          this.music.currentTime=elapsed%(this.music.duration||1)
          await this.music.play()
        }
        const marked=raw||s.censor==='keep'?[]:words(this.p.cues.filter(r=>r.end>seg.start&&r.start<seg.end)).filter(w=>censorWord(w.text))
        const sounds=raw?[]:seg.c.effects.filter(e=>e.kind==='Sound'&&e.at>=seg.start&&e.at<seg.end)
        if(!raw&&s.autoEffects)for(const at of seg.accents||[]){
          if(at>=seg.start&&at<seg.end&&Math.abs(at-seg.c.peak)>.25)sounds.push({at,text:'pop'})
        }
        if(!raw&&s.sound!=='off'&&seg.c.peak>=seg.start&&seg.c.peak<seg.end)sounds.push({at:seg.c.peak,text:s.sound})
        if(!still&&!silent){
          const now=this.ctx.currentTime
          for(const word of marked){
            this.voice.gain.setValueAtTime(0,now+Math.max(0,word.start-seg.start-.08))
            this.voice.gain.setValueAtTime(1,now+Math.max(0,word.end-seg.start+.08))
          }
          this.voice.gain.setValueAtTime(0,now+span)
        }
        if(recorder?.state==='inactive')recorder.start(500)
        else if(recorder?.state==='paused')recorder.resume()
        if(!still)await this.v.play()
        signal.throwIfAborted()
        const begin=performance.now()
        const fired=new Set()
        await new Promise((resolve,reject)=>{
          let frame
          const done=error=>{
            cancelAnimationFrame(frame);signal.removeEventListener('abort',abort)
            if(error)reject(error);else resolve()
          }
          const abort=()=>done(signal.reason)
          signal.addEventListener('abort',abort,{once:true})
          const step=()=>{
            try{
              const t=still?(performance.now()-begin)/1000:Math.max(0,this.v.currentTime-seg.start)
              if(t>=span||(!still&&this.v.ended))return done()
              if((performance.now()-begin)/1000>t+14)return done(Error('Decoder stalled.'))
              const at=seg.start+(seg.freeze?0:t)
              if(!silent&&!seg.freeze&&!raw){
                for(const e of sounds)if(at>=e.at&&!fired.has(e)){fired.add(e);beep(this.ctx,this.mix,e.text,.18,s.db)}
                if(s.censor==='beep')for(const w of marked)if(at>=w.start&&at<w.end&&!fired.has(w)){fired.add(w);beep(this.ctx,this.mix,'beep',Math.max(.12,w.end-at),-18)}
                if(s.track&&this.track)this.bed.gain.setTargetAtTime(this.p.cues.some(w=>w.start<=at&&at<w.end)?s.volume*.26:s.volume,this.ctx.currentTime,.055)
              }
              this.paint(seg,at,clipTime+t,clipLength,raw)
              if(record)inspect(this.canvas,elapsed+t)
              onFrame(at,elapsed+t,total)
              frame=requestAnimationFrame(step)
            }catch(err){done(err)}
          }
          step()
        })
        this.v.pause();this.music.pause()
        this.mix.gain.value=0
        elapsed+=span
        if(recorder?.state==='recording'&&seg!==tracks.at(-1))recorder.pause()
      }
      if(record){
        recorder.stop();await finished
        signal.throwIfAborted()
        if(!chunks.length)throw Error('No frames were recorded.')
        if(this.src&&meter&&peak<.0008)this.warnings.push('Check silent audio')
        if(checked&&blank/checked>.85)this.warnings.push('Check dark picture')
        const blob=new Blob(chunks,{type:recorder.mimeType.split(';')[0]})
        // Chrome can emit VP9 / Opus inside an MP4 container. Only skip
        // transcoding when the recorder identifies compatible codecs.
        const nativeMP4=blob.type==='video/mp4'&&/avc[13]/i.test(recorder.mimeType)&&(!destination||/mp4a/i.test(recorder.mimeType))
        if(local&&!nativeMP4)return await api('convert',blob,signal)
        return blob
      }
    }finally{
      this.v.pause();this.music.pause()
      if(recorder&&recorder.state!=='inactive')recorder.stop()
      stream?.getTracks().forEach(t=>t.stop())
      if(destination)this.mix.disconnect(destination)
      if(meter)this.mix.disconnect(meter)
      this.run=null
      document.removeEventListener('visibilitychange',blink)
      external?.removeEventListener('abort',cancel)
    }
  }
}
