import {clock,clamp,hundredth,crop,parse,srt,highlight} from './clips.js'
import {landscape} from './landscape.js'

const $=id=>document.getElementById(id)
const screen=document.querySelector('canvas'),ctx=screen.getContext('2d',{alpha:false})
const video=document.querySelector('video'),scene=landscape()
const msg=text=>$('status').textContent=text
const sizes={'9:16':[720,1280],'1:1':[1080,1080],'16:9':[1280,720]}
const formats=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4']
const mime=formats.find(s=>window.MediaRecorder?.isTypeSupported(s))
const ext=mime?.includes('mp4')?'mp4':'webm'
let file,url,length,start,end,time,captions=[],playing=false,raf,origin,session=0
let recorder,outputURL,audio,source,audioOut,exporting=false,muted=false
let worker,draft,task=0,loading=false
const minGap=()=>Math.min(.1,length)
const format=t=>hundredth(t).toFixed(2)
function drawCaption(text){
  if($('style').value==='Off'||!text)return
  const w=screen.width,h=screen.height
  const style=$('style').value
  const top={Lower:.77,Middle:.5,Upper:.21}[$('align').value]*h
  const lines=[]
  let size=Math.min(w*.068,h*.075)
  do {
    lines.length=0
    ctx.font=(style==='Classic'?'600 ':'900 ')+size+'px Arial, sans-serif'
    let line=''
    for(const word of text.trim().split(/\s+/)){
      const candidate=line?line+' '+word:word
      if(line&&ctx.measureText(candidate).width>w*.84){lines.push(line);line=word}
      else line=candidate
    }
    lines.push(line)
    if(lines.length*size*1.24<h*.38||size<13)break
    size*=.88
  }while(true)
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.lineJoin='round'
  ctx.lineWidth=size*.13
  ctx.strokeStyle='#0a0d14'
  const step=size*1.24
  const y=clamp(top-lines.length*step/2,h*.04,h*.96-lines.length*step)
  lines.forEach((line,i)=>{
    const width=Math.min(ctx.measureText(line).width,w*.84)+size*.45
    const center=y+(i+.5)*step
    if(style==='Label'){
      ctx.fillStyle='#151723ef'
      ctx.fillRect((w-width)/2,center-step*.5,width,step)
    }else ctx.strokeText(line,w/2,center,w*.84)
    ctx.fillStyle=style==='Pop'&&i===lines.length-1?'#dcff7b':'white'
    ctx.fillText(line,w/2,center,w*.84)
  })
}
function paint(){
  const frame=file?video:scene(time)
  if(file&&video.readyState<2)return
  const rect=crop(frame.videoWidth||frame.width,frame.videoHeight||frame.height,screen.width/screen.height,Number($('focus').value)/100)
  ctx.drawImage(frame,...rect,0,0,screen.width,screen.height)
  const active=captions.filter(c=>c.start<=time&&time<c.end)
  drawCaption(active.map(c=>c.text).join(' '))
  $('now').textContent=clock(time)
  $('seek').value=time
  for(const line of $('list').children)line.classList.toggle('active',active.includes(line.item))
}
function frame(which){
  ;[screen.width,screen.height]=sizes[which]
  for(const button of document.querySelectorAll('[data-ratio]'))button.setAttribute('aria-pressed',button.dataset.ratio===which)
  $('size').textContent=screen.width+' × '+screen.height
  $('format').textContent=which
  paint()
}
function setPlaying(on){
  playing=on
  $('play').textContent=on?'Ⅱ':'▶'
  $('play').setAttribute('aria-label',on?'Pause':'Play')
}
function pause(){
  cancelAnimationFrame(raf)
  video.pause()
  setPlaying(false)
}
function seek(t){
  time=clamp(t,0,length)
  if(file)video.currentTime=time
  paint()
}
function tick(now){
  if(!playing)return
  time=Math.max(0,file?video.currentTime:(now-origin)/1000)
  if(time>=end||video.ended&&file){
    pause()
    time=end
    paint()
    if(exporting)finish(true)
    return
  }
  paint()
  if(exporting)document.querySelector('progress').value=(time-start)/(end-start)
  raf=requestAnimationFrame(tick)
}
async function play(){
  if(playing){pause();return}
  if(time<start||time>=end-.005)seek(start)
  const token=session
  setPlaying(true)
  try{
    if(file){await audio?.resume();await video.play()}
    if(!playing||token!==session)return
    origin=performance.now()-1000*time
    raf=requestAnimationFrame(tick)
  }catch{
    if(token!==session)return
    pause()
    if(exporting)finish(false)
    msg('Playback failed. Try another browser-compatible MP4 or WebM.')
  }
}
function updateTrim(){
  $('start').value=format(start)
  $('end').value=format(end)
  $('left').value=start
  $('right').value=end
  $('span').style.left=100*start/length+'%'
  $('span').style.right=100*(1-end/length)+'%'
  $('duration').textContent=format(end-start)+' s selected'
}
function trim(a,b,side){
  if(!Number.isFinite(a)||!Number.isFinite(b))return updateTrim()
  pause()
  cancelTask()
  const gap=minGap()
  if(side==='left')a=Math.min(a,b-gap)
  start=clamp(a,0,length-gap)
  end=clamp(b,start+gap,length)
  updateTrim()
  seek(side==='right'?end:start)
}
function marks(){
  $('cues').replaceChildren()
  for(const cue of captions){
    const mark=document.createElement('i')
    mark.style.left=100*cue.start/length+'%'
    mark.style.width=100*(cue.end-cue.start)/length+'%'
    $('cues').append(mark)
  }
  $('srt').disabled=!captions.length
  $('suggest').disabled=!captions.length
  paint()
}
function cueList(focus){
  $('list').replaceChildren()
  captions.sort((a,b)=>a.start-b.start)
  for(const c of captions){
    const row=document.createElement('div')
    row.item=c
    row.className='cue'
    row.innerHTML='<div class="row"><input class="stamp" type="number" step=".01" aria-label="Cue start in seconds">–<input class="stamp" type="number" step=".01" aria-label="Cue end in seconds"><button class="plain" title="Jump to caption">Go</button><button class="plain" aria-label="Delete caption">✕</button></div><textarea rows="2" maxlength="280" aria-label="Caption text"></textarea>'
    const [a,b]=row.querySelectorAll('input')
    const [jump,remove]=row.querySelectorAll('button')
    const input=row.querySelector('textarea')
    a.value=format(c.start); b.value=format(c.end)
    input.value=c.text
    input.oninput=()=>{c.text=input.value;paint()}
    a.onchange=b.onchange=()=>{
      const l=a.valueAsNumber,r=b.valueAsNumber
      if(l>=0&&r>l&&r<=length){c.start=l;c.end=r;marks()}
      else{a.value=format(c.start);b.value=format(c.end);msg('Enter a start and end within the source duration.')}
    }
    jump.onclick=()=>{pause();seek(c.start)}
    remove.onclick=()=>{captions.splice(captions.indexOf(c),1);cueList()}
    $('list').append(row)
    if(c===focus){input.focus();input.select()}
  }
  if(!captions.length)$('list').textContent='Add a caption at the playhead, import SRT or VTT, or transcribe speech.'
  marks()
}
async function thumbnails(token){
  const holder=$('frames')
  holder.replaceChildren()
  const thumbnail=document.createElement('video')
  thumbnail.muted=true
  thumbnail.playsInline=true
  if(file)thumbnail.src=url
  try{
    for(let i=0;i<10&&token===session;i++){
      const at=(i+.5)*length/10
      if(file)await new Promise((resolve,reject)=>{
        const timer=setTimeout(reject,4000)
        thumbnail.onseeked=()=>{clearTimeout(timer);resolve()}
        thumbnail.onerror=()=>{clearTimeout(timer);reject()}
        thumbnail.currentTime=at
      })
      if(token!==session)return
      const canvas=document.createElement('canvas')
      canvas.width=126;canvas.height=72
      const source=file?thumbnail:scene(at)
      canvas.getContext('2d').drawImage(source,...crop(source.videoWidth||source.width,source.videoHeight||source.height,126/72,.5),0,0,126,72)
      holder.append(canvas)
    }
  }catch{/* The trim controls work even without a filmstrip. */}
  finally{thumbnail.removeAttribute('src');thumbnail.load()}
}
function initialize(duration,rows){
  loading=false
  document.querySelector('main').inert=false
  length=end=duration;start=time=0
  captions=rows
  $('filename').textContent=file?file.name:'Afterglow · Demo'
  $('total').textContent=clock(length)
  $('demo').hidden=!file
  $('export').disabled=!mime||!screen.captureStream
  $('mute').disabled=!file
  $('transcribe').disabled=!file
  for(const id of ['left','right','seek','start','end'])$(id).max=length
  $('focus').value=50
  $('focusValue').textContent='50%'
  updateTrim();cueList();thumbnails(session);paint()
}
function resetSource(){
  session++
  pause();cancelTask()
  video.onloadeddata=video.onerror=null
  video.removeAttribute('src');video.load()
  if(url)URL.revokeObjectURL(url)
  file=url=null
}
function demo(){
  resetSource()
  initialize(18,[
    {start:0,end:4.5,text:'The last light of the day'},
    {start:4.5,end:9,text:'slips behind the ridge.'},
    {start:9,end:13.5,text:'For a moment the whole sky'},
    {start:13.5,end:18,text:'turns to gold.'}
  ])
  msg('Try the demo or drop a video here. Files stay on your device.')
}
function openVideo(next){
  if(!next||exporting||$('render').open)return
  if(!next.type.startsWith('video/'))return msg('Select a local video file.')
  resetSource()
  file=next
  loading=true
  document.querySelector('main').inert=true
  $('export').disabled=true
  msg('Reading video…')
  const failed=()=>{demo();msg('Could not decode this file. Try an MP4 or WebM supported by your browser.')}
  video.onerror=failed
  const token=session
  function ready(duration){
    if(session!==token)return
    if(!Number.isFinite(duration)||duration<.1||!video.videoWidth)return failed()
    video.onloadeddata=null
    video.currentTime=0
    initialize(duration,[])
    msg('Use the trim handles or press I and O to mark your clip.')
  }
  video.onloadeddata=()=>{
    if(video.duration!==Infinity)return ready(video.duration)
    // MediaRecorder may omit a WebM duration. Seek to the buffered end
    // once so the demuxer can discover it before enabling the trim handles.
    video.addEventListener('seeked',()=>ready(Number.isFinite(video.duration)?video.duration:video.currentTime),{once:true})
    video.currentTime=1e9
  }
  video.src=url=URL.createObjectURL(file)
}
function saveBlob(blob,name){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function cancelTask(){
  task++
  worker?.terminate()
  worker=draft=null
  $('cancelAI').hidden=$('applyAI').hidden=true
  $('aiStatus').textContent=''
  $('transcribe').disabled=!file
}
async function transcribe(){
  if(!file||loading)return
  cancelTask()
  const token=task
  const status=text=>$('aiStatus').textContent=text
  if(file.size>200*1024*1024||length>600)return status('Use a file up to 200 MB and 10 minutes for transcription. You can import an SRT instead.')
  $('cancelAI').hidden=false
  $('transcribe').disabled=true
  status('Decoding audio…')
  const fail=()=>{if(token===task){cancelTask();status('Transcription unavailable. Check audio support, memory and model access, or import an SRT.')}}
  try{
    const context=new OfflineAudioContext(1,1,16000)
    const raw=await context.decodeAudioData(await file.arrayBuffer())
    if(token!==task)return
    const from=Math.floor(start*16000),to=Math.min(raw.length,Math.ceil(end*16000))
    if(to<=from)throw Error('No audio')
    const samples=new Float32Array(to-from)
    for(let k=0;k<raw.numberOfChannels;k++){
      const channel=raw.getChannelData(k)
      for(let i=0;i<samples.length;i++)samples[i]+=channel[from+i]/raw.numberOfChannels
    }
    worker=new Worker('./speech.js',{type:'module'})
    worker.onerror=fail
    worker.onmessage=({data})=>{
      if(token!==task)return
      if(data.failed)return fail()
      if(data.status)return status(data.status)
      worker.terminate();worker=null
      draft={start,end,cues:data.cues}
      $('applyAI').hidden=!data.cues.length
      $('transcribe').disabled=false
      status(data.cues.length?'Replace overlapping captions with this draft?\n'+data.cues.map(c=>clock(c.start)+' '+c.text).join('\n'):'No speech found.')
    }
    worker.postMessage({samples,offset:start,duration:end-start},[samples.buffer])
  }catch{fail()}
}
function finish(keep){
  if(!exporting)return
  exporting=false;pause()
  if(recorder&&recorder.state!=='inactive'){
    if(!keep)recorder.onstop=null
    recorder.stop()
  }
  recorder?.stream.getTracks().forEach(track=>track.stop())
  if(audioOut)source.disconnect(audioOut)
  audioOut=recorder=null
  if(!keep)$('render').close()
}
async function render(){
  if(!mime||loading||exporting)return
  pause()
  exporting=true
  const token=session
  const dialog=$('render')
  const progress=document.querySelector('progress')
  progress.value=0
  $('download').hidden=true
  $('cancel').textContent='Cancel'
  $('title').textContent='Exporting '+ext.toUpperCase()
  $('info').textContent='Keep this tab visible while the clip plays. Export runs in real time.'
  dialog.showModal()
  try{
    if(file&&!muted){
      audio??=new AudioContext()
      await audio.resume()
      if(!exporting)return
      if(!source){source=audio.createMediaElementSource(video);source.connect(audio.destination)}
    }
    seek(start)
    if(file&&video.seeking)await new Promise((resolve,reject)=>{
      const timer=setTimeout(reject,5000)
      video.addEventListener('seeked',()=>{clearTimeout(timer);resolve()},{once:true})
    })
    if(!exporting||session!==token)return
    paint()
    const stream=screen.captureStream(30)
    if(file&&!muted){
      audioOut=audio.createMediaStreamDestination()
      source.connect(audioOut)
      stream.addTrack(audioOut.stream.getAudioTracks()[0])
    }
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5500000})
    const chunks=[]
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    recorder.onerror=()=>{finish(false);msg('Recording failed. Try a shorter clip or another browser.')}
    recorder.onstop=()=>{
      if(!chunks.length){dialog.close();msg('No video was captured. Try another browser.');return}
      if(outputURL)URL.revokeObjectURL(outputURL)
      outputURL=URL.createObjectURL(new Blob(chunks,{type:mime}))
      const download=$('download')
      download.href=outputURL
      download.download='splicewing-'+Date.now()+'.'+ext
      download.hidden=false
      $('title').textContent='Clip ready'
      $('info').textContent=screen.width+' × '+screen.height+' · '+format(end-start)+' s · '+ext.toUpperCase()
      progress.value=1
      $('cancel').textContent='Close'
    }
    recorder.start(500)
    paint()
    await play()
  }catch{
    finish(false)
    msg('Unable to record in this browser. Try desktop Chrome or Edge.')
  }
}
$('cancel').onclick=()=>{finish(false);$('render').close()}
$('render').oncancel=()=>finish(false)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&exporting){finish(false);msg('Export stopped when the tab was hidden. Keep it visible to record every frame.')}
})
$('import').onclick=()=>$('file').click()
$('file').onchange=e=>{openVideo(e.target.files[0]);e.target.value=''}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();openVideo(e.dataTransfer.files[0])}
$('demo').onclick=demo
$('play').onclick=()=>{if(!loading)play()}
$('mute').onclick=()=>{
  video.muted=muted=!muted
  $('mute').textContent=muted?'Unmute':'Mute'
  $('mute').setAttribute('aria-pressed',muted)
}
video.onseeked=()=>{if(file&&!playing)paint()}
$('back').onclick=()=>{pause();seek(time-1)}
$('forward').onclick=()=>{pause();seek(time+1)}
$('seek').oninput=e=>{pause();seek(e.target.valueAsNumber)}
$('setIn').onclick=()=>trim(time,end,'left')
$('setOut').onclick=()=>trim(start,time,'right')
$('reset').onclick=()=>trim(0,length)
$('left').oninput=$('start').onchange=e=>trim(e.target.valueAsNumber,end,'left')
$('right').oninput=$('end').onchange=e=>trim(start,e.target.valueAsNumber,'right')
$('style').onchange=$('align').onchange=paint
$('focus').oninput=e=>{$('focusValue').textContent=e.target.value+'%';paint()}
for(const button of document.querySelectorAll('[data-ratio]'))button.onclick=()=>frame(button.dataset.ratio)
$('add').onclick=()=>{
  pause()
  const at=Math.min(time,length-minGap())
  const cue={start:at,end:Math.min(length,at+3),text:'New caption'}
  captions.push(cue)
  seek(at);cueList(cue)
}
$('loadSubs').onclick=()=>$('subs').click()
$('subs').onchange=async e=>{
  const upload=e.target.files[0],token=session
  e.target.value=''
  if(!upload)return
  if(upload.size>2000000)return msg('Choose an SRT or VTT under 2 MB.')
  const cues=parse(await upload.text(),length)
  if(session!==token)return
  if(!cues.length||cues.length>3000)return msg('Choose a timed SRT or VTT with 1 to 3,000 cues inside the video.')
  if(captions.length&&!confirm('Replace the current captions with '+cues.length+' imported cues?'))return
  cancelTask();captions=cues;cueList()
  msg(cues.length+' captions imported.')
}
$('srt').onclick=()=>{
  const body=srt(captions,start,end)
  if(!body)return msg('No captions overlap this clip.')
  saveBlob(new Blob([body],{type:'text/plain;charset=utf-8'}),'splicewing.srt')
}
$('suggest').onclick=()=>{
  const pick=highlight(captions,length)
  if(!pick)return msg('Add captions to find a highlight.')
  trim(pick.start,pick.end)
  msg('Selected '+clock(start)+' to '+clock(end)+'. Press Play to review it.')
}
$('transcribe').onclick=transcribe
$('cancelAI').onclick=cancelTask
$('applyAI').onclick=()=>{
  captions=captions.filter(c=>c.end<=draft.start||c.start>=draft.end).concat(draft.cues)
  cancelTask();cueList();msg('Draft applied. Review caption text and timing before exporting.')
}
$('export').onclick=render
document.onkeydown=e=>{
  if(loading||e.ctrlKey||e.altKey||e.metaKey||$('render').open||e.target.matches('input,textarea,select,button,summary,a'))return
  const id={' ':'play',i:'setIn',o:'setOut',k:'play',m:'mute'}[e.key.toLowerCase()]
  if(id){e.preventDefault();$(id).click()}
}
demo()
frame('9:16')
if(!mime||!screen.captureStream)msg('Video recording unavailable here. Try Chrome or Edge. You can still edit and save captions.')
