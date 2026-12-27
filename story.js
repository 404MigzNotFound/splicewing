import {clamp,clock} from './clips.js'
import {cleanParts,cleanCaptions,mustMute,overlaps,candidates,selectClips,youtubeId} from './planner.js'

export const templates={
  'Context Hit':['creator','crop','#d1f56a','build',2],
  'Word Punch':['impact','crop','#ffca53','word',3],
  'White Editorial':['editorial','white','#192137','phrase',1],
  'Reaction Context':['reaction','blur','#ff937c','build',2],
  'Ranked Moments':['story','blur','#ffd24b','phrase',2],
  'Boxed Word':['boxed','crop','#99f8ce','word',2],
  'Yellow Box Reveal':['yellow','blur','#ffdc35','build',2],
  'Facecam Word':['facecam','face','#9deaff','word',2],
  'Cam Split':['creator','split','#8ee5bc','word',1],
  'Glow Card':['neon','split','#c8a1ff','phrase',2],
  'Rainbow Hype':['rainbow','crop','#ff7267','build',2],
  'Rainbow Rapid':['rapid','crop','#ffc96e','word',3],
  'Neon Phrase':['neon','blur','#56fff4','phrase',2],
  'Lowercase Rage':['lowercase','face','#ff5c71','build',3],
  'Letterbox Raw':['raw','blur','#ffffff','phrase',0],
  'Meme Reveal':['meme','crop','#ffd466','word',3],
  'Skull Ending':['comic','face','#ff8669','phrase',3]
}
export const looks=['clean','creator','terminal','impact','podcast','explainer','story','reaction','editorial','boxed','yellow','facecam','rainbow','rapid','neon','lowercase','raw','meme','meme-phrase','comic','reaction-hits','off']
export const effects=['Zoom','Shake','Flash','Freeze','Replay','Pop text','Action label','Sound']
export const uid=()=>crypto.randomUUID()
export function sourceKind(value){
  if(youtubeId(value))return 'YouTube'
  try{
    const u=new URL(value)
    if(u.protocol!=='https:'||u.port||u.username||u.password)return ''
    const host=u.hostname.replace(/^www\./,'')
    if(host==='twitch.tv'&&/^\/(videos\/\d+|[\w-]+(\/clip\/[\w-]+)?)\/?$/.test(u.pathname))return 'Twitch'
    if(host==='clips.twitch.tv'&&/^\/[\w-]+\/?$/.test(u.pathname))return 'Twitch'
    if(host==='kick.com'&&/^\/[\w-]+(\/(videos|clips)\/[\w-]+)?\/?$/.test(u.pathname))return 'Kick'
  }catch{}
  return ''
}
export function styleFor(template){
  const [look,layout,color,reveal,motion]=templates[template]||templates['Context Hit']
  const meme=['Meme Reveal','Skull Ending'].includes(template)
  return {template,look,layout,color,reveal,motion,offset:0,font:'Arial',position:layout==='split'?'seam':'lower',
    headline:true,hold:false,hookSeconds:2.4,series:'',visual:meme?'rays':'off',sound:meme?'hit':'off',db:-27,
    punch:meme,progress:false,pause:0,loop:false,censor:'keep',crop:50,manual:false,camX:15,camY:18,camSize:30,
    cold:false,track:false,volume:.16,format:'vertical'}
}
export function words(cues){
  return cues.flatMap((c,index)=>{
    if(c.words?.length)return c.words.map(w=>({...w,index}))
    const pieces=c.text.trim().split(/\s+/).filter(Boolean)
    return pieces.map((text,i)=>({text,index,start:c.start+(c.end-c.start)*i/pieces.length,end:c.start+(c.end-c.start)*(i+1)/pieces.length}))
  }).sort((a,b)=>a.start-b.start)
}
export function scored(p,clip){
  const events=p.signals.filter(s=>s.at>=clip.start&&s.at<clip.end)
  const peak=events.reduce((b,s)=>(s.energy||0)+(s.motion||0)>b.value?{at:s.at,value:(s.energy||0)+(s.motion||0)}:b,{at:clip.start+.65*(clip.end-clip.start),value:0})
  const text=clip.words||''
  const type=/clip (it|that)|save that/i.test(text)?'Clip that':/haha|funny|laugh|lmao|tawa/i.test(text)?'Funny':
    /\b(finally|wow|omg|no way|let.s go|grabe|what|wait)\b|!+/i.test(text)||peak.value>.8?'Hype':clip.reason||'Moment'
  const score=Math.min(99,Math.round(29+12*(clip.score||0)+Math.min(15,peak.value*9)+(['Funny','Hype','Clip that'].includes(type)?12:0)))
  return {peak:peak.at,type,score}
}
export function optionsFor(p,count,seconds,template){
  const meme=['Meme Reveal','Skull Ending'].includes(template)
  const n=Number(count)||clamp(Math.ceil(p.duration/180),3,12)
  const pool=candidates({duration:p.duration,count:n,seconds:meme?Math.min(23,Number(seconds)||18):Number(seconds),captions:p.cues,flags:p.flags,signals:p.signals})
  // Emphasize reveal and reaction cues without trusting external timestamps.
  if(meme)for(const c of pool)if(/!|\?|suddenly|finally|reveal|wait|surprise|what|haha|grabe/i.test(c.words))c.score+=2
  return {pool,n}
}
export function shortlist(p,opts,ranked=[]){
  const {pool,n}=opts
  const picks=selectClips(pool,n,ranked)
  return picks.map(clip=>({...clip,...scored(p,clip)}))
}
export function newClip(p,item,template=p.template){
  const title=(item.title&&item.title!=='Highlight'?item.title:p.context||p.name+' · '+clock(item.start)).slice(0,96)
  const text=cleanCaptions(p.cues,p.flags).filter(c=>overlaps(c,item)).map(c=>c.text).join(' ')
  const details=scored(p,{...item,words:text})
  return {id:uid(),start:item.start,end:item.end,title,hook:title,uploadTitle:title,context:p.context||'',checked:item.checked!==false,
    description:item.description||[p.context,text.slice(0,280),p.url,'#Shorts'].filter(Boolean).join('\n'),tags:'Shorts, highlights',category:'24',
    style:styleFor(template),effects:[],cuts:[],parts:[],muted:!!p.muted,reason:item.reason||'Manual selection',...details,
    score:item.type?item.score:details.score}
}
export function project({name,duration,cues=[],flags=[],signals=[],context='',url='',template='Context Hit',demo=false,muted=false}){
  return {id:uid(),name,duration,cues,flags,signals,context,url,template,demo,muted,clips:[],ideas:[],updated:Date.now()}
}
export function checks(p,c){
  const notes=[]
  const total=durationOf(assemble(p,c))
  if(!total)notes.push('Empty selection')
  if(total>60&&c.style.format==='vertical')notes.push('Over one minute')
  if(!p.cues.some(w=>w.start<c.start+2&&w.end>c.start))notes.push('Check opening speech')
  if(!c.style.cold&&!c.effects.some(e=>e.at<c.start+3)&&!c.style.headline)notes.push('Slow opening')
  if(!c.uploadTitle.trim())notes.push('Missing upload title')
  if(c.style.layout==='split'&&!c.style.manual)notes.push('Review facecam placement')
  return notes
}
export function censorWord(text){
  return /\b(fuck\w*|shit\w*|bitch\w*|asshole|putangina|tangina|gago|piss\w*)\b/i.test(text)
}
export function assemble(p,c){
  const all=[{start:c.start,end:c.end},...c.parts]
  const muted=c.muted||all.some(part=>mustMute(part,p.flags))
  const flags=p.flags.concat(c.cuts.map(r=>({...r,mode:'cut'})))
  const speech=cleanCaptions(p.cues,p.flags)
  if(c.style.pause>0){
    let prev
    for(const cue of speech){
      if(prev&&cue.start-prev>c.style.pause)flags.push({mode:'cut',start:prev+.085,end:cue.start-.08})
      prev=Math.max(prev||0,cue.end)
    }
  }
  if(c.style.cold)all.unshift({start:Math.max(c.start,c.peak-.75),end:Math.min(c.end,c.peak+.9)})
  if(c.style.loop)all.push({start:c.start,end:Math.min(c.start+.32,c.end)})
  const out=[]
  for(const span of all){
    for(const range of cleanParts(Math.max(0,span.start),Math.min(p.duration,span.end),flags)){
      if(range.end-range.start<.04)continue
      const parts=c.effects.filter(e=>['Freeze','Replay'].includes(e.kind)&&e.at>=range.start&&e.at<range.end).sort((a,b)=>a.at-b.at)
      let left=range.start
      function add(start,end,extra={}){
        if(end-start>.01)out.push({start,end,c,muted,...extra})
      }
      for(const e of parts){
        add(left,e.at)
        if(e.kind==='Freeze')add(e.at,e.at+e.length,{freeze:true})
        else add(Math.max(range.start,e.at-e.length),e.at)
        left=e.at
      }
      add(left,range.end)
    }
  }
  let elapsed=0
  return out.map(s=>{const offset=elapsed;elapsed+=s.end-s.start;return {...s,offset}})
}
export const durationOf=parts=>parts.reduce((v,s)=>v+s.end-s.start,0)
export function montage(p,items,kind,seconds,title=''){
  const countdown=kind==='countdown'
  if(countdown&&(items.length<2||items.length>5))throw Error('Keep two to five clips for a countdown.')
  const ordered=items.slice().sort((a,b)=>countdown?a.score-b.score:a.start-b.start)
  const tracks=[],chapters=[]
  let elapsed=0
  for(const [i,c] of ordered.entries()){
    const number=ordered.length-i
    const chapter=(countdown?'#'+number+' · ':'')+c.title
    const spans=assemble(p,c)
    if(!spans.length)continue
    chapters.push({at:elapsed,title:chapter})
    if(countdown){
      tracks.push({card:chapter,heading:title||'Top moments',start:0,end:1.2,muted:true,c})
      elapsed+=1.2
    }
    let remaining=countdown?Infinity:(seconds-elapsed)/(ordered.length-i)
    for(const s of spans){
      const duration=Math.min(remaining,s.end-s.start)
      if(duration<.03)break
      tracks.push({...s,end:s.start+duration})
      remaining-=duration;elapsed+=duration
    }
  }
  return {tracks,chapters}
}
export function subtitles(p,tracks){
  const out=[]
  let offset=0
  for(const s of tracks){
    if(!s.card&&!s.freeze){
      const delay=s.c.style.offset/1000
      for(const cue of cleanCaptions(p.cues,p.flags)){
        const start=Math.max(0,cue.start+delay-s.start)
        const end=Math.min(s.end-s.start,cue.end+delay-s.start)
        if(end>start)out.push({start:offset+start,end:offset+end,text:cue.text})
      }
    }
    offset+=s.end-s.start
  }
  return out
}
export const rule=(template,data)=>template.replace(/\{(title|context|transcript|sourceTitle|sourceUrl|start|end)\}/g,(_,key)=>data[key]??'')
export const manilaDay=(t=Date.now())=>new Date(t+8*3600000).toISOString().slice(0,10)
export function slots(day,times,count,now=Date.now(),occupied=[]){
  const days=new Set(occupied.map(v=>new Date(v).toISOString()))
  const entries=[...new Set(times.split(',').map(x=>x.trim()))].sort()
  if(!entries.length||entries.some(x=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(x)))throw Error('Use Manila times like 09:00, 18:00.')
  const start=Date.parse(day+'T00:00:00+08:00')
  if(!Number.isFinite(start))throw Error('Choose a first day.')
  const result=[]
  for(let d=0;d<740&&result.length<count;d++){
    for(const entry of entries){
      const [h,m]=entry.split(':').map(Number)
      const t=start+86400000*d+(h*60+m)*60000
      const iso=new Date(t).toISOString()
      if(t>now+60000&&!days.has(iso))result.push(iso)
      if(result.length===count)break
    }
  }
  if(result.length<count)throw Error('Choose a later start date.')
  return result
}
