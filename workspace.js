import {online,serviceForm,hasRanking,cloudRank} from './cloud.js'
import {clock,parse} from './clips.js'
import {candidates,cleanParts,mustMute,overlaps,selectClips,watch,youtubeId} from './planner.js'
import {sample} from './signals.js'
import {capture} from './capture.js'

const $=id=>document.getElementById(id)
const element=(tag,text,style)=>{
  const node=document.createElement(tag)
  if(text)node.textContent=text
  if(style)node.className=style
  return node
}
function youtubeLink(id,at,label){
  const link=element('a',label)
  link.href=watch(id,at);link.target='_blank';link.rel='noopener'
  return link
}

export function setupClipping(api){
  let yt,planOnly=false,flags=[],picks=[],scan,connected=false
  const note=text=>$('progressText').textContent=text
  const selected=()=>picks.filter(p=>p.checked)
  const current=()=>api.state()
  const hint='Find highlights using scene changes, audio peaks and captions.'
  const describe=p=>clock(p.start)+' – '+clock(p.end)
  function selection(){
    const n=selected().length
    $('picked').textContent=n+' selected'
    $('manifest').disabled=!n
    $('batch').disabled=!n||planOnly||$('export').disabled
  }
  function focusClip(p,play=false){
    api.trim(p.start,p.end)
    for(const item of $('picks').children)item.classList.toggle('current',item.clip===p)
    if(play&&!planOnly)api.play()
  }
  function queue(){
    const list=$('picks')
    list.replaceChildren()
    if(!picks.length)list.append(element('p','Find clips to preview, refine and export a batch.'))
    for(const [i,p] of picks.entries()){
      const row=element('div','','pick')
      row.clip=p
      const box=element('input')
      box.type='checkbox';box.checked=p.checked
      box.setAttribute('aria-label','Include clip '+(i+1))
      box.onchange=()=>{p.checked=box.checked;selection()}
      const pick=element('button',p.title,'choice')
      pick.append(element('small',describe(p)),element('small',p.reason+(mustMute(p,flags)?' · Muted':'')))
      pick.onclick=()=>focusClip(p)
      const tools=element('div','','tools')
      if(!planOnly){
        const preview=element('button','Preview','plain')
        preview.onclick=()=>focusClip(p,true)
        tools.append(preview)
      }
      if(yt)tools.append(youtubeLink(yt,p.start,'Watch ↗'))
      const update=element('button','Use trim','plain')
      update.title='Replace this clip with the current selection'
      update.onclick=()=>{
        const {start,end}=current()
        if(end-start>180)return note('Trim to 3 minutes or less to replace a clip.')
        if(flags.some(r=>r.mode==='cut'&&overlaps(r,{start,end})))return note('Choose a trim outside the excluded sections.')
        if(picks.some(other=>other!==p&&overlaps(other,{start,end})))return note('This trim overlaps another clip. Adjust its boundaries.')
        Object.assign(p,{start,end,reason:'Custom trim',description:'',title:'Edited clip '+(i+1)})
        queue();focusClip(p);note('Updated clip '+(i+1)+'.')
      }
      tools.append(update)
      row.append(box,pick,tools);list.append(row)
    }
    selection()
  }
  function invalidate(){
    if(!picks.length)return
    picks=[];queue();note('Source edits changed. Find clips again to update the queue.')
  }
  function manifest(items){
    const {muted}=current()
    const clips=items.map(({start,end,title,description,reason},i)=>({
      number:i+1,start,end,title:title||'Clip '+(i+1),description:description||'',reason,
      muted:muted||mustMute({start,end},flags),youtube:yt?watch(yt,start):undefined
    }))
    const plan={editor:'Splicewing',timeUnit:'seconds',format:$('format').textContent,layout:$('quickLayout').value,clips}
    return new Blob([JSON.stringify(plan,null,2)],{type:'application/json'})
  }
  $('manifest').onclick=()=>api.saveBlob(manifest(selected()),'splicewing-plan.json')
  $('batch').onclick=()=>api.render(selected())
  function drawFlags(){
    $('flags').replaceChildren();$('regions').replaceChildren()
    $('flagCount').textContent=flags.length?' · '+flags.length:''
    $('rightsNote').textContent=flags.length?'Overlapping captions are omitted. An excluded section can split a manual export into separate clips.':''
    for(const flag of flags){
      const row=element('div',(flag.mode==='cut'?'Cut ':'Mute ')+describe(flag))
      const remove=element('button','✕','plain')
      remove.setAttribute('aria-label','Remove '+row.textContent)
      remove.onclick=()=>{flags=flags.filter(f=>f!==flag);invalidate();drawFlags()}
      row.append(remove);$('flags').append(row)
      const span=element('i','',flag.mode)
      span.style.left=100*flag.start/current().length+'%'
      span.style.width=100*(flag.end-flag.start)/current().length+'%'
      $('regions').append(span)
    }
    api.refresh()
  }
  $('useTrim').onclick=()=>{
    const {start,end}=current()
    $('flagFrom').value=start;$('flagTo').value=end
  }
  $('flag').onclick=()=>{
    const start=$('flagFrom').valueAsNumber,end=$('flagTo').valueAsNumber,mode=$('handling').value
    if(!(start>=0&&end>start&&end<=current().length)){$('rightsNote').textContent='Enter a valid interval inside the source.';return}
    if(flags.length>=32){$('rightsNote').textContent='Combine adjacent intervals to stay within 32 ranges.';return}
    if(flags.some(f=>f.start===start&&f.end===end&&f.mode===mode))return
    api.pause()
    flags.push({start,end,mode});invalidate();drawFlags()
  }

  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close()
  $('autoSpeech').onchange=()=>$('speechNote').hidden=!$('autoSpeech').checked
  $('connect').onclick=()=>$('groqDialog').showModal()
  if(location.hostname==='127.0.0.1'&&location.port==='4178'){
    fetch('/api/status').then(r=>r.json()).then(status=>{
      connected=status.groq===true
      if(connected)$('connect').textContent='Connected'
    }).catch(()=>{})
  }else{
    $('deviceService').hidden=true
    $('quickService').hidden=false
    serviceForm($('quickService'),()=>{
      connected=hasRanking()
      $('connect').textContent=connected?'Connected':online()?'Check key':'Setup'
      if(!connected){$('groq').checked=false;$('providerNote').hidden=true}
    })
  }
  $('groq').onchange=()=>{
    if($('groq').checked&&!connected){
      $('groq').checked=false
      $('connect').click()
    }
    $('providerNote').hidden=!$('groq').checked
  }
  async function rank(pool,signal){
    const rows=pool.slice(0,80).map((p,id)=>({id,text:p.words.slice(0,420)})).filter(row=>row.text).slice(0,16)
    if(!rows.length)return {message:'Groq needs captions. Used local scoring.'}
    note('Ranking transcript excerpts with Groq…')
    try{
      if(hasRanking())return {clips:(await cloudRank(rows,signal)).clips,message:'Ranked with Groq.'}
      const response=await fetch('/api/rank',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(rows),signal})
      const data=await response.json()
      if(!response.ok)return {message:(data.error||'Groq unavailable.')+' Used local scoring.'}
      const clips=data.clips.filter(p=>rows.some(row=>p?.id===row.id))
      if(!clips.length)throw Error()
      return {clips,message:'Ranked with Groq.'}
    }catch{
      signal.throwIfAborted()
      return {message:'Groq unavailable. Used local scoring.'}
    }
  }
  function busy(value){
    for(const el of document.querySelectorAll('header,aside,.workspace,.automation>.block:not(:nth-child(2)),.automation input,.automation select,#connect'))el.inert=value
    $('generate').hidden=value;$('stopScan').hidden=!value
  }
  function cancel(){
    if(!scan)return
    scan.abort();scan=null
    api.cancelTask();busy(false);note('Analysis cancelled.')
  }
  $('stopScan').onclick=cancel
  async function generate(){
    if(scan)return
    api.pause();api.cancelTask()
    scan=new AbortController()
    const {signal}=scan
    busy(true)
    const {file,url,length}=current()
    const count=Number($('count').value),seconds=Number($('seconds').value)
    let warning=''
    try{
      if($('vertical').checked)api.frame('9:16')
      if(file&&($('autoSpeech').checked||$('groq').checked)&&!current().captions.length){
        const cues=await api.speech(0,length,note)
        signal.throwIfAborted()
        if(cues.length)api.setCaptions(cues)
        else warning='Speech unavailable or empty. '
      }
      const signals=file?await sample(file,url,length,signal,note):[]
      signal.throwIfAborted()
      const pool=candidates({duration:length,captions:current().captions,flags,signals,count,seconds})
      const result=pool.length&&connected&&$('groq').checked?await rank(pool,signal):{}
      signal.throwIfAborted()
      picks=selectClips(pool,count,result.clips).map(c=>({...c,checked:true}))
      queue()
      if(!picks.length)return note('No usable time remains. Check the excluded sections.')
      focusClip(picks[0])
      const found=picks.length+(picks.length===1?' clip':' clips')+' ready. '
      note(warning+found+(result.message||'Ranked locally.')+(planOnly?' Attach your file to export.':''))
    }catch{
      if(!signal.aborted)note('Analysis failed. Try a shorter file or import timed captions.')
    }finally{
      if(scan?.signal===signal){scan=null;busy(false)}
    }
  }
  $('generate').onclick=generate

  $('youtube').onclick=()=>{api.pause();$('ytError').textContent='';$('ytDialog').showModal()}
  $('studioLink').onclick=()=>{
    const id=youtubeId($('ytUrl').value)
    if(!id){$('ytError').textContent='Enter a valid HTTPS YouTube link first.';return}
    window.open('./studio.html#youtube='+id,'_blank','noopener,noreferrer')
  }
  $('ytForm').onsubmit=async event=>{
    event.preventDefault()
    const id=youtubeId($('ytUrl').value)
    const upload=$('ytSource').files[0]
    const error=text=>$('ytError').textContent=text
    if(!id)return error('Enter a valid HTTPS YouTube video, live, Shorts or youtu.be link.')
    if(!upload)return error('Choose your source video or timed captions.')
    let rows
    if(!upload.type.startsWith('video/')){
      if(upload.size>2000000)return error('Choose subtitles under 2 MB.')
      try{rows=parse(await upload.text(),Infinity)}catch{return error('Unable to read subtitles.')}
      if(!rows.length||rows.length>3000)return error('Choose a video or SRT/VTT file with 1 to 3,000 timed cues.')
    }
    if(!$('ytDialog').open)return
    $('ytDialog').close();$('ytForm').reset()
    if(rows)api.openPlan(rows,{yt:id,planOnly:true,auto:true})
    else api.openVideo(upload,{yt:id,auto:true})
  }
  $('attach').onclick=()=>$('match').click()
  $('match').onchange=()=>{
    const next=$('match').files[0]
    $('match').value=''
    if(next&&planOnly)api.openVideo(next,{yt,rows:current().captions,flags,picks,duration:current().length})
  }

  let stopCapture
  const dialog=$('recordDialog')
  $('record').onclick=()=>{
    api.pause()
    $('captureState').textContent=''
    $('begin').hidden=$('begin').disabled=$('discard').disabled=false
    $('endCapture').hidden=true
    dialog.showModal()
  }
  function discard(){
    if(stopCapture)stopCapture(true)
    else if(!$('begin').disabled)dialog.close()
  }
  $('discard').onclick=discard
  dialog.oncancel=e=>{e.preventDefault();discard()}
  $('begin').onclick=async()=>{
    $('begin').disabled=$('discard').disabled=true
    try{
      stopCapture=await capture({
        onTime:(seconds,audio)=>$('captureState').textContent='Recording · '+clock(seconds)+(audio?' · Audio on':' · No shared audio'),
        onError:api.msg,
        onEnd:(next,cancelled)=>{
          stopCapture=null;dialog.close()
          if(next)api.openVideo(next,{recorded:true,auto:true})
          else if(!cancelled)api.msg('The recording was empty. Try a longer capture.')
        }
      })
      $('begin').hidden=true
      $('discard').disabled=$('endCapture').hidden=false
    }catch(err){
      $('captureState').textContent=err.name==='NotAllowedError'?'Screen sharing cancelled or blocked.':err.message
      $('begin').disabled=$('discard').disabled=false
    }
  }
  $('endCapture').onclick=()=>stopCapture?.()

  function open(options){
    const {file,url,length}=current()
    yt=options.yt;planOnly=!!options.planOnly;flags=options.flags||[];picks=options.picks||[]
    $('sourceKind').textContent=planOnly?'Cut plan':yt?'YouTube':options.recorded?'Stream':file?'Video':'Demo'
    $('attach').hidden=!planOnly
    $('sourceInfo').hidden=!yt
    $('sourceInfo').replaceChildren()
    if(yt)$('sourceInfo').append(youtubeLink(yt,0,'YouTube · '+yt+' ↗'))
    $('original').hidden=!options.recorded
    $('original').removeAttribute('href')
    if(options.recorded){$('original').href=url;$('original').download=file.name}
    $('planPreview').hidden=!planOnly
    document.querySelector('#monitor canvas').hidden=planOnly
    $('play').disabled=planOnly
    $('flagFrom').value=0;$('flagTo').value=Math.min(length,5)
    $('flagFrom').max=$('flagTo').max=length
    drawFlags();queue()
    note(hint)
    if(picks.length){focusClip(picks[0]);note(planOnly?'Attach the matching source for video export.':'Review the timing against your video before export.')}
    if(options.auto)generate()
  }
  return {open,cancel,invalidate,manifest,snapshot:()=>({yt,picks,flags}),
    get flags(){return flags},get planOnly(){return planOnly},get busy(){return !!scan},
    playhead:time=>{if(planOnly)$('watch').href=watch(yt,time)},
    split:(start,end)=>cleanParts(start,end,flags).filter(p=>p.end-p.start>=.0999)}
}
