// Capture only after an explicit user gesture. The browser owns the picker.
export async function capture({onEnd,onTime,onError}){
  if(!navigator.mediaDevices?.getDisplayMedia||!window.MediaRecorder)throw Error('Tab recording needs a supported desktop browser. You can also open a saved stream.')
  const stream=await navigator.mediaDevices.getDisplayMedia({
    video:{frameRate:{ideal:30,max:30}},audio:true,preferCurrentTab:false,selfBrowserSurface:'exclude'
  })
  const close=()=>stream.getTracks().forEach(t=>t.stop())
  try{
    const mimeType=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(s=>MediaRecorder.isTypeSupported(s))
    const recorder=new MediaRecorder(stream,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:3200000})
    let chunks=[],bytes=0,discard=false,timer,ending=false
    const began=performance.now()
    const stop=(cancel=false)=>{
      if(ending)return
      ending=true
      discard=cancel
      clearInterval(timer)
      if(recorder.state!=='inactive')recorder.stop()
      close()
    }
    recorder.ondataavailable=e=>{
      if(!e.data.size||discard)return
      chunks.push(e.data);bytes+=e.data.size
      if(bytes>=256*1024**2)stop()
    }
    recorder.onstop=()=>{
      clearInterval(timer);close()
      const mime=recorder.mimeType||mimeType||'video/webm'
      const file=bytes&&!discard?new File(chunks,['stream-',Date.now(),mime.includes('mp4')?'.mp4':'.webm'].join(''),{type:mime.split(';')[0]}):null
      chunks=[]
      onEnd(file,discard)
    }
    recorder.onerror=()=>{stop(true);onError('Stream recording failed. Try a saved recording instead.')}
    stream.getVideoTracks()[0].onended=()=>stop()
    recorder.start(1000)
    const update=()=>{
      const seconds=(performance.now()-began)/1000
      onTime(seconds,stream.getAudioTracks().some(t=>t.readyState==='live'))
      if(seconds>=1200)stop()
    }
    timer=setInterval(update,500);update()
    return stop
  }catch(err){close();throw err}
}
