// Separate depth planes give the demo a slow lateral camera move.
const shapes=[]
const W=1600,H=900
function plane(index,color,baseline,amplitude) {
  const layer=document.createElement('canvas')
  layer.width=2000;layer.height=H
  const g=layer.getContext('2d')
  const ridge=x=>baseline+amplitude*(.5*Math.sin(x*.009+index*4)+.32*Math.cos(x*.015)+.12*Math.cos(x*.044+index)+.07*Math.sin(x*.08)+.032*Math.cos(x*.18))
  g.fillStyle=color;g.beginPath();g.moveTo(0,H)
  for(let x=0;x<2000;x+=2)g.lineTo(x,ridge(x))
  g.lineTo(2000,H);g.fill()
  if(index>=3){
    for(let x=0;x<2000;x+=4+index){
      const h=(index-2)**2*(3+9*Math.sin(x*94.37)**2)
      const y=ridge(x)+5
      for(let k=1;k<=3;k++){
        g.beginPath()
        g.moveTo(x,y-h+(k-1)*h*.19)
        g.lineTo(x-h*.063*k,y-h+k*h*.35)
        g.lineTo(x+h*.063*k,y-h+k*h*.35)
        g.fill()
      }
    }
  }
  return layer
}
export function landscape(){
  if(!shapes.length){
    for(const [i,color] of ['#d97e61','#b75d55','#854456','#51334a','#302741','#151c30'].entries()){
      shapes.push(plane(i,color,370+70*i,130+(i%3)*20))
    }
  }
  const source=document.createElement('canvas')
  source.width=W; source.height=H
  const g=source.getContext('2d')
  const sky=g.createLinearGradient(0,0,0,660)
  ;['#473966','#bb6173','#fb9468','#ffd687','#fff1ac'].forEach((c,i)=>sky.addColorStop(i/4,c))
  return time=>{
    g.fillStyle=sky;g.fillRect(0,0,W,H)
    g.fillStyle='#fff3b9';g.shadowBlur=70;g.shadowColor='#ffba54'
    g.beginPath();g.arc(780+time*2,254+time*4,88,0,Math.PI*2);g.fill()
    g.shadowBlur=0
    for(let i=0;i<14;i++){
      g.fillStyle='rgba(255,206,167,.35)'
      g.beginPath();g.ellipse((i*463+time*3)%2050-225,72+(i*83)%220,65+(i*71)%170,2+i%5,0,0,Math.PI*2);g.fill()
    }
    shapes.forEach((layer,i)=>g.drawImage(layer,-time*(1+i*i*.67),0))
    g.strokeStyle='#322038';g.lineWidth=3.5
    for(let i=0;i<5;i++){
      const x=594+i*38+time*23,y=176+Math.sin(i*2)*27-time*3
      const flap=Math.sin(time*4+i)*8
      g.beginPath();g.moveTo(x-14,y+flap);g.quadraticCurveTo(x-5,y-6,x,y+3)
      g.quadraticCurveTo(x+5,y-6,x+14,y+flap);g.stroke()
    }
    return source
  }
}
