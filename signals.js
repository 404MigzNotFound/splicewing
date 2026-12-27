// Scan sparse, downsampled frames using a second decoder so the playhead
// never moves. Audio decoding is deliberately bounded on mobile devices.
function frameAt(probe,at,signal){
  return new Promise((resolve,reject)=>{
    const done=err=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      probe.onseeked=probe.onerror=null
      if(err)reject(err);else resolve()
    }
    const abort=()=>done(signal.reason)
    const timer=setTimeout(()=>done(Error('Frame seek timed out')),3500)
    signal.addEventListener('abort',abort,{once:true})
    probe.onseeked=()=>done()
    probe.onerror=()=>done(Error('Frame unavailable'))
    probe.currentTime=at
  })
}
export async function sample(file,url,duration,signal,progress){
  const probe=document.createElement('video')
  probe.preload='auto';probe.muted=true;probe.playsInline=true;probe.src=url
  const small=document.createElement('canvas')
  small.width=32;small.height=18
  const ctx=small.getContext('2d',{willReadFrequently:true})
  const n=Math.min(144,Math.max(6,Math.ceil(duration*1.5)))
  const samples=[]
  let previous,unavailable=0
  try{
    for(let i=0;i<n;i++){
      signal.throwIfAborted()
      const at=(i+.5)*duration/n
      try{
        await frameAt(probe,at,signal)
        ctx.drawImage(probe,0,0,32,18)
        const pixels=ctx.getImageData(0,0,32,18).data
        let diff=0
        if(previous)for(let j=0;j<pixels.length;j+=4){
          diff+=Math.abs(pixels[j]-previous[j])+Math.abs(pixels[j+1]-previous[j+1])+Math.abs(pixels[j+2]-previous[j+2])
        }
        previous=pixels
        samples.push({at,motion:Math.min(1,diff/(32*18*3*75))})
      }catch{signal.throwIfAborted();if(++unavailable>2)break}
      progress('Scanning scenes · '+Math.round((i+1)*100/n)+'%')
    }
  }finally{probe.removeAttribute('src');probe.load()}
  if(duration<=600&&file.size<=200*1024**2){
    progress('Measuring audio peaks…')
    try{
      const raw=await new OfflineAudioContext(1,1,16000).decodeAudioData(await file.arrayBuffer())
      signal.throwIfAborted()
      const data=raw.getChannelData(0)
      for(let from=0;from<data.length;from+=16000){
        let sum=0
        const end=Math.min(from+16000,data.length)
        for(let j=from;j<end;j++)sum+=data[j]**2
        samples.push({at:(from+end)/32000,energy:Math.min(1,Math.sqrt(sum/(end-from))*5)})
      }
    }catch{signal.throwIfAborted()}
  }
  return samples
}
