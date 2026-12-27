export const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
export const hundredth=t=>Math.round(t*100)/100
export function clock(t) {
  const ticks=Math.round(t*100)
  const pad=n=>String(n).padStart(2,'0')
  return pad(Math.floor(ticks/6000))+':'+pad(Math.floor(ticks/100)%60)+'.'+pad(ticks%100)
}
export function crop(w,h,ratio,position) {
  const width=Math.min(w,h*ratio),height=Math.min(h,w/ratio)
  return [(w-width)*position,(h-height)*position,width,height]
}
export function parse(text,length) {
  const seconds=s=>s.replace(',','.').split(':').reduce((total,x)=>total*60+Number(x),0)
  const pattern=/^(\d{1,3}:\d\d(?::\d\d)?[,.]\d{1,3})\s*-->\s*(\d{1,3}:\d\d(?::\d\d)?[,.]\d{1,3})/
  const items=[]
  for(const block of text.replace(/\r/g,'').split(/\n[ \t]*\n/)){
    const lines=block.trim().split('\n')
    const i=lines.findIndex(line=>pattern.test(line))
    if(i<0)continue
    const [,a,b]=lines[i].match(pattern)
    const start=seconds(a),end=Math.min(length,seconds(b))
    const content=lines.slice(i+1).join(' ').replace(/<[^>]*>/g,'').trim()
    if(end>start&&content)items.push({start,end,text:content})
  }
  return items.sort((a,b)=>a.start-b.start)
}
export function srt(items,left,right) {
  function stamp(t) {
    const ms=Math.round(t*1000)
    const pad=n=>String(n).padStart(2,'0')
    return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+','+String(ms%1000).padStart(3,'0')
  }
  return [...items].filter(c=>c.text.trim()&&c.end>left&&c.start<right)
    .sort((a,b)=>a.start-b.start).map((c,i)=>[i+1,
      stamp(Math.max(0,c.start-left))+' --> '+stamp(Math.min(right,c.end)-left),
      c.text.trim()].join('\n')).join('\n\n')
}
// Slide a window across the transcript. Reward concentrated speech, with a
// small preference for complete thoughts and varied vocabulary.
export function highlight(cues,duration) {
  const sorted=cues.filter(c=>c.text.trim()).sort((a,b)=>a.start-b.start)
  let best
  for(const [i,first] of sorted.entries()){
    let words=0,end=first.start
    const distinct=new Set()
    for(let j=i;j<sorted.length&&sorted[j].start<first.start+15;j++){
      const c=sorted[j]
      const tokens=c.text.toLowerCase().split(/\s+/)
      const fraction=Math.min(1,(first.start+15-c.start)/(c.end-c.start))
      words+=tokens.length*fraction
      tokens.slice(0,Math.ceil(tokens.length*fraction)).forEach(s=>distinct.add(s))
      end=Math.max(end,Math.min(c.end,first.start+15))
      const score=(words+distinct.size*.5+(/[.!?]$/.test(c.text)&&fraction===1?2:0))/Math.max(6,end-first.start)
      if(!best||score>best.score)best={start:first.start,end:Math.min(duration,end),score}
    }
  }
  return best
}
