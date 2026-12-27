import {clamp,crop} from './clips.js'
import {panelRect} from './framing.js'
import {words,segmentCue} from './story.js'
import {overlaps} from './planner.js'

function panel(g,frame,sw,sh,x,y,w,h,focus,zoom,cy=.5){
  const [, ,width,height]=crop(sw,sh,w/h,focus)
  const rw=width/zoom,rh=height/zoom
  g.drawImage(frame,clamp((sw-rw)*focus,0,sw-rw),clamp((sh-rh)*cy,0,sh-rh),rw,rh,x,y,w,h)
}
function text(g,string,x,y,size,color,box='',max=.88,font='Arial'){
  const w=g.canvas.width
  g.save()
  g.font='900 '+Math.round(size)+'px "'+font+'",Arial,sans-serif'
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round'
  if(box){
    g.fillStyle=box
    const width=Math.min(g.measureText(string).width,max*w)+size*.49
    g.fillRect(x-width/2,y-size*.65,width,size*1.3)
  }else{
    g.strokeStyle='#0c1018e6';g.lineWidth=size*.115
    g.strokeText(string,x,y,max*w)
  }
  g.fillStyle=color;g.fillText(string,x,y,max*w)
  g.restore()
}
function title(g,label,y,size,color,box,font){
  const lines=[]
  for(const w of label.trim().split(/\s+/)){
    if(!lines.length||lines.at(-1).length+w.length>22)lines.push(w)
    else lines[lines.length-1]+=' '+w
  }
  lines.slice(0,3).forEach((line,i)=>text(g,line,g.canvas.width/2,y+size*1.26*i,size,color,box,.84,font))
}
function caption(g,cue,time,s,w,h,unit){
  if(!cue||s.look==='off'||s.captions===false)return
  const tokens=words([cue])
  if(!tokens.length)return
  let i=tokens.findLastIndex(v=>v.start<=time)
  if(i<0)i=0
  const n=s.reveal==='word'?1:s.look==='raw'?10:5
  const from=Math.floor(i/n)*n
  const row=tokens.slice(from,s.reveal==='build'?i+1:from+n)
  const style=s.look
  const word=v=>['lowercase','raw'].includes(style)?v.text.toLowerCase():
    ['clean','editorial','story','podcast'].includes(style)?v.text:v.text.toUpperCase()
  let size=unit*({raw:.037,editorial:.048,clean:.055,terminal:.055,explainer:.051,story:.057,impact:.104,comic:.11,meme:.108,facecam:.09,rapid:.116,boxed:.092,yellow:.09}[style]||.075)
  size*=1+s.motion*.04*Math.max(0,1-(time-tokens[i].start)*7)
  const y=h*({upper:.28,lower:.745,center:.54,seam:(s.panelHeight??38)/100+.015}[s.position]||.745)
  const font=style==='terminal'?'monospace':style==='editorial'?'Georgia':style==='comic'?'Impact':s.font
  g.save()
  if(['neon','reaction-hits'].includes(style)){g.shadowBlur=unit*.034;g.shadowColor=s.color}
  if(['reaction','meme','meme-phrase'].includes(style)){g.translate(w/2,y);g.rotate(-.045);g.translate(-w/2,-y)}
  g.font='900 '+Math.round(size)+'px "'+font+'",Arial,sans-serif'
  const widths=row.map(v=>g.measureText(word(v)).width+size*.32)
  const total=widths.reduce((a,b)=>a+b,0)
  const scale=Math.min(1,w*.88/total)
  let x=(w-total*scale)/2
  row.forEach((v,j)=>{
    const on=j+from===i
    let color=on?s.color:'#ffffff'
    if(['rainbow','rapid'].includes(style))color='hsl('+((j+from)*83%360)+' 100% 70%)'
    const box=style==='yellow'?'#ffde35':style==='boxed'||style==='terminal'?'#111520':on&&['podcast','explainer'].includes(style)?s.color:''
    if(box&&box!=='#111520')color='#10131a'
    if(style==='editorial')color=on?'#ffea76':'#ffffff'
    text(g,word(v),x+widths[j]*scale/2,y,size*scale,color,box,widths[j]*scale/w,font)
    x+=widths[j]*scale
  })
  g.restore()
}
export function fitFrame(g,frame,layout,zoom=1){
  const {width:w,height:h}=g.canvas
  const sw=frame.videoWidth||frame.width,sh=frame.videoHeight||frame.height
  g.save()
  g.fillStyle=layout==='white'?'#faf8ef':'#101219'
  g.fillRect(0,0,w,h)
  if(layout==='blur'){
    g.save();g.filter='blur('+Math.round(Math.min(w,h)*.03)+'px) brightness(52%)'
    panel(g,frame,sw,sh,-40,-40,w+80,h+80,.5,1);g.restore()
  }
  const scale=Math.min(w/sw,h/sh)*(layout==='fit'?1:Math.min(1.25,zoom))
  g.drawImage(frame,(w-sw*scale)/2,(h-sh*scale)/2,sw*scale,sh*scale)
  g.restore()
}
export function draw(g,frame,p,segment,at,elapsed,duration,original=false,face=null){
  const {width:w,height:h}=g.canvas
  const unit=Math.min(w,h)
  const c=segment.c,s=c.style
  g.save()
  g.fillStyle='#101219';g.fillRect(0,0,w,h)
  if(segment.card){
    text(g,segment.heading,w/2,h*.31,unit*.049,'#d1f56a')
    title(g,segment.card,h*.43,unit*.087,'#ffffff','',s.font)
    g.restore();return
  }
  const sw=frame.videoWidth||frame.width,sh=frame.videoHeight||frame.height
  if(!sw||!sh){g.restore();return}
  const beat=segment.accents?.some(t=>at>=t&&at<t+.23)
  const zoomPhase=Math.max(beat?1:0,1-Math.abs(c.peak-at)*1.9)
  const active=c.effects.filter(e=>at>=e.at&&at<e.at+e.length)
  const effect=kind=>active.some(e=>e.kind===kind)
  const focus=!s.manual&&face&&s.layout==='face'?face.x:s.crop/100
  const zoom=1+(beat?.11:0)+(effect('Zoom')?.27:0)+(s.punch?Math.max(0,1-(elapsed%2)*3)*.12:0)+s.motion*.042*zoomPhase
  if(!original&&effect('Shake')){g.translate(w*.012*Math.sin(89*at),h*.008*Math.cos(104*at));g.translate(w/2,h/2);g.scale(1.04,1.04);g.translate(-w/2,-h/2)}
  if(original||['white','blur','fit'].includes(s.layout)){
    fitFrame(g,frame,original?'fit':s.layout,zoom)
  }else if(s.layout==='split'){
    const top=h*(s.panelHeight??38)/100
    for(const k of ['game','cam']){
      const cam=k==='cam'
      const r=panelRect(s,k,sw/sh,w/h,face,cam?(beat?1.09:1):zoom)
      g.drawImage(frame,r.x*sw,r.y*sh,r.width*sw,r.height*sh,0,cam?0:top,w,cam?top:h-top)
    }
    g.fillStyle=s.color;g.fillRect(0,top-3,w,6)
  }else panel(g,frame,sw,sh,0,0,w,h,focus,zoom)
  if(original){g.restore();return}
  if(effect('Flash')){g.fillStyle='#ffffff85';g.fillRect(0,0,w,h)}
  if(beat||s.visual!=='off'&&zoomPhase>.4){
    g.save();g.globalAlpha=zoomPhase*.8;g.strokeStyle=s.color;g.lineWidth=unit*.026;g.strokeRect(0,0,w,h)
    if(s.visual==='rays'){
      for(let i=0;i<36;i++){
        const x=Math.cos(i*Math.PI/18)*w,y=Math.sin(i*Math.PI/18)*h
        g.beginPath();g.moveTo(w/2+x,h/2+y);g.lineTo(w/2+x*.41,h/2+y*.41);g.stroke()
      }
    }
    g.restore()
  }
  if(s.headline&&(s.hold||elapsed<s.hookSeconds))title(g,c.hook||c.title,.135*h,unit*.054,s.layout==='white'?'#171925':'#ffffff',s.layout==='white'?'#faf8ef':'#10121de8',s.font)
  if(c.context&&elapsed<s.hookSeconds)text(g,c.context,w/2,h*.254,unit*.037,s.color,'#10121dd9')
  if(s.series)text(g,s.series,w/2,h*.064,.031*unit,'#14151a',s.color)
  const t=at-s.offset/1000
  const cue=p.cues.find(row=>row.start<=t&&row.end>t&&!p.flags.some(f=>overlaps(f,row)))
  caption(g,segmentCue(cue,segment),t,s,w,h,unit)
  for(const e of active){
    if(e.kind==='Pop text'||e.kind==='Action label')text(g,e.text,w*e.x/100,h*e.y/100,unit*(e.kind==='Pop text'?.10:.055),e.kind==='Pop text'?s.color:'#101219',e.kind==='Pop text'?'':s.color)
  }
  if(s.template==='Skull Ending'&&duration-elapsed<1.1)text(g,'💀',w/2,h*.45,unit*.28,'white')
  if(s.progress){g.fillStyle=s.color;g.fillRect(0,h-10,w*elapsed/duration,10)}
  g.restore()
}
