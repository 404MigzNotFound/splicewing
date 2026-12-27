// Optional speech recognition runs in its own worker so a cancel terminates
// inference and releases the model without closing the editing workspace.
self.onmessage=async({data:{samples,offset,duration,language,wordLevel}})=>{
  try {
    const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js')
    env.allowLocalModels=false
    env.backends.onnx.wasm.numThreads=1
    const recognize=await pipeline('automatic-speech-recognition','onnx-community/whisper-tiny',{
      dtype:'q8',device:'wasm',
      progress_callback:p=>{
        if(p.status==='progress')postMessage({status:'Loading '+p.file+' · '+Math.floor(p.progress)+'%'})
      }
    })
    postMessage({status:'Listening to your selection…'})
    const transcript=await recognize(samples,{return_timestamps:wordLevel?'word':true,...(language&&language!=='auto'?{language}:{}),chunk_length_s:28,stride_length_s:4})
    const cues=transcript.chunks.map(({timestamp:[from,to],text})=>({
      start:offset+Math.max(0,from),end:offset+Math.min(duration,to??duration),text:text.trim()
    })).filter(c=>c.text&&c.end>c.start)
    if(!wordLevel)return postMessage({cues})
    const grouped=[]
    for(const w of cues){
      let last=grouped.at(-1)
      if(!last||last.words.length>=6||w.start-last.end>.4||/[.!?]$/.test(last.text)){
        last={words:[],start:w.start,text:''};grouped.push(last)
      }
      last.words.push(w);last.text=(last.text+' '+w.text).trim();last.end=w.end
    }
    postMessage({cues:grouped})
  } catch(error) {
    console.error("Speech model failed",error.message)
    postMessage({status:'Unable to transcribe. Check the model download and your available memory. Manual captions and SRT import are available.',failed:true})
  }
}
