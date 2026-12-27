import {cloudSource,cloudRank,online} from './cloud.js'
import {layouts,spokenText,sourceKind,styleFor,optionsFor,shortlist,newClip,scored,rule,templates,project} from './story.js'
import {api,local} from './vault.js'
import {sample} from './signals.js'
import {parse} from './clips.js'
import {cleanCaptions,overlaps} from './planner.js'

export const models={'off':'Use captions or signals','browser':'Browser · Whisper Tiny','tiny.en':'Fast · English','tiny':'Fast · multilingual','base.en':'Balanced · English','base':'Balanced · multilingual','small.en':'Small · English','small':'Small · multilingual','medium':'Medium · multilingual'}
export function validate(form){
  if(!form||typeof form!=='object')throw Error('Choose a workflow.')
  const result={layout:form.layout||'template',provider:form.provider||'local'}
  if(result.layout!=='template'&&!Object.hasOwn(layouts,result.layout))throw Error('Invalid video layout.')
  if(!['local','GROQ','OPENAI','ANTHROPIC','GEMINI'].includes(result.provider))throw Error('Invalid ranking provider.')
  for(const [name,min,max] of [['segments',1,48],['seconds',10,1800],['count',1,12],['minimum',0,99],['max',1,30],['daily',1,50]]){
    const n=Number(form[name])
    if(!Number.isInteger(n)||n<min||n>max)throw Error(name+' must be between '+min+' and '+max+'.')
    result[name]=n
  }
  for(const [key,values] of Object.entries({mode:['auto','live','video'],template:Object.keys(templates),model:Object.keys(models),format:['vertical','horizontal'],posting:['files','private','unlisted','public','scheduled']})){
    if(!values.includes(form[key]))throw Error('Invalid '+key+'.')
    result[key]=form[key]
  }
  for(const key of ['name','url','context','title','description','tags'])result[key]=String(form[key]||'').trim().slice(0,4600)
  if(!result.name||!result.title||result.url&&!sourceKind(result.url))throw Error('Check the name, title rule and source URL.')
  result.kids=form.kids===true;result.resume=form.resume===true
  return result
}
export function rules(p,c,script){
  const transcript=spokenText(p,c).slice(0,1150)
  const data={title:c.title,context:script.context||p.context,transcript,sourceTitle:p.name,sourceUrl:p.url,start:c.start,end:c.end}
  c.uploadTitle=rule(script.title,data).slice(0,100)
  c.description=rule(script.description,data).slice(0,4500)
  c.tags=[c.tags,script.tags].filter(Boolean).join(', ').slice(0,420)
  c.style={...styleFor(script.template),format:script.format}
  if(script.layout&&script.layout!=='template')c.style.layout=script.layout
  return c
}
export async function acquire(opts,signal,note){
  if(!sourceKind(opts.url))throw Error('Enter a supported YouTube, Twitch or Kick URL.')
  if(!opts.authorized)throw Error('Confirm your permission to import this source.')
  if(!local&&!online())throw Error('Connect your hosted service in Projects to import a link or attach a matching video.')
  const blob=!local?await cloudSource(opts,signal,note):await api('source',{url:opts.url,authorized:true,mode:opts.mode,seconds:opts.seconds,rangeStart:opts.rangeStart,rangeSeconds:opts.rangeSeconds},signal)
  return new File([blob],sourceKind(opts.url)+' import.mp4',{type:blob.type})
}
export async function makeSource(opts,file,player,signal,note){
  if(opts.url&&!sourceKind(opts.url))throw Error('Check the source URL.')
  if(!file&&!opts.demo){note('Importing authorized media…');file=await acquire(opts,signal,note)}
  if(file?.size>4*1024**3)throw Error('Choose a video up to 4 GB.')
  const p=project({name:opts.name||file?.name||'Afterglow',duration:opts.demo?18:0,context:opts.context,template:opts.template,demo:!!opts.demo,url:opts.url})
  if(!opts.demo&&opts.rangeSeconds)p.sourceOffset=opts.rangeStart
  note('Reading source…')
  try{await player.load(p,file)}
  catch(e){
    if(!local||!file)throw e
    note('Converting to a browser-compatible MP4…')
    const blob=await api('convert',file,signal)
    file=new File([blob],p.name+'.mp4',{type:'video/mp4'})
    await player.load(p,file)
  }
  if(opts.demo){
    p.cues=['Wait for the last light','The sun reaches the ridge.','Look how the sky changes!','And now it’s gold.'].map((text,i)=>({start:i*4.5,end:i*4.5+3.75,text}))
    p.signals=Array.from({length:150},(_,i)=>({at:i*.12,energy:.2+.65*Math.sin(i*.18)**2,motion:i%35===0?.8:0}))
  }
  if(opts.subs){
    if(opts.subs.size>5000000)throw Error('Use subtitles under 5 MB.')
    p.cues=parse(await opts.subs.text(),p.duration)
    if(!p.cues.length)throw Error('No matching timed captions found.')
  }
  return {p,file}
}
async function browserSpeech(file,language,start,end,signal,note){
  if(file.size>200*1024**2||end>600)throw Error('Browser speech supports 10 minutes and 200 MB. Use local transcription for longer videos.')
  const raw=await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer())
  signal.throwIfAborted()
  const samples=raw.getChannelData(0).slice(Math.floor(start*16000),Math.ceil(end*16000))
  const worker=new Worker('./speech.js',{type:'module'})
  try{
    return await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
      worker.onerror=()=>reject(Error('Browser speech failed.'))
      worker.onmessage=({data})=>{
        if(data.failed)reject(Error('Speech model unavailable. Import an SRT or try the local engine.'))
        else if(data.status)note(data.status)
        else resolve(data)
      }
      worker.postMessage({samples,offset:start,duration:end-start,language,wordLevel:true},[samples.buffer])
    })
  }finally{worker.terminate()}
}
export async function speech(p,file,opts,signal,note,range){
  if(!file)throw Error('Attach a video first.')
  const {model,language='auto',scan='auto'}=opts
  const query=new URLSearchParams({model,language,scan,start:range?Math.floor(range.start):0,end:range?Math.ceil(range.end):0})
  note('Finding spoken words…')
  const response=model==='browser'?await browserSpeech(file,language,range?.start||0,range?.end||p.duration,signal,note):await api('analyze?'+query,file,signal)
  if(!response.cues?.length)throw Error('No speech found in that interval.')
  const span=range?{start:Math.floor(range.start),end:Math.ceil(range.end)}:{start:0,end:p.duration}
  p.cues=p.cues.filter(w=>!overlaps(w,span)).concat(response.cues).sort((a,b)=>a.start-b.start)
  if(response.signals)p.signals=p.signals.filter(x=>!x.energy||x.at<span.start||x.at>span.end).concat(response.signals)
  p.language=response.language||language
  p.minutes=(range?p.minutes||0:0)+(response.minutes||0)
}
export async function ai(pool,provider,signal){
  if(!provider||provider==='local')return []
  const rows=pool.slice(0,80).map((c,id)=>({id,text:c.words?.slice(0,420)})).filter(w=>w.text).slice(0,16)
  if(!rows.length)throw Error(provider+' needs spoken words. Attach timed captions or select a speech model.')
  if(!local){
    if(provider!=='GROQ')throw Error('Only Groq is available on the hosted service.')
    return (await cloudRank(rows,signal)).clips
  }
  const res=await fetch('/api/rank',{method:'POST',headers:{'Content-Type':'application/json','X-Provider':provider},body:JSON.stringify(rows),signal})
  const data=await res.json()
  if(!res.ok)throw Error(data.error)
  if(!data.clips?.length)throw Error(provider+' returned no usable rankings.')
  return data.clips
}
export async function ensureSpeech(p,file,opts,signal,note){
  if(p.cues.length)return
  let model=opts.model||'off'
  if(model==='off'){
    if(!opts.provider||opts.provider==='local')return
    model=p.duration<=600&&file?.size<=200*1024**2?'browser':'base'
  }
  try{await speech(p,file,{...opts,model},signal,note)}
  catch(error){
    signal.throwIfAborted()
    if(model!=='browser'||!local||opts.model==='browser')throw error
    note('Browser speech unavailable. Trying the desktop speech engine…')
    await speech(p,file,{...opts,model:'base'},signal,note)
  }
}
export async function analyze(p,file,player,opts,signal,note){
  const warnings=[]
  const external=opts.provider&&opts.provider!=='local'
  try{await ensureSpeech(p,file,opts,signal,note)}
  catch(e){signal.throwIfAborted();if(opts.requireProvider&&external)throw e;warnings.push(e.message)}
  if(file&&!p.signals.some(s=>s.motion!==undefined)){
    p.signals.push(...await sample(file,player.src,p.duration,signal,note))
  }
  signal.throwIfAborted()
  note('Ranking moments…')
  const choices=optionsFor(p,opts.count,opts.target,opts.template)
  let ranked=[]
  if(external){
    note('Ranking excerpts with '+opts.provider+'…')
    try{ranked=await ai(choices.pool,opts.provider,signal)}
    catch(e){signal.throwIfAborted();if(opts.requireProvider)throw e;warnings.push(e.message+' Using local picks.')}
  }
  const picks=shortlist(p,choices,ranked)
  const used=picks.filter(pick=>Number.isInteger(pick.id)).length
  if(external&&!used&&ranked.length){
    const warning=opts.provider+' suggestions could not fit these clip boundaries.'
    if(opts.requireProvider)throw Error(warning)
    warnings.push(warning)
  }
  p.ranking=used?opts.provider+' · '+used+' of '+picks.length+' picks':'Local selection'+(external?' · '+opts.provider+' unused':'')
  if(!picks.length)throw Error('No playable moments found. Check the duration or exclusions.')
  const clips=picks.map(item=>{
    const c=newClip(p,item,opts.template)
    c.style={...c.style,...opts.style,format:opts.format}
    if(opts.style?.layout&&!opts.style.position)c.style.position=c.style.layout==='split'?'seam':'lower'
    return c
  })
  p.ideas=choices.pool.slice(0,40).map(item=>({...item,...scored(p,item)}))
  p.clips=clips;p.template=opts.template;p.warning=warnings.join(' ')
  p.opts={style:opts.style,model:opts.model,language:opts.language,scan:opts.scan,target:opts.target,template:opts.template,format:opts.format,provider:opts.provider,count:opts.count}
}
