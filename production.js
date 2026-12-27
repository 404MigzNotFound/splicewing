import {online,serviceForm,hasRanking} from './cloud.js'
import {clock,clamp,srt} from './clips.js'
import {overlaps,cleanCaptions} from './planner.js'
import {draw} from './drawing.js'
import {layouts,draftFields,scored,hypeMarkers,spokenText,speechBeats,looks,templates,styleFor,project,newClip,optionsFor,shortlist,words,checks,assemble,subtitles,montage,durationOf,uid} from './story.js'
import {api,local,get,put,list,remove,saveProject} from './vault.js'
import {archive} from './archive.js'
import {Player} from './playback.js'
import {initEdit,controls} from './cut.js'
import {makeSource,analyze,models,ensureSpeech,speech,ai,rules,acquire} from './workflow.js'
import {publishing} from './publishing.js'
import {$,button,field,el,line,row,safe,options,note,modal,download,busy} from './controls.js'

const player=new Player($('screen'))
const names=Object.keys(templates)
options($('initialLook'),{'':'Template default',...Object.fromEntries(looks.map(key=>[key,key]))})
function demoProject(){
  return project({name:'Afterglow',duration:5,cues:[{text:'Wait for the last light',start:0,end:2.5},{text:'The sky turns to gold!',start:2.5,end:5}]})
}
let demoTick,paused=false,position=0,previous=0
function samplePreview(now=performance.now()){
  cancelAnimationFrame(demoTick)
  if(!$('sampleView').open||$('projects').hidden)return
  if(!paused&&previous)position=(position+Math.min(.08,(now-previous)/1000))%5
  previous=now
  const sample=demoProject()
  const c=newClip(sample,{start:0,end:5,title:'The last light'},template)
  c.style={...c.style,...opts().style}
  const canvas=$('sampleCanvas')
  const horizontal=$('outFormat').value==='horizontal'
  c.style.format=$('outFormat').value
  if(canvas.width!==(horizontal?640:360)){
    canvas.width=horizontal?640:360;canvas.height=horizontal?360:640
  }
  draw(canvas.getContext('2d'),player.scene(position*3),sample,{c,accents:speechBeats(sample,c)},position,position,5,$('rawSample').checked)
  $('sampleName').textContent=template
  if(!paused)demoTick=requestAnimationFrame(samplePreview)
}
$('sampleView').ontoggle=()=>{position=0;samplePreview()}
$('rawSample').onchange=()=>samplePreview()
$('pauseSample').onclick=()=>{paused=!paused;$('pauseSample').textContent=paused?'Play':'Pause';samplePreview()}
let p,file,template=names[0],providers=[],selectedFile
const kept=()=>p.clips.filter(c=>c.checked)
const current=()=>p
const save=()=>saveProject(p)
const ext=blob=>blob.type.includes('mp4')?'mp4':'webm'
const metadata=(c,project=p)=>({sourceOffset:project?.sourceOffset||0,layout:c.style.layout,title:c.uploadTitle,description:c.description,tags:c.tags,category:c.category,format:c.style.format,start:c.start,end:c.end,parts:c.parts,cuts:c.cuts})
const json=value=>new Blob([JSON.stringify(value,null,2)],{type:'application/json'})
const ready=c=>!!c.output
const showNotice=text=>{$('notice').hidden=!text;note(text)}
const captionText=c=>spokenText(p,c)
const safeFrame=(c)=>c.start>=0&&c.start<c.end&&c.end<=p.duration+.01
const publisher=publishing({current,runScript,navigate,metadata})
const overrides={}
options($('batchLayout'),layouts)
options($('scriptLayout'),{template:'Template default',...layouts})
function showLayouts(){
  const horizontal=$('outFormat').value==='horizontal'
  const defaultLayout=styleFor(template).layout
  const selection=overrides.layout||defaultLayout
  const scene=player.scene(2),sample=demoProject()
  $('layoutChoices').classList.toggle('horizontal',horizontal)
  $('layoutChoices').replaceChildren()
  for(const [id,label] of Object.entries(layouts)){
    const canvas=el('canvas')
    canvas.width=horizontal?192:108;canvas.height=horizontal?108:192
    const c=newClip(sample,{start:0,end:5},template)
    Object.assign(c.style,{layout:id,headline:false,captions:false,motion:0,visual:'off',punch:false})
    draw(canvas.getContext('2d'),scene,sample,{c},2,2,5,false,id==='face'?{x:.45,y:.5}:null)
    const b=button('',()=>{
      overrides.layout=id
      for(const option of $('layoutChoices').children)option.setAttribute('aria-pressed',option===b)
      $('resetLayout').disabled=false
      samplePreview()
    })
    b.dataset.layout=id;b.setAttribute('aria-pressed',selection===id)
    b.append(canvas,el('span',label));$('layoutChoices').append(b)
  }
  $('resetLayout').disabled=!overrides.layout
}
$('resetLayout').onclick=()=>{delete overrides.layout;showLayouts();samplePreview()}
$('outFormat').onchange=()=>{showLayouts();samplePreview()}
function resetControls(){
  showLayouts()
  const initial=styleFor(template)
  $('projectStyle').replaceChildren()
  for(const [key,name,kind,max] of controls){
    if(['look','reveal','format','hookSeconds','pause','track','volume','camX','camY','camSize'].includes(key))continue
    const type=typeof kind==='number'?'number':typeof kind==='string'?kind:kind?'select':'checkbox'
    const value=overrides[key]??initial[key]
    const {input,box}=field(name,type,value,type==='select'?kind:null)
    if(type==='number'){input.min=kind;input.max=max;input.step='any'}
    input.dataset.initial=key
    input.onchange=()=>{
      if(!input.checkValidity()||type==='number'&&input.value===''){input.value=overrides[key]??initial[key];return}
      overrides[key]=type==='checkbox'?input.checked:typeof value==='number'?Number(input.value):input.value
      if(key==='crop')overrides.manual=true
      samplePreview()
    }
    $('projectStyle').append(box)
  }
}
$('resetStyle').onclick=()=>{
  for(const key in overrides)delete overrides[key]
  $('initialLook').value=$('initialReveal').value=''
  $('initialPause').value=0;$('initialHook').value=2.4
  resetControls();samplePreview()
}
for(const key of ['initialReveal','initialLook','initialHook','initialPause'])$(key).onchange=()=>samplePreview()
$('workflowPreview').onclick=()=>{
  const canvas=el('canvas','','workflowCanvas')
  const format=$('settings').elements.namedItem('format').value
  const select=$('scriptTemplate').value
  canvas.width=format==='vertical'?360:640;canvas.height=format==='vertical'?640:360
  const raw=button('Original',()=>{original=true;redraw()})
  const result=button('Template output',()=>{original=false;redraw()})
  const toggle=button('Pause',()=>{playing=!playing;toggle.textContent=playing?'Pause':'Play';redraw()})
  const badge=el('output')
  const sample=demoProject()
  const c=newClip(sample,{start:0,end:5,title:'The last light'},select)
  c.style.format=format
  if($('scriptLayout').value!=='template')c.style.layout=$('scriptLayout').value
  let original=false,playing=true,frame,t=0,last=performance.now()
  function redraw(now=performance.now()){
    cancelAnimationFrame(frame)
    if(!$('utility').open||!canvas.isConnected)return
    if(playing)t=(t+Math.min(.1,(now-last)/1000))%5
    last=now
    raw.setAttribute('aria-pressed',original);result.setAttribute('aria-pressed',!original)
    draw(canvas.getContext('2d'),player.scene(t*3),sample,{c},t,t,5,original)
    badge.textContent=clock(t)+' / 00:05.00'
    if(playing)frame=requestAnimationFrame(redraw)
  }
  modal(select,canvas,row(raw,result,toggle,badge),el('p','Five-second demo using the studio sunset.'))
  $('utility').onclose=()=>cancelAnimationFrame(frame)
  redraw()
}

