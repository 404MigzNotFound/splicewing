import {clamp, hundredth} from './clips.js'

export const overlaps=(a,b)=>a.start<b.end&&b.start<a.end

export function youtubeId(value){
  let url
  try{url=new URL(value)}catch{return null}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null
  const host=url.hostname.replace(/^(www|m)\./,'')
  const parts=url.pathname.split('/').filter(Boolean)
  let id
  if(host==='youtu.be'&&parts.length===1)id=parts[0]
  if(host==='youtube.com'){
    if(url.pathname==='/watch')id=url.searchParams.get('v')
    if(parts.length===2&&['shorts','live','embed'].includes(parts[0]))id=parts[1]
  }
  return /^[a-zA-Z0-9_-]{11}$/.test(id||'')?id:null
}
export const watch=(id,t=0)=>'https://www.youtube.com/watch?v='+id+'&t='+Math.floor(t)+'s'

export function cleanParts(start,end,flags){
  const out=[]
  let cursor=start
  for(const r of flags.filter(r=>r.mode==='cut').sort((a,b)=>a.start-b.start)){
    if(r.end<=cursor||r.start>=end)continue
    if(r.start>cursor)out.push({start:cursor,end:r.start})
    cursor=Math.max(cursor,r.end)
  }
  if(cursor<end)out.push({start:cursor,end})
  return out
}
export const mustMute=(segment,flags)=>flags.some(r=>r.mode==='mute'&&overlaps(r,segment))
export const cleanCaptions=(rows,flags)=>rows.filter(row=>!flags.some(f=>overlaps(row,f)))

export function candidates({duration,captions,signals=[],flags=[],count,seconds}){
  if(!Number.isFinite(duration)||duration<=0||!Number.isInteger(count)||count<1||count>12)return []
  const ranges=cleanParts(0,duration,flags)
  const available=ranges.reduce((sum,r)=>sum+r.end-r.start,0)
  const target=seconds?clamp(seconds,1,180):clamp(Math.floor(available/count),3,45)
  const rows=cleanCaptions(captions,flags).filter(c=>c.text.trim()).sort((a,b)=>a.start-b.start)
  // The source can have a full day of loudness samples. Binary search
  // the sorted streams instead of rescanning the recording per window.
  const ordered=signals.slice().sort((a,b)=>a.at-b.at)
  let maxEnd=0
  const ends=rows.map(row=>maxEnd=Math.max(maxEnd,row.end))
  function lower(n,test){
    let lo=0,hi=n
    while(lo<hi){
      const mid=(lo+hi)>>1
      if(test(mid))hi=mid
      else lo=mid+1
    }
    return lo
  }
  const pool=[]
  for(const range of ranges){
    const span=range.end-range.start
    if(span<Math.min(duration,1))continue
    const size=Math.min(span,target)
    const latest=Math.max(range.start,range.end-size)
    const starts=new Set()
    function add(t){starts.add(clamp(hundredth(t),range.start,latest))}
    add(range.start);add(latest)
    // A bounded grid also covers long recordings with sparse captions.
    const step=Math.max(size/2,span/320)
    for(let i=1;range.start+i*step<latest;i++)add(range.start+i*step)
    const stride=Math.max(1,Math.ceil(rows.length/4200))
    for(let k=0;k<rows.length;k+=stride){
      const c=rows[k]
      if(c.start<range.start||c.start>=range.end)continue
      add(c.start-.12)
      add(c.end-size+.08)
    }
    // Keep the strongest local peaks at roughly uniform temporal spacing.
    const buckets=new Map()
    for(const s of ordered){
      if(s.at<range.start||s.at>=range.end)continue
      const index=Math.floor((s.at-range.start)/Math.max(1,span/1500))
      const best=buckets.get(index)
      if(!best||(s.motion||0)+(s.energy||0)>(best.motion||0)+(best.energy||0))buckets.set(index,s)
    }
    for(const s of buckets.values())add(s.at-size*.35)
    for(const start of starts){
      let end=Math.min(range.end,start+size)
      const nearby=[]
      for(let j=lower(ends.length,i=>ends[i]>start);j<rows.length&&rows[j].start<end;j++){
        if(rows[j].end>start)nearby.push(rows[j])
      }
      const complete=nearby.filter(c=>c.end<=end&&c.end>=start+size*.78&&/[.!?…]$/.test(c.text.trim())).at(-1)
      if(complete)end=complete.end
      const window={start,end}
      const words=nearby.filter(c=>overlaps(c,window)).map(c=>c.text.trim()).join(' ').slice(0,550)
      const tokens=words.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
      let motion=0,energy=0
      for(let j=lower(ordered.length,i=>ordered[i].at>=start);j<ordered.length&&ordered[j].at<end;j++){
        motion=Math.max(motion,ordered[j].motion||0)
        energy=Math.max(energy,ordered[j].energy||0)
      }
      const variety=Math.min(1,new Set(tokens).size/Math.max(6,(end-start)*2))
      const hook=/\?|\b(how|why|watch|imagine|secret|wait|paano|bakit|ganito|look|finally)\b/i.test(words.slice(0,110))
      const boundary=nearby.some(c=>c.start<start&&c.end>start)||nearby.some(c=>c.start<end&&c.end>end)
      const score=(variety*2+motion+energy+(hook ? .6 : 0)+(complete ? .6 : 0)+(boundary?0:.5)+.2)*Math.min(1,span/target)
      const reason=hook?'Opening hook':complete?'Complete thought':variety?'Speech density':
        energy>motion?'Audio peak':motion?'Scene change':'Evenly spaced'
      const title=words.split(/(?<=[.!?])\s/)[0].split(/\s+/).slice(0,10).join(' ').slice(0,85)||'Highlight'
      pool.push({...window,score,reason,title,words})
    }
  }
  // Retain varied starting points for the optional semantic ranking pass.
  pool.sort((a,b)=>b.score-a.score||a.start-b.start)
  const picks=[]
  for(const clip of pool){
    if(!picks.some(p=>Math.abs(p.start-clip.start)<Math.min(target,clip.end-clip.start)*.4))picks.push(clip)
    if(picks.length>=80)break
  }
  return [...picks,...pool].filter((p,i)=>i<picks.length||!picks.includes(p))
}

