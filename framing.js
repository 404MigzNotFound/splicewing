import {clamp} from './clips.js'
import {$,safe} from './controls.js'

// Source-relative rectangles keep pointer edits, preview and final pixels aligned.
export function panelRect(style,which,sourceAspect,outputAspect,face=null,zoom=1){
  const camera=which==='cam'
  const split=(style.panelHeight??38)/100
  const aspect=outputAspect/(camera?split:1-split)
  const maxWidth=Math.min(1,aspect/sourceAspect)
  const width=clamp((style[which+'Size']??100)/100,.04,maxWidth)/zoom
  const height=width*sourceAspect/aspect
  const tracked=camera&&!style.manual&&face
  const cx=tracked?face.x:style[which+'X']!=null?style[which+'X']/100:width/2+(1-width)*style.crop/100
  const cy=tracked?face.y:(style[which+'Y']??50)/100
  return {x:clamp(cx-width/2,0,1-width),y:clamp(cy-height/2,0,1-height),width,height}
}
function setRect(s,k,x,y,w,h){
  const percent=v=>Math.round(v*10000)/100
  s[k+'Size']=percent(w)
  s[k+'X']=percent(clamp(x+w/2,w/2,1-w/2))
  s[k+'Y']=percent(clamp(y+h/2,h/2,1-h/2))
  if(k==='cam')s.manual=true
}
const vision='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14'
const model='https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
let fallback
async function loadDetector(){
  const {FilesetResolver,FaceDetector}=await import(vision+'/vision_bundle.mjs')
  const files=await FilesetResolver.forVisionTasks(vision+'/wasm')
  const engine=await FaceDetector.createFromOptions(files,{baseOptions:{modelAssetPath:model},runningMode:'IMAGE',minDetectionConfidence:.48})
  return {detect:async frame=>engine.detect(frame).detections.map(({boundingBox:b})=>({boundingBox:{x:b.originX,y:b.originY,width:b.width,height:b.height}}))}
}
export async function getDetector(){
  try{return await (fallback??=loadDetector())}catch(e){fallback=null;throw e}
}
export function cropControls(player,style,remember,refresh,repaint){
  const source=$('cropSource'),area=$('boxes')
  let drag,ratio=16/9
  const rect=k=>panelRect(style(),k,ratio,style().format==='horizontal'?16/9:9/16,player.face)
  function drawBoxes(){
    for(const k of ['game','cam']){
      const b=$(k+'Box'),r=rect(k)
      Object.assign(b.style,{left:r.x*100+'%',top:r.y*100+'%',width:r.width*100+'%',height:r.height*100+'%'})
    }
  }
  function drawSource(at){
    const s=style()
    $('splitTools').hidden=s.layout!=='split'
    if($('design').hidden||s.layout!=='split'||!$('edit').open)return
    const frame=player.src?player.v:player.scene(at)
    const sw=frame.videoWidth||frame.width,sh=frame.videoHeight||frame.height
    if(!sw||!sh)return
    ratio=sw/sh
    source.width=Math.round(640*Math.min(1,ratio))
    source.height=Math.round(source.width/ratio)
    area.style.aspectRatio=String(ratio)
    area.style.maxWidth=Math.round(ratio*320)+'px'
    source.getContext('2d').drawImage(frame,0,0,source.width,source.height)
    drawBoxes()
  }
  for(const k of ['game','cam']){
    const box=$(k+'Box')
    box.onpointerdown=e=>{
      if(e.button!==0)return
      e.preventDefault()
      player.stop()
      drag={k,x:e.clientX,y:e.clientY,start:rect(k),resize:e.target.tagName==='I',moved:false}
      box.setPointerCapture(e.pointerId)
    }
    box.onpointermove=e=>{
      if(!drag||k!==drag.k)return
      const dx=(e.clientX-drag.x)/area.clientWidth,dy=(e.clientY-drag.y)/area.clientHeight
      if(!drag.moved){
        if(Math.abs(dx)+Math.abs(dy)<.002)return
        remember();drag.moved=true
      }
      const r=drag.start
      if(drag.resize){
        const a=r.height/r.width
        const width=clamp(r.width+(Math.abs(dx)>Math.abs(dy/a)?dx:dy/a),.04,Math.min(1-r.x,(1-r.y)/a))
        setRect(style(),k,r.x,r.y,width,width*a)
      }else setRect(style(),k,r.x+dx,r.y+dy,r.width,r.height)
      drawBoxes();repaint()
    }
    box.onpointerup=box.onlostpointercapture=box.onpointercancel=()=>{
      if(drag?.moved)refresh()
      drag=null
    }
    box.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(e.key))return
      e.preventDefault();e.stopPropagation()
      const r=rect(k),step=e.shiftKey?.05:.01
      remember()
      const w=clamp(r.width+(['+','='].includes(e.key)?step:e.key==='-'?-step:0),.04,Math.min(1,r.width/r.height))
      setRect(style(),k,r.x+({ArrowLeft:-step,ArrowRight:step}[e.key]||0),r.y+({ArrowUp:-step,ArrowDown:step}[e.key]||0),w,w*r.height/r.width)
      refresh()
    }
  }
  $('findFace').onclick=safe(async()=>{
    const message=$('faceStatus')
    const s=style()
    if(!player.src){message.textContent='Attach a video to detect a face. You can position both boxes on the demo.';return}
    player.stop()
    $('findFace').disabled=true
    message.textContent='Finding a face in this frame…'
    try{
      player.detector??=await getDetector()
      const found=await player.detector.detect(player.v)
      if(!found.length){message.textContent='No face found here. Try another frame or move the box manually.';return}
      if(style()!==s||!$('edit').open)return
      const b=found[0].boundingBox
      remember()
      const w=player.v.videoWidth,h=player.v.videoHeight
      player.face={x:(b.x+b.width/2)/w,y:(b.y+b.height/2)/h}
      s.camX=+(player.face.x*100).toFixed(2);s.camY=+(player.face.y*100).toFixed(2)
      s.camSize=+clamp(Math.max(b.width,b.height*area.clientWidth/area.clientHeight)*235/w,10,92).toFixed(2)
      s.manual=false
      message.textContent='Face found. Drag the frame to lock a manual crop.'
      refresh()
    }catch{message.textContent='Detection unavailable. Drag and resize the boxes to set the framing.'}
    finally{$('findFace').disabled=false}
  })
  $('resetBoxes').onclick=()=>{
    remember()
    const s=style()
    Object.assign(s,{camX:15,camY:18,camSize:30,gameSize:100,gameY:50,panelHeight:38,manual:false,crop:50})
    delete s.gameX
    refresh()
  }
  return drawSource
}