function gallery(){
  const meme=$('kind').selectedIndex===1
  const available=meme?names.slice(-2):names.slice(0,-2)
  if(!available.includes(template))template=available[0]
  resetControls();position=0;samplePreview()
  $('gallery').replaceChildren()
  for(const name of available){
    const b=button('',()=>{template=name;gallery()})
    b.setAttribute('aria-pressed',template===name)
    b.style.setProperty('--sample',templates[name][2])
    b.append(el('b',['Look!','One more','The story','Wait…','#1','Got it','Reveal','Watch','Facecam','Glow','Hype','Go!','Neon','really?','Uncut','Plot twist','💀'][names.indexOf(name)]),el('span',name))
    $('gallery').append(b)
  }
}
$('kind').onchange=gallery
gallery()
for(const id of ['batchLook','scriptTemplate'])options($(id),names)
for(const id of ['model','scriptModel']){
  options($(id),models)
  if(!local)for(const option of $(id).options){
    if(['browser','off'].includes(option.value))continue
    option.disabled=true;option.textContent+=' · local edition'
  }
}
function providerOptions(){
  for(const id of ['provider','scriptProvider']){
    options($(id),{local:'Local · no key'})
    for(const name of new Set(['GROQ',...providers])){
      const available=providers.includes(name)
      const option=new Option(name==='GROQ'?'Groq'+(available?'':' · setup required'):name,name)
      option.disabled=!available
      $(id).add(option)
    }
  }
  $('providerSetup').hidden=providers.includes('GROQ')
}
providerOptions()
$('provider').onchange=()=>{
  $('providerHelp').textContent=$('provider').value==='local'?'Local picks use scenes, sound and any captions.':$('provider').value+' receives transcript excerpts for ranking. Without captions Studio first transcribes locally. API charges may apply.'
}
function setConnection(){
  const connected=online()
  providers=hasRanking()?['GROQ']:[]
  providerOptions()
  $('writer').replaceChildren(new Option('Local titles','local'))
  if(hasRanking())$('writer').add(new Option('Groq','GROQ'))
  $('serviceBadge').textContent=connected?(hasRanking()?'YouTube + Groq':'YouTube'):'Connect'
  $('rangeSeconds').max=180
  $('link').placeholder='YouTube video or completed replay'
  $('sourceMode').value='video'
  $('sourceMode').parentElement.hidden=$('liveSeconds').parentElement.hidden=true
  const help=document.querySelector('#projects .localHelp')
  help.textContent=connected?'Hosted imports use the first 90 seconds by default. Select a section from 10 to 180 seconds. The service deletes its copy after transfer.':'For YouTube imports, connect your hosted service above. You can also pair a link with a matching file.'
  $('provider').onchange()
  if(connected){
    $('cloudPanel').open=false
    if(!$('media').files.length&&!selectedFile){
      $('importRange').checked=true
      $('importRange').onchange()
    }
  }else{
    $('importRange').checked=false
    $('importRange').onchange()
  }
}
function showService(){
  $('cloudPanel').open=true
  $('cloudPanel').scrollIntoView({block:'center'})
  ;($('serviceUrl').value?$('serviceToken'):$('serviceUrl')).focus()
}
$('showService').onclick=showService
if(local){
  for(const node of document.querySelectorAll('.localHelp'))node.textContent='Local edition · link imports require yt-dlp and FFmpeg. Advanced speech needs faster-whisper.'
  $('providerSetup').textContent='Set GROQ_API_KEY on the server to enable Groq.'
}else{
  $('cloudPanel').hidden=false
  document.querySelector('#flows .localHelp').textContent='The hosted service imports recordings and ranks clips. It never posts to your channel.'
}
async function navigate(id){
  if(id!=='review')releasePreviewUrls()
  if(id==='review'&&!p)return
  for(const section of document.querySelectorAll('main>section'))section.hidden=section.id!==id
  for(const n of document.querySelectorAll('nav button'))n.classList.toggle('active',n.dataset.page===id)
  if(id==='projects'){await history();samplePreview()}
  if(id==='calendar')await publisher.calendar()
  if(id==='flows')await publisher.scripts()
  if(id==='review')review()
  window.scrollTo(0,0)
}
for(const n of document.querySelectorAll('[data-page]'))n.onclick=safe(()=>{note('');return navigate(n.dataset.page)})
async function history(){
  const projects=(await list('projects')).sort((a,b)=>b.updated-a.updated)
  $('history').replaceChildren()
  if(!projects.length)$('history').append(el('p','Your saved projects will appear here.'))
  for(const item of projects){
    const open=button(item.name,()=>load(item.id))
    const del=button('Delete',async()=>{
      if(!confirm('Remove this project and its local media? Calendar drafts are stored separately.'))return
      await remove('projects',item.id)
      for(const id of [item.id,...item.clips.flatMap(c=>[c.music,c.output]),...(item.compilations||[]).map(c=>c.output)].filter(Boolean))await remove('media',id)
      if(p?.id===item.id){p=file=null;$('reviewTab').disabled=true;location.hash=''}
      await history()
    })
    $('history').append(line(open,el('small',item.clips.length+' clips'),del))
  }
}
async function load(id){
  const saved=await get('projects',id)
  if(!saved)throw Error('This project is unavailable in this browser.')
  const media=await get('media',id)
  await player.load(saved,media)
  p=saved;file=media
  await activate()
}
async function activate(){
  $('reviewTab').disabled=false
  window.history.replaceState(null,'','#'+p.id)
  $('batchLook').value=p.template
  $('writer').value=providers.includes(p.opts?.provider)?p.opts.provider:'local'
  $('from').value=0;$('to').value=Math.min(30,p.duration)
  showNotice(p.warning||(!file&&!p.demo?'Attach a matching video to export this plan.':''))
  await navigate('review')
}
$('importRange').onchange=()=>{
  const active=$('importRange').checked
  $('importWindow').hidden=!active
  if(active)$('sourceMode').value='video'
  $('sourceMode').disabled=active
}
function opts(){
  return {name:$('name').value.trim(),url:$('link').value.trim(),context:$('context').value.trim(),authorized:$('authorized').checked,mode:$('sourceMode').value,
    ...($('importRange').checked?{rangeStart:$('rangeStart').valueAsNumber,rangeSeconds:$('rangeSeconds').valueAsNumber}:{}),
    seconds:Number($('liveSeconds').value),target:Number($('target').value),count:Number($('amount').value),format:$('outFormat').value,
    autoRender:$('autoRender').checked,style:{...overrides,pause:clamp(+$('initialPause').value,0,12),hookSeconds:clamp(+$('initialHook').value,.1,30),...($('initialLook').value?{look:$('initialLook').value}:{}),...($('initialReveal').value?{reveal:$('initialReveal').value}:{})},
    template,model:$('model').value,language:$('language').value,scan:$('scan').value,provider:$('provider').value,subs:$('timed').files[0]}
}
async function create(settings,media,signal,step){
  const previous=p
  if(!local&&!online()&&!settings.demo&&settings.url&&!media){
    showService()
    throw Error('Connect the hosted service to import a video link.')
  }
  if(settings.rangeSeconds!==undefined&&!settings.demo){
    if(media||!settings.url)throw Error('For a partial import, use a recorded link without a local file.')
    if(!['rangeStart','rangeSeconds'].every(id=>$(id).checkValidity()&&Number.isInteger($(id).valueAsNumber)))throw Error('Check the start time and section duration.')
  }
  try{
    const next=await makeSource(settings,media,player,signal,step)
    await analyze(next.p,next.file,player,settings,signal,step)
    signal.throwIfAborted()
    await saveProject(next.p,next.file)
    p=next.p;file=next.file
    await activate()
    if(settings.autoRender&&kept().length){
      try{await renderBatch(kept(),signal,step)}
      finally{review()}
    }
  }catch(err){
    if(previous&&previous===p)await player.load(p,file)
    throw err
  }
}
$('create').onclick=safe(()=>busy('Finding clips',(s,n)=>create(opts(),selectedFile||$('media').files[0],s,n)))
$('try').onclick=safe(()=>busy('Preparing demo',(s,n)=>create({...opts(),name:'Afterglow',url:'',context:'',subs:null,demo:true,autoRender:false,model:'off',provider:'local',count:3,target:0},null,s,n)))
function usingFile(){
  if(!local&&$('importRange').checked){$('importRange').checked=false;$('importRange').onchange()}
}
$('media').onchange=()=>{selectedFile=null;if($('media').files.length)usingFile()}
$('drop').ondragover=e=>e.preventDefault()
$('drop').ondrop=e=>{e.preventDefault();usingFile();selectedFile=e.dataTransfer.files[0];if(selectedFile)$('drop').querySelector('p').textContent=selectedFile.name}
$('attachSource').onchange=safe(async()=>{
  const next=$('attachSource').files[0]
  if(!next)return
  if(file&&!confirm('Replace the source and reset existing renders?'))return
  try{await player.load(p,next)}catch(e){await player.load(p,file);throw e}
  file=next;p.demo=false;invalidateAll()
  await saveProject(p,file);await activate()
})
function range(){
  const start=$('from').valueAsNumber,end=$('to').valueAsNumber
  if(!safeFrame({start,end}))throw Error('Select a valid source interval first.')
  return {start,end}
}
function invalidate(c){
  delete c.warnings
  if(c.output){remove('media',c.output).catch(()=>{});delete c.output}
}
function invalidateAll(){
  for(const c of p.clips)invalidate(c)
  for(const c of p.compilations||[])invalidate(c)
  p.compilations=[]
}
async function commit(){await save();review()}
function refreshIdeas(){
  const {pool}=optionsFor(p,p.opts?.count,p.opts?.target,p.template)
  p.ideas=pool.slice(0,40).map(item=>({...item,...scored(p,item)}))
}
async function flag(mode){
  const span=range()
  p.flags.push({...span,mode})
  invalidateAll()
  for(const c of p.clips){
    if([c,...c.parts].some(part=>overlaps(part,span))){
      c.title=c.hook=c.uploadTitle='Edited highlight · '+clock(c.start)
      c.description=captionText(c)
      c.effects=c.effects.filter(e=>e.at<span.start||e.at>=span.end)
    }
  }
  refreshIdeas()
  await commit()
  note('Cleanup applied. Review affected titles and re-export. Separately saved calendar drafts stay unchanged.')
}
$('exclude').onclick=safe(()=>flag('cut'))
$('silence').onclick=safe(()=>flag('mute'))
$('manual').onclick=safe(()=>add(range()))
async function add(item){
  const clip=newClip(p,item)
  Object.assign(clip.style,p.opts?.style,{format:p.opts?.format||clip.style.format})
  p.clips.push(clip)
  await commit();await edit(p,clip)
}
$('moreSpeech').onclick=safe(async()=>{
  const span=range()
  const settings={...p.opts,model:$('model').value!=='off'?$('model').value:(p.opts?.model&&p.opts.model!=='off'?p.opts.model:local?'base':'browser')}
  const before=p.clips.map(c=>draftFields(p,c))
  await busy('Transcribing selection',(s,n)=>speech(p,file,settings,s,n,span))
  p.clips.forEach((c,i)=>draftFields(p,c,before[i]))
  refreshIdeas();invalidateAll();await commit()
})
$('rescan').onclick=safe(async()=>{
  if(p.clips.length&&!confirm('Rebuild the queue from the current source? This replaces your existing clip edits.'))return
  const next=structuredClone(p)
  await busy('Scanning source',(s,n)=>analyze(next,file,player,{...opts(),...p.opts,template:$('batchLook').value},s,n))
  invalidateAll();next.compilations=[];p=next;player.p=p
  await commit();note(p.warning||'Scan complete.')
})
function drawWave(){
  const wave=$('wave'),ctx=wave.getContext('2d')
  const bins=new Float32Array(430)
  const index=t=>clamp(Math.floor(t/p.duration*bins.length),0,bins.length-1)
  for(const s of p.signals)bins[index(s.at)]=Math.max(bins[index(s.at)],s.energy||s.motion||0)
  for(const w of p.cues)for(let j=index(w.start);j<=index(w.end);j++)bins[j]=Math.max(.24,bins[j])
  ctx.clearRect(0,0,1500,116)
  bins.forEach((v,i)=>{
    ctx.fillStyle=v>.74?'#cff976':v>.42?'#a9baff':'#616e88'
    ctx.fillRect(i*1500/bins.length,48-41*v,2.5,3+82*v)
  })
  for(const r of [...p.flags,{start:+$('from').value,end:+$('to').value,mode:'pick'}]){
    ctx.fillStyle=r.mode==='pick'?'#cafa6329':'#ff856568';ctx.fillRect(r.start*1500/p.duration,0,(r.end-r.start)*1500/p.duration,116)
  }
  if(drag!==undefined)return
  $('hype').replaceChildren()
  for(const marker of hypeMarkers(p)){
    const point=button('✦',()=>{
      $('from').value=Math.max(0,marker.at-7)
      $('to').value=Math.min(p.duration,marker.at+8)
      drawWave()
    })
    point.title=clock(marker.at)+' · '+marker.count+' hype'
    point.setAttribute('aria-label',point.title)
    point.style.left=clamp(100*marker.at/p.duration,1,99)+'%'
    $('hype').append(point)
  }
  $('markers').replaceChildren()
  for(const c of p.clips){
    const b=button('',()=>edit(p,c));b.title=c.title;b.setAttribute('aria-label','Edit '+c.title)
    b.style.left=c.start/p.duration*100+'%';b.style.width=(c.end-c.start)/p.duration*100+'%'
    $('markers').append(b)
  }
  $('waveEnd').textContent=clock(p.duration)
}
let drag
const pointer=e=>clamp((e.clientX-$('wave').getBoundingClientRect().left)/$('wave').clientWidth,0,1)*p.duration
$('wave').onpointerdown=e=>{drag=pointer(e);$('wave').setPointerCapture(e.pointerId)}
$('wave').onpointermove=e=>{
  if(drag===undefined)return
  $('from').value=Math.min(drag,pointer(e)).toFixed(2);$('to').value=Math.min(p.duration,+Math.max(drag,pointer(e)).toFixed(2));drawWave()
}
$('wave').onpointerup=$('wave').onpointercancel=()=>{drag=undefined;drawWave()}
$('from').oninput=$('to').oninput=drawWave
function ideas(){
  $('ideas').replaceChildren()
  for(const idea of p.ideas){
    if(!$('already').checked&&p.clips.some(c=>overlaps(idea,c)))continue
    $('ideas').append(line(button(clock(idea.start),()=>{$('from').value=idea.start;$('to').value=idea.end;drawWave()}),el('span',idea.title),el('small',idea.type+' · '+idea.score),button('Add',()=>add(idea))))
  }
  if(!$('ideas').children.length)$('ideas').append(el('p','No unselected moments. Show clipped ones or select a range above.'))
}
$('already').onchange=ideas
function downloadClip(c){
  return get('media',c.output).then(blob=>download(blob,'splicewing-'+c.id+'.'+ext(blob)))
}
async function preview(c){
  const video=el('video')
  video.controls=true;video.playsInline=true
  const blob=await get('media',c.output)
  const url=video.src=URL.createObjectURL(blob)
  modal(c.title,video,el('p',c.description))
  $('utility').onclose=()=>{video.pause();URL.revokeObjectURL(url)}
}
function stats(){
  const n=kept()
  $('clipTotal').textContent=p.clips.length+' clips'
  $('stats').textContent=n.length+' kept · '+n.filter(ready).length+' ready'
  $('applyLayout').disabled=!n.length
  $('countdown').disabled=n.length<2||n.length>5
  $('prepare').disabled=$('recap').disabled=!n.length
  $('allDrafts').disabled=$('zip').disabled=!n.some(ready)
  $('prepare').textContent=n.some(ready)?'Re-export kept':'Export kept'
}
function finishedButtons(c){
  return row(button('Preview',()=>preview(c)),button('Video ↓',()=>downloadClip(c)),button('Post',()=>publisher.add([c],true)))
}
let reviewUrls=[]
function releasePreviewUrls(){
  reviewUrls.forEach(url=>URL.revokeObjectURL(url))
  reviewUrls=[]
}
async function cardVideo(c,video){
  const blob=await get('media',c.output)
  if(!blob||!video.isConnected||$('review').hidden)return
  video.src=URL.createObjectURL(blob)
  reviewUrls.push(video.src)
  video.onplay=()=>{
    for(const v of document.querySelectorAll('#cards video'))if(v!==video)v.pause()
  }
}
function review(){
  releasePreviewUrls()
  $('projectTitle').textContent=p.name
  $('rankStatus').textContent=p.ranking||'Local or manual selection'
  $('batchLayout').value=kept()[0]?.style.layout||styleFor(p.template).layout
  $('facts').textContent=[clock(p.duration),words(p.cues).length+' words',p.sourceOffset?'Source +'+clock(p.sourceOffset):'',p.language,p.minutes?p.minutes+' min scanned':''].filter(Boolean).join('  ·  ')
  drawWave();stats();ideas()
  $('regions').replaceChildren()
  for(const flag of p.flags)$('regions').append(line(el('p',flag.mode+' · '+clock(flag.start)+' – '+clock(flag.end)),button('Remove',async()=>{p.flags=p.flags.filter(r=>r!==flag);refreshIdeas();invalidateAll();await commit()})))
  $('cards').replaceChildren()
  for(const [i,c] of p.clips.entries()){
    const card=el('article')
    const check=el('input');check.type='checkbox';check.checked=c.checked;check.onchange=safe(async()=>{c.checked=check.checked;stats();await save()})
    const label=el('label','Keep','check');label.prepend(check)
    const issues=checks(p,c)
    const badge=el('span',c.type+' · '+c.score,'pill')
    const stamp=el('small',clock(c.start)+' · '+Math.round(durationOf(assemble(p,c)))+' s')
    const actions=row(button('Edit',()=>edit(p,c),'go'),button('Swap',async()=>{
      const item=p.ideas.find(x=>!p.clips.some(other=>overlaps(x,other)))
      if(!item)throw Error('No unused moment fits. Pick a new range on the waveform.')
      invalidate(c)
      p.ideas=p.ideas.filter(x=>x!==item)
      const replacement=newClip(p,item,c.style.template)
      replacement.style={...c.style,track:false}
      p.clips[i]=replacement
      await commit()
    }),button(ready(c)?'Re-export':'Export',()=>batch([c])),button('Remove',async()=>{
      if(!confirm('Remove this clip from the project?'))return
      invalidate(c);p.clips.splice(i,1);await commit()
    }))
    if(ready(c)){
      const video=el('video')
      video.muted=true;video.controls=true;video.playsInline=true;video.preload='metadata'
      video.setAttribute('aria-label','Preview '+c.title)
      card.append(video);safe(()=>cardVideo(c,video))()
    }
    check.setAttribute('aria-label','Keep clip '+(i+1))
    card.append(line(badge,label),stamp,el('h3',c.title),el('p','On screen · '+c.hook),el('p','YouTube · '+c.uploadTitle),
      el('p',c.style.template+' · '+layouts[c.style.layout]+' · '+c.reason+' · peak '+clock(c.peak)),el('small',issues.join(' · ')||(ready(c)?'Ready to post':'Ready to export')),actions)
    if(ready(c))card.append(finishedButtons(c))
    const files=el('details')
    files.append(el('summary','Files'),row(button('Title .txt',()=>download(new Blob([c.uploadTitle],{type:'text/plain'}),'title.txt')),button('Metadata',()=>download(json(metadata(c)),'metadata.json')),button('SRT',()=>download(new Blob([subtitle(c)]),'captions.srt'))))
    card.append(files);$('cards').append(card)
  }
  $('compilations').replaceChildren()
  for(const c of p.compilations||[])$('compilations').append(line(el('h3',c.title),finishedButtons(c)))
}
const edit=initEdit(player,async(old,c,cues,render)=>{
  if(JSON.stringify(p.cues)!==JSON.stringify(cues)){
    for(const other of p.clips)if(other!==old)draftFields({...p,cues},other,draftFields(p,other))
    p.cues=cues;refreshIdeas();invalidateAll()
  }
  else invalidate(old)
  delete c.output;delete c.warnings
  p.cues=cues;p.clips[p.clips.indexOf(old)]=c
  await commit()
  if(render)await batch([c])
})
for(const id of ['selectNone','selectAll'])$(id).onclick=safe(async()=>{for(const c of p.clips)c.checked=id==='selectAll';await commit()})
$('applyLayout').onclick=safe(async()=>{
  const layout=$('batchLayout').value
  const changed=kept().filter(c=>c.style.layout!==layout)
  if(!changed.length)return
  if(changed.some(ready)&&!confirm('Replace the layout and clear affected exports? Calendar copies stay unchanged.'))return
  for(const c of changed){
    c.style.layout=layout
    if(layout==='split')c.style.position='seam'
    else if(c.style.position==='seam')c.style.position='lower'
    invalidate(c)
  }
  await commit()
})
$('applyLook').onclick=safe(async()=>{
  for(const c of kept()){
    c.style={...styleFor($('batchLook').value),format:c.style.format}
    invalidate(c)
  }
  p.template=$('batchLook').value;await commit()
})
$('retitle').onclick=safe(async()=>{
  const items=kept()
  if($('writer').value!=='local'&&!confirm('Send selected transcript excerpts to '+$('writer').value+' for titles? API charges may apply.'))return
  const result=await busy('Rewriting titles',async signal=>ai(items.map(c=>({words:captionText(c)})),$('writer').value,signal))
  for(const [i,c] of items.entries()){
    const suggestion=result.find(v=>v.id===i)
    const text=captionText(c).split(/[.!?]/).filter(Boolean).sort((a,b)=>b.length-a.length)[0]
    c.title=(suggestion?.title||text?.trim()||p.context||p.name+' · '+clock(c.start)).slice(0,88)
    c.uploadTitle=c.title;c.hook=c.title
    if(suggestion?.description)c.description=suggestion.description
    invalidate(c)
  }
  await commit()
})
function subtitle(c){return srt(subtitles(p,assemble(p,c)),0,Infinity)}
async function render(c,signal,step,title,chain=assemble(p,c)){
  signal.throwIfAborted()
  player.setMusic(c.music?await get('media',c.music):null)
  const blob=await player.play(chain,{record:true,format:c.style.format,signal,onFrame:(_,v,max)=>step(title+' · '+clock(v)+' / '+clock(max)+' · Keep this tab visible.',v/max)})
  signal.throwIfAborted()
  const key=c.id+'-video'
  await put('media',blob,key)
  c.output=key;c.rendered=Date.now();c.warnings=player.warnings||[]
}
async function renderBatch(items,signal,step){
  for(const [i,c] of items.entries()){
    await render(c,signal,step,'Clip '+(i+1)+' of '+items.length)
    await save()
  }
}
async function batch(items,autoPost=false){
  try{await busy('Exporting clips',(s,n)=>renderBatch(items,s,n))}
  finally{review()}
  if(autoPost&&items.length)await publisher.auto(items)
}
$('prepare').onclick=safe(()=>batch(kept(),true))
$('allDrafts').onclick=safe(()=>publisher.add(kept().filter(ready)))
$('zip').onclick=safe(()=>busy('Packaging ready clips',async(signal,step)=>{
  const entries=[]
  for(const [i,c] of kept().filter(ready).entries()){
    signal.throwIfAborted()
    const name='clip-'+String(i+1).padStart(2,'0'),blob=await get('media',c.output)
    entries.push({name:name+'.'+ext(blob),blob},{name:name+'.txt',blob:new Blob([c.uploadTitle])},{name:name+'.json',blob:json(metadata(c))})
    const text=subtitle(c)
    if(text)entries.push({name:name+'.srt',blob:new Blob([text])})
    step('Packing '+name)
  }
  const blob=await archive(entries)
  signal.throwIfAborted();download(blob,'splicewing-studio.zip')
}))
$('recapFormat').onchange=()=>options($('recapLength'),$('recapFormat').value==='vertical'?{30:'30 s',60:'1 min',120:'2 min',180:'3 min'}:{300:'5 min',600:'10 min',900:'15 min',1200:'20 min'})
$('recapFormat').onchange()
for(const kind of ['recap','countdown'])$(kind).onclick=safe(async()=>{
  const title=kind==='recap'?p.name+' · Recap':$('countTitle').value||'Top moments'
  const {tracks,chapters}=montage(p,kept(),kind,+$('recapLength').value,title)
  const c=newClip(p,{title,start:0,end:durationOf(tracks)})
  c.style.format=kind==='recap'?$('recapFormat').value:'vertical'
  c.description=chapters.map(ch=>clock(ch.at).split('.')[0]+' '+ch.title).join('\n')
  await busy('Building '+kind,(signal,step)=>render(c,signal,step,title,tracks))
  p.compilations??=[];p.compilations.push(c)
  await commit()
})
async function runScript(script,signal,step){
  let mode=script.mode
  if(script.url&&mode==='auto'&&!local)mode='video'
  if(script.url&&mode==='auto'){
    step('Checking whether the source is live…')
    mode=(await api('detect',{url:script.url,authorized:true},signal)).mode
  }
  const total=script.url&&mode==='live'?script.segments:1
  let next,remaining=script.max
  const provider=script.provider||'local'
  if(provider!=='local'&&!providers.includes(provider))throw Error('Connect '+provider+' in Projects before running this workflow.')
  const options={...script,mode,authorized:true,provider,target:0,scan:'auto',language:'auto',requireProvider:true}
  const prefetch=()=>acquire(options,signal).then(file=>({file}),error=>({error}))
  for(let i=0;i<total&&remaining>0;i++){
    signal.throwIfAborted()
    if(script.url){
      step('Capturing segment '+(i+1)+' of '+total)
      const result=await (next||prefetch())
      if(result.error)throw result.error
      next=i+1<total?prefetch():null
      await create(options,result.file,signal,step)
    }else{
      if(!p)throw Error('Open a project first or provide a source URL.')
      if(!p.cues.length&&(script.model!=='off'||provider!=='local')){
        await ensureSpeech(p,file,options,signal,step)
        invalidateAll()
      }
    }
    let choices=kept().filter(c=>c.score>=script.minimum)
    if(!script.url&&provider!=='local'&&choices.length){
      step('Ranking kept clips with '+provider+'…')
      const order=await ai(choices.map(c=>({words:captionText(c)})),provider,signal)
      const top=order.map(row=>choices[row.id])
      choices=[...top,...choices.filter(c=>!top.includes(c))]
      p.ranking=provider+' ranked kept clips'
    }
    const items=choices.slice(0,Math.min(script.count,remaining))
    for(const c of items){invalidate(c);rules(p,c,script)}
    await renderBatch(items,signal,step)
    remaining-=items.length
    review()
    signal.throwIfAborted()
    if(items.length&&script.posting!=='files')await publisher.submit(items,script)
  }
  if(remaining===script.max)throw Error('No kept moments reached the minimum score.')
}
async function boot(){
  if(local){
    const status=await api('status')
    providers=status.providers
    providerOptions()
    for(const name of providers)$('writer').add(new Option(name,name))
  }
  if(!local)serviceForm($('serviceForm'),setConnection)
  await publisher.setup()
  const id=location.hash.slice(1)
  if(/^youtube=[a-zA-Z0-9_-]{11}$/.test(id)){
    $('link').value='https://www.youtube.com/watch?v='+id.slice(8)
    window.history.replaceState(null,'',location.pathname)
  }
  if(id&&await get('projects',id))await load(id)
  else await navigate('projects')
  await publisher.resume()
}
safe(boot)()