export function selectClips(pool,count,ranked=[]){
  const preferences=new Map()
  for(const r of ranked){
    if(!Number.isInteger(r.id)||!pool[r.id]||preferences.has(r.id))continue
    const item={...pool[r.id],id:r.id}
    for(const key of ['title','reason','description']){
      if(typeof r[key]==='string'&&r[key].trim())item[key]=r[key].trim().slice(0,key==='description'?320:96)
    }
    preferences.set(r.id,{item,bonus:1000/(2**preferences.size)})
  }
  // Pick the best full batch that fits. Greedy ranking can strand a few
  // seconds at each edge and return two clips where three would fit.
  if(!Number.isInteger(count)||count<1||count>12)return []
  const sorted=pool.map((c,id)=>{
    const pref=preferences.get(id)
    return {clip:pref?.item||c,weight:(c.score||0)+(pref?.bonus||0)}
  }).sort((a,b)=>a.clip.end-b.clip.end||a.clip.start-b.clip.start)
  const previous=sorted.map(({clip},i)=>{
    let left=0,right=i
    while(left<right){
      const m=(left+right)>>1
      if(sorted[m].clip.end<=clip.start)left=m+1
      else right=m
    }
    return left
  })
  const scores=[new Float64Array(sorted.length+1)]
  let k=0
  for(let j=1;j<=count;j++){
    const row=new Float64Array(sorted.length+1).fill(-Infinity)
    sorted.forEach(({weight},i)=>{row[i+1]=Math.max(row[i],scores[j-1][previous[i]]+weight)})
    if(row.at(-1)===-Infinity)break
    scores.push(row);k=j
  }
  const selected=[]
  for(let i=sorted.length;k>0&&i>0;){
    if(scores[k][i]===scores[k][i-1]){i--;continue}
    selected.push(sorted[i-1])
    i=previous[i-1];k--
  }
  return selected.sort((a,b)=>b.weight-a.weight||a.clip.start-b.clip.start).map(p=>p.clip)
}
