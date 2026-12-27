import {setupClipping} from './workspace.js?v=3'
import {fitFrame} from './drawing.js'
import {archive} from './archive.js'
import {cleanCaptions,mustMute} from './planner.js'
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
let outputURL,audio,source,exporting=false,muted=false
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
  $('now').textContent=clock(time)
  $('seek').value=time
  auto.playhead(time)
  const active=captions.filter(c=>c.start<=time&&time<c.end)
  for(const line of $('list').children)line.classList.toggle('active',active.includes(line.item))
  if(auto.planOnly)return
  const frame=file?video:scene(time)
  if(file&&video.readyState<2)return
  if($('quickLayout').value==='crop'){
    const rect=crop(frame.videoWidth||frame.width,frame.videoHeight||frame.height,screen.width/screen.height,Number($('focus').value)/100)
    ctx.drawImage(frame,...rect,0,0,screen.width,screen.height)
  }else fitFrame(ctx,frame,$('quickLayout').value)
  drawCaption(cleanCaptions(active,auto.flags).map(c=>c.text).join(' '))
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
    if(exporting)finish(true)
    else paint()
    return
  }
  paint()
  if(exporting)document.querySelector('progress').value=(time-start)/(end-start)
  raf=requestAnimationFrame(tick)
}
async function play(){
  if(playing){pause();return}
  if(time<start||time>=end-.005)seek(start)
  const token=session,run=job
  setPlaying(true)
  try{
    if(file){await audio?.resume();await video.play()}
    if(!playing||token!==session||run!==job)return
    origin=performance.now()-1000*time
    raf=requestAnimationFrame(tick)
  }catch{
    if(token!==session||run!==job)return
    pause()
    if(exporting)finish(false)
    msg('Playback failed. Try another browser-compatible MP4 or WebM.')
  }
}
function updateSound(){
  const locked=mustMute({start,end},auto.flags)
  video.muted=muted||locked
  $('mute').disabled=!file||locked
  $('mute').textContent=locked?'Flag muted':muted?'Unmute':'Mute'
  $('mute').setAttribute('aria-pressed',video.muted)
}
function updateTrim(){
  updateSound()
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
  auto.invalidate()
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
    input.oninput=()=>{c.text=input.value;auto.invalidate();paint()}
    a.onchange=b.onchange=()=>{
      const l=a.valueAsNumber,r=b.valueAsNumber
      if(l>=0&&r>l&&r<=length){c.start=l;c.end=r;auto.invalidate();marks()}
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
function initialize(duration,rows,options={}){
  loading=false
  document.querySelector('main').inert=false
  length=end=duration;start=time=0
  captions=rows
  $('filename').textContent=file?file.name:options.planOnly?'YouTube · '+options.yt:'Afterglow · Demo'
  $('total').textContent=clock(length)
  $('demo').hidden=!file&&!options.planOnly
  $('export').disabled=!!options.planOnly||!mime||!screen.captureStream
  $('mute').disabled=!file
  $('transcribe').disabled=!file
  for(const id of ['left','right','seek','start','end'])$(id).max=length
  $('focus').value=50
  $('focusValue').textContent='50%'
  cueList()
  auto.open(options)
  updateTrim()
  if(auto.planOnly)$('frames').replaceChildren()
  else thumbnails(session)
  paint()
}
function resetSource(){
  auto.cancel()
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
function openPlan(rows,options){
  resetSource()
  initialize(options.duration||Math.max(...rows.map(row=>row.end)),rows,options)
  msg('Review timestamps on YouTube. Attach the matching source file for video export.')
}
function openVideo(next,options={}){
  if(!next||exporting||document.querySelector('dialog[open]'))return
  if(!next.type.startsWith('video/'))return msg('Select a local video file.')
  resetSource()
  file=next
  loading=true
  document.querySelector('main').inert=true
  $('export').disabled=true
  msg('Reading video…')
  const token=session
  function failed(){
    if(token!==session)return
    if(exporting){stopExport();return msg('Unable to decode this part of the video.')}
    if(options.rows){
      openPlan(options.rows,{...options,planOnly:true})
      $('progressText').textContent='This file is shorter than the plan or cannot be decoded. Attach a matching video.'
      return
    }
    demo();msg('Could not decode this file. Try an MP4 or WebM supported by your browser.')
  }
  video.onerror=failed
  const timeout=setTimeout(()=>{if(loading&&token===session)failed()},20000)
  function ready(duration){
    clearTimeout(timeout)
    if(session!==token)return
    if(!Number.isFinite(duration)||duration<.1||!video.videoWidth||duration<options.duration)return failed()
    video.onloadeddata=null
    video.currentTime=0
    initialize(duration,options.rows||[],options)
    msg('Use Find clips or press I and O to mark your own selection.')
  }
  video.onloadeddata=()=>{
    if(video.duration!==Infinity)return ready(video.duration)
    // A captured WebM may omit its duration until the decoder seeks to the end.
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

let pendingSpeech
function cancelTask(){
  task++
  worker?.terminate()
  worker=draft=null
  pendingSpeech?.([]);pendingSpeech=null
  $('cancelAI').hidden=$('applyAI').hidden=true
  $('aiStatus').textContent=''
  $('transcribe').disabled=!file
}
async function speech(left,right,status){
  const token=task
  if(!file||file.size>200*1024*1024||length>600){
    status('Use a file up to 200 MB and 10 minutes for transcription. You can import an SRT instead.')
    return []
  }
  status('Decoding audio…')
  try{
    const context=new OfflineAudioContext(1,1,16000)
    const raw=await context.decodeAudioData(await file.arrayBuffer())
    if(token!==task)return []
    const from=Math.floor(left*16000),to=Math.min(raw.length,Math.ceil(right*16000))
    if(to<=from)throw Error('No audio')
    const samples=new Float32Array(to-from)
    for(let k=0;k<raw.numberOfChannels;k++){
      const channel=raw.getChannelData(k)
      for(let i=0;i<samples.length;i++)samples[i]+=channel[from+i]/raw.numberOfChannels
    }
    worker=new Worker('./speech.js',{type:'module'})
    const cues=await new Promise((resolve,reject)=>{
      pendingSpeech=resolve
      worker.onerror=reject
      worker.onmessage=({data})=>{
        if(token!==task)return
        if(data.failed)return reject(Error('Speech failed'))
        if(data.status)return status(data.status)
        resolve(data.cues)
      }
      worker.postMessage({samples,offset:left,duration:right-left},[samples.buffer])
    })
    if(!cues.length&&token===task)status('No speech found.')
    return cues
  }catch{
    if(token===task)status('Transcription unavailable. Check audio support, memory and model access, or import an SRT.')
    return []
  }finally{
    if(token===task){worker?.terminate();worker=pendingSpeech=null}
  }
}
async function transcribe(){
  if(!file||loading)return
  cancelTask()
  const token=task
  const status=text=>$('aiStatus').textContent=text
  $('cancelAI').hidden=false;$('transcribe').disabled=true
  const cues=await speech(start,end,status)
  if(token!==task)return
  $('transcribe').disabled=false;$('cancelAI').hidden=!cues.length
  if(!cues.length)return
  draft={start,end,cues}
  $('applyAI').hidden=false
  status('Replace overlapping captions with this draft?\n'+cues.map(c=>clock(c.start)+' '+c.text).join('\n'))
}

let job,finish
function stopExport(){
  job?.abort()
  finish?.(false)
  pause()
}
async function recordOne(item,signal){
  const sound=file&&!muted&&!mustMute(item,auto.flags)
  if(sound){
    audio??=new AudioContext()
    await audio.resume()
    signal.throwIfAborted()
    if(!source){source=audio.createMediaElementSource(video);source.connect(audio.destination)}
  }
  start=item.start;end=item.end
  updateTrim()
  seek(start)
  if(file&&video.seeking)await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>done(Error('Seek failed')),5000)
    const ready=()=>done()
    const cancel=()=>done(signal.reason)
    function done(err){
      clearTimeout(timer)
      video.removeEventListener('seeked',ready)
      signal.removeEventListener('abort',cancel)
      if(err)reject(err);else resolve()
    }
    video.addEventListener('seeked',ready,{once:true})
    signal.addEventListener('abort',cancel,{once:true})
  })
  signal.throwIfAborted()
  if(file&&video.readyState<2)throw Error('Frame unavailable')
  paint()
  const stream=screen.captureStream(30)
  let gate
  try{
    if(sound){
      gate=audio.createGain()
      const destination=audio.createMediaStreamDestination()
      source.connect(gate);gate.connect(destination)
      stream.addTrack(destination.stream.getAudioTracks()[0])
      // Bound the audio even when the animation frame callback runs late.
      gate.gain.setValueAtTime(0,audio.currentTime+(end-start))
    }
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5500000})
    const chunks=[]
    return await new Promise((resolve,reject)=>{
      let complete=false
      finish=keep=>{
        pause()
        complete=keep
        if(recorder.state!=='inactive')recorder.stop()
        if(!keep)reject(Error('Recording interrupted'))
      }
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onerror=()=>reject(Error('Recording failed'))
      recorder.onstop=()=>{
        if(complete&&chunks.length)resolve(new Blob(chunks,{type:mime}))
        else reject(Error('Incomplete recording'))
      }
      recorder.start(500)
      paint()
      play()
    })
  }finally{
    finish=null;pause()
    stream.getTracks().forEach(track=>track.stop())
    if(gate){source.disconnect(gate);gate.disconnect()}
  }
}
async function render(batch){
  if(!mime||loading||exporting||auto.planOnly||auto.busy)return
  const items=batch||auto.split(start,end)
  if(!items.length)return msg('Nothing to export. Change the trim or review excluded sections.')
  const zip=!!batch||items.length>1
  const original={start,end,time}
  pause()
  exporting=true
  job=new AbortController()
  const {signal}=job
  const dialog=$('render')
  const progress=document.querySelector('progress')
  const download=$('download')
  progress.value=0;download.hidden=true
  $('cancel').textContent='Cancel'
  $('info').textContent='Keep this tab visible while each clip plays. Export runs in real time.'
  dialog.showModal()
  try{
    const entries=[]
    let output
    for(const [i,item] of items.entries()){
      signal.throwIfAborted()
      const parts=auto.split(item.start,item.end)
      if(parts.length!==1||parts[0].start!==item.start||parts[0].end!==item.end)throw Error('Invalid trim')
      $('title').textContent=zip?'Exporting clip '+(i+1)+' of '+items.length:'Exporting '+ext.toUpperCase()
      progress.value=0
      output=await recordOne(item,signal)
      signal.throwIfAborted()
      if(zip){
        const name='clip-'+String(i+1).padStart(2,'0')
        entries.push({name:name+'.'+ext,blob:output})
        const text=srt(cleanCaptions(captions,auto.flags),item.start,item.end)
        if(text)entries.push({name:name+'.srt',blob:new Blob([text],{type:'text/plain'})})
      }
    }
    if(zip){
      $('title').textContent='Packaging clips…'
      entries.push({name:'plan.json',blob:auto.manifest(items)})
      output=await archive(entries)
      signal.throwIfAborted()
    }
    if(outputURL)URL.revokeObjectURL(outputURL)
    download.href=outputURL=URL.createObjectURL(output)
    download.download='splicewing-'+Date.now()+'.'+(zip?'zip':ext)
    download.hidden=false
    download.textContent=zip?'Download ZIP ↓':'Download video ↓'
    $('title').textContent=zip?'Batch ready':'Clip ready'
    $('info').textContent=screen.width+' × '+screen.height+' · '+(zip?items.length+' clips · ZIP':format(end-start)+' s · '+ext.toUpperCase())
    progress.value=1
    $('cancel').textContent='Close'
  }catch{
    dialog.close()
    if(!signal.aborted)msg('Unable to record this selection. Try shorter clips in desktop Chrome or Edge.')
  }finally{
    job=null;exporting=false;pause()
    start=original.start;end=original.end;updateTrim();seek(original.time)
  }
}
$('cancel').onclick=()=>{if(exporting)stopExport();else $('render').close()}
$('render').oncancel=event=>{if(exporting){event.preventDefault();stopExport()}}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&exporting){stopExport();msg('Export stopped when the tab was hidden. Keep it visible to record every frame.')}
})
$('import').onclick=()=>$('file').click()
$('file').onchange=e=>{openVideo(e.target.files[0]);e.target.value=''}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();openVideo(e.dataTransfer.files[0])}
$('demo').onclick=demo
$('play').onclick=()=>{if(!loading)play()}
$('mute').onclick=()=>{
  muted=!muted;updateSound()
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
$('quickLayout').onchange=()=>{
  $('focus').disabled=$('quickLayout').value!=='crop'
  paint()
}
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
  const body=srt(cleanCaptions(captions,auto.flags),start,end)
  if(!body)return msg('No captions overlap this clip.')
  saveBlob(new Blob([body],{type:'text/plain;charset=utf-8'}),'splicewing.srt')
}
$('suggest').onclick=()=>{
  if(auto.flags.length)return $('generate').click()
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
$('export').onclick=()=>render()
document.onkeydown=e=>{
  if(loading||e.ctrlKey||e.altKey||e.metaKey||auto.busy||document.querySelector('dialog[open]')||e.target.matches('input,textarea,select,button,summary,a'))return
  const id={' ':'play',i:'setIn',o:'setOut',k:'play',m:'mute'}[e.key.toLowerCase()]
  if(id){e.preventDefault();$(id).click()}
}
const auto=setupClipping({
  state:()=>({file,url,length,start,end,captions,muted}),
  openVideo,openPlan,trim,pause,play,frame,saveBlob,msg,render,cancelTask,speech,
  refresh:()=>{updateSound();paint()},
  setCaptions:rows=>{captions=rows;cueList()}
})
demo()
frame('9:16')
if(!mime||!screen.captureStream)msg('Video recording unavailable here. Try Chrome or Edge. You can still edit and save captions.')
$('studioLaunch').onclick=async()=>{
  if(loading||auto.busy||exporting)return
  pause()
  try{
    const [{project,newClip},{saveProject}]=await Promise.all([import('./story.js'),import('./vault.js')])
    const {yt,picks,flags}=auto.snapshot()
    if(!file&&!auto.planOnly&&!picks.length&&!flags.length&&captions.length===4&&start===0&&end===length)return location.assign('./studio.html')
    const p=project({name:$('filename').textContent,duration:length,cues:captions,flags,demo:!file&&!auto.planOnly,muted,url:yt?'https://www.youtube.com/watch?v='+yt:''})
    p.clips=(picks.length?picks:[{start,end}]).map(item=>{
      const c=newClip(p,item)
      c.style.crop=Number($('focus').value)
      c.style.layout=$('quickLayout').value
      c.style.format=screen.width>screen.height?'horizontal':'vertical'
      return c
    })
    await saveProject(p,file)
    location.assign('./studio.html#'+p.id)
  }catch{msg('Unable to save the project. Check free browser storage and try again.')}
}
