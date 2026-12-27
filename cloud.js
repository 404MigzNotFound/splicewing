// A tab remembers its access token only in memory. The provider key stays on the service.
import {youtubeId} from './planner.js'
let session
export const online=()=>!!session
export const hasRanking=()=>session?.groq===true
export const defaultEndpoint=''
const preference='splicewing.hostedEndpoint'
export function endpoint(value){
  let url
  try{url=new URL(value)}catch{}
  if(!url||url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||
     !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)||url.hostname.endsWith('.local')||url.port)
    throw Error('Enter your HTTPS service address without a path.')
  return url.origin
}
async function request(client,path,method,body,signal,timeout=90000){
  if(!client)throw Error('Connect your hosted service first.')
  const stop=AbortSignal.timeout(timeout)
  let res
  try{
    res=await fetch(client.base+path,{method,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:signal?AbortSignal.any([signal,stop]):stop,
      headers:{Authorization:'Bearer '+client.token,...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined})
  }catch{
    signal?.throwIfAborted()
    throw Error(stop.aborted?'The service timed out. Retry after it wakes up.':'Cannot reach the service. Check its URL, deployment and allowed origin.')
  }
  const type=res.headers.get('content-type')||''
  if(res.ok&&type.startsWith('video/mp4'))return res.blob()
  if(!type.startsWith('application/json'))throw Error('The service is starting or the URL is incorrect. Try again in a minute.')
  const data=await res.json()
  if(!res.ok)throw Error(data.error||'The service could not finish the request.')
  return data
}
export async function connectService(url,token){
  const client={base:endpoint(url),token:token.trim()}
  if(/^gsk_/i.test(client.token))throw Error('Use your Studio access token here. Keep the Groq API key on the server.')
  if(client.token.length<24)throw Error('Enter the Studio access token from your deployment.')
  const status=await request(client,'/v1/status','GET')
  if(status.service!=='splicewing'||status.version!==1)throw Error('This address does not serve a compatible Splicewing backend.')
  session={...client,groq:status.groq===true}
  try{localStorage.setItem(preference,client.base)}catch{}
}
export function disconnectService(){session=null}
export function cloudRank(rows,signal){
  if(!hasRanking())throw Error('Configure GROQ_API_KEY on the hosted service first.')
  return request(session,'/v1/rank','POST',rows,signal)
}
function pause(ms,signal){
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted()
    const abort=()=>{clearTimeout(timer);reject(signal.reason)}
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve()},ms)
    signal?.addEventListener('abort',abort,{once:true})
  })
}
export async function cloudSource(opts,signal,note=()=>{}){
  const client=session,id=youtubeId(opts.url)
  if(!id||opts.mode==='live')throw Error('Hosted imports support YouTube videos and completed replays.')
  if(!opts.authorized)throw Error('Confirm permission to import this recording.')
  const data={authorized:true,url:'https://www.youtube.com/watch?v='+id,mode:'video',
    rangeStart:opts.rangeStart??0,rangeSeconds:opts.rangeSeconds??90}
  const task=await request(client,'/v1/import','POST',data,signal)
  if(!/^[a-f0-9-]{36}$/.test(task.id))throw Error('The import did not start.')
  const path='/v1/import/'+task.id
  const start=Date.now()
  let complete=false
  try{
    while(Date.now()-start<300000){
      const status=await request(client,path,'GET',null,signal)
      if(status.state==='failed')throw Error(status.error||'Video import failed.')
      if(status.state==='ready'){
        note('Transferring the video section…')
        const media=await request(client,path+'/media','GET',null,signal,180000)
        if(!(media instanceof Blob)||!media.size)throw Error('No playable media was returned.')
        complete=true
        return media
      }
      note('Importing from YouTube · '+Math.round((Date.now()-start)/1000)+' s elapsed')
      await pause(1800,signal)
    }
    throw Error('Import took too long. Try a shorter range.')
  }finally{
    if(!complete)request(client,path,'DELETE',null,undefined,10000).catch(()=>{})
  }
}

export function serviceForm(root,onChange){
  const $=id=>root.querySelector('#'+id)
  root.innerHTML=`<form id="serviceSettings" autocomplete="off">
    <label>Service URL<input id="serviceUrl" type="url" required placeholder="https://your-service.onrender.com" spellcheck="false"></label>
    <label>Studio access token<input id="serviceToken" type="password" required autocomplete="off" placeholder="STUDIO_ACCESS_TOKEN"></label>
    <p>Use the access token from your own deployment. Your Groq key belongs in the server settings. Only the service URL is remembered after you close this tab.</p>
    <div class="row"><button class="go" type="submit">Connect service</button><button type="button" id="disconnectService" hidden>Disconnect service</button>
    <a href="https://github.com/404MigzNotFound/splicewing#hosted-backend" target="_blank" rel="noopener">Setup guide ↗</a></div>
    <p role="status" id="serviceState"></p></form>`
  const form=$('serviceSettings'),url=$('serviceUrl'),secret=$('serviceToken'),status=$('serviceState')
  const submit=form.querySelector('button[type=submit]')
  url.value=defaultEndpoint
  try{url.value=localStorage.getItem(preference)||defaultEndpoint}catch{}
  function refresh(){
    url.disabled=online()
    submit.hidden=secret.parentElement.hidden=online()
    $('disconnectService').hidden=!online()
    status.textContent=online()?(hasRanking()?'YouTube and Groq connected.':'YouTube connected. Configure the Groq key on the server to enable ranking.'):''
    onChange()
  }
  $('disconnectService').onclick=()=>{disconnectService();refresh()}
  form.onsubmit=async event=>{
    event.preventDefault()
    if(submit.disabled||online())return
    const token=secret.value
    secret.value='';submit.disabled=url.disabled=true
    status.textContent='Connecting… A sleeping service can take a minute to start.'
    try{await connectService(url.value,token);refresh()}
    catch(e){url.disabled=false;status.textContent=e.message}
    finally{submit.disabled=false}
  }
  refresh()
}
