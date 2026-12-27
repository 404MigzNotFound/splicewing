// Optional loopback services. Only the companion talks to third-party APIs.
import {createHash,randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import {createReadStream,createWriteStream,openAsBlob} from 'node:fs'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {sourceKind} from './story.js'
const id=()=>randomBytes(32).toString('base64url')
const fail=message=>{throw Error(message)}
const MAX=4*1024**3
const safeMessage='Unable to complete the local operation.'
const limit=(n,a,b)=>Math.max(a,Math.min(b,Math.floor(Number(n)||a)))
async function json(req){
  let data='',size=0
  req.setEncoding('utf8')
  for await(const s of req){
    size+=s.length
    if(size>64000)fail('Request too large.')
    data+=s
  }
  return JSON.parse(data)
}
async function save(req,path){
  let size=0
  await pipeline(req,new Transform({transform(chunk,encoding,next){
    size+=chunk.length
    next(size>MAX?Error('Maximum file size is 4 GB.'):null,chunk)
  }}),createWriteStream(path))
}
export function rangeArgs(data,live){
  if(data.rangeSeconds==null)return []
  const start=data.rangeStart,end=start+data.rangeSeconds
  if(live||data.mode!=='video'||!Number.isInteger(start)||!Number.isInteger(data.rangeSeconds)||start<0||start>604800||data.rangeSeconds<10||data.rangeSeconds>3600)fail('Choose a recorded video and a 10–3600 second range.')
  return ['--download-sections','*'+start+'-'+end,'--force-keyframes-at-cuts']
}
export function importError(stderr=''){
  if(/not a bot|sign.in|login required|requires authentication|age.restrict/i.test(stderr))return 'The source requires sign-in or verification. Attach the original video with its link.'
  if(/429|too many requests/i.test(stderr))return 'The source is rate limiting requests. Try later or attach your original file.'
  if(/403|forbidden|video unavailable|private video|not available/i.test(stderr))return 'The source declined this request. Check access or attach your original video.'
  if(/ffmpeg|ffprobe/i.test(stderr))return 'Check that FFmpeg and ffprobe are installed and on PATH.'
  if(/javascript|js-runtime|js challenge|no such option|requested format|no video formats/i.test(stderr))return 'Update yt-dlp with its default dependencies and use Node 24. You can also attach the original video.'
  return 'Link import failed. Check yt-dlp, FFmpeg and source access or attach the matching video.'
}
const python=process.platform==='win32'?'python':'python3'
function execute(command,args,signal,cwd,tool=command){
  return new Promise((resolve,reject)=>{
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|YOUTUBE)/i.test(k)))
    const proc=spawn(command,args,{cwd,signal,env,windowsHide:true,stdio:['ignore','pipe','pipe']})
    const chunks=[]
    let bytes=0,stderr=''
    proc.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-4096)})
    proc.stdout.on('data',chunk=>{if((bytes+=chunk.length)>48000000)proc.kill();else chunks.push(chunk)})
    proc.once('error',error=>{
      // pip can install the module outside the terminal's Scripts path.
      if(error.code==='ENOENT'&&command==='yt-dlp'&&!signal.aborted){
        resolve(execute(python,['-m','yt_dlp',...args],signal,cwd,tool))
      }else reject(signal.reason||Error('Check the local installation of '+tool+'.'))
    })
    proc.once('close',code=>{
      if(code===0)return resolve(Buffer.concat(chunks).toString().trim())
      if(signal.aborted)return reject(signal.reason)
      if(tool==='yt-dlp'&&/No module named yt_dlp/i.test(stderr))return reject(Error('Install yt-dlp with python -m pip install -U "yt-dlp[default]" and restart Studio.'))
      reject(Error(tool==='yt-dlp'?importError(stderr):tool+' could not finish. Check dependencies and source availability.'))
    })
  })
}
export function uploadMetadata(data){
  const {title,description='',tags='',category='24',privacy,release,kids}=data
  if(typeof title!=='string'||!title.trim()||title.length>100||/[<>]/.test(title)||typeof description!=='string'||Buffer.byteLength(description)>5000||/[<>]/.test(description))fail('Check the upload title and description.')
  if(!['public','unlisted','private','scheduled'].includes(privacy)||typeof kids!=='boolean'||!/^\d{1,3}$/.test(category))fail('Review the audience, category and visibility.')
  const status={privacyStatus:privacy==='scheduled'?'private':privacy,selfDeclaredMadeForKids:kids}
  if(privacy==='scheduled'){
    if(!(Date.parse(release)>Date.now()+30000))fail('Choose a future release time.')
    status.publishAt=new Date(release).toISOString()
  }
  return {snippet:{title,description,categoryId:category,tags:String(tags).split(',').map(x=>x.trim()).filter(Boolean)},status}
}
const oauth='https://oauth2.googleapis.com/token'
async function exchange(send,data){
  const r=await send(oauth,{method:'POST',body:new URLSearchParams(data),signal:AbortSignal.timeout(30000)})
  if(!r.ok)fail('YouTube authorization failed. Reconnect your account.')
  const token=await r.json()
  if(!token.access_token)fail('Missing access token.')
  return {...token,expires:Date.now()+Number(token.expires_in||3600)*1000}
}
export async function upload(send,access,file,meta,signal){
  const auth={Authorization:'Bearer '+access}
  const res=await send('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=false',{
    method:'POST',signal,redirect:'error',headers:{...auth,'Content-Type':'application/json','X-Upload-Content-Type':file.type,'X-Upload-Content-Length':String(file.size)},body:JSON.stringify(meta)})
  const target=res.headers.get('location')
  if(!res.ok||!target||new URL(target).origin!=='https://www.googleapis.com')fail('YouTube declined the upload. Review account permissions, metadata and quota.')
  const result=await send(target,{method:'PUT',redirect:'error',headers:{...auth,'Content-Type':file.type},signal,body:file})
  if(!result.ok)fail('YouTube upload incomplete. Check Studio before retrying.')
  const record=await result.json()
  if(!record.id)fail('Verify the upload in YouTube Studio before retrying.')
  return {video:record.id,visibility:record.status?.privacyStatus}
}

export function isStreaming(value){
  return ['is_live','is_upcoming'].includes(value.trim())
}
export function companion(send=fetch,groq=process.env.GROQ_API_KEY){
  let client,tokens,pending,working=false
  const intents=new Map(),completed=new Map()
  const allowed=new Set(['status','connect','disconnect','ticket','upload','convert','source','analyze','detect'])
  return async function handle(req,res,path,host,reply){
    const respond=message=>{
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Referrer-Policy':'no-referrer'})
      res.end(message)
    }
    const origin='http://'+host
    const redirect_uri=origin+'/studio/callback'
    if(path==='/studio/callback'&&req.method==='GET'){
      const qs=new URL(req.url,origin).searchParams
      if(!pending||qs.get('state')!==pending.state||Date.now()>pending.until||!qs.get('code'))return respond('Authorization cancelled or expired.')
      const auth=pending;pending=null
      try{
        const result=await exchange(send,{...auth.client,code:qs.get('code'),code_verifier:auth.verifier,redirect_uri,grant_type:'authorization_code'})
        client=auth.client;tokens=result
        return respond('YouTube connected. Close this tab and return to Splicewing.')
      }catch{return respond('YouTube authorization failed. Try connecting again.')}
    }
    const action=path.slice(8)
    if(!allowed.has(action)||req.method!=='POST'||req.headers.origin!==origin||req.headers['x-splicewing']!=='studio')return reply(403,{error:'Use the local edition.'})
    const controller=new AbortController()
    const {signal}=controller
    res.on('close',()=>controller.abort())
    let dir,lock=false
    try{
      const binary=['analyze','upload','convert'].includes(action)
      const params=new URL(req.url,origin).searchParams
      const data=binary?Object.fromEntries(params):await json(req)
      if(action==='status')return reply(200,{connected:!!tokens,providers:['GROQ','OPENAI','ANTHROPIC','GEMINI'].filter(name=>name==='GROQ'?!!groq:!!process.env[name+'_API_KEY'])})
      if(action==='connect'){
        const {client_id,client_secret}=data.installed||{}
        if(!client_id?.endsWith('.apps.googleusercontent.com')||!client_secret)fail('Choose a Google Desktop OAuth client JSON file.')
        const verifier=id(),state=id()
        pending={client:{client_id,client_secret},verifier,state,until:Date.now()+600000}
        const query=new URLSearchParams({client_id,redirect_uri,response_type:'code',scope:'https://www.googleapis.com/auth/youtube.upload',access_type:'offline',prompt:'consent',state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
        return reply(200,{url:'https://accounts.google.com/o/oauth2/v2/auth?'+query})
      }
      if(action==='disconnect'){
        client=tokens=pending=null;intents.clear()
        return reply(200,{})
      }
      if(action==='ticket'){
        if(!tokens)fail('Connect YouTube first.')
        if(!data.id||data.confirmed!==true)fail('Confirm the upload first.')
        if(completed.has(data.id))return reply(200,completed.get(data.id))
        const ticket=id()
        for(const [key,t] of intents)if(t.expiry<Date.now())intents.delete(key)
        intents.set(ticket,{id:data.id,meta:uploadMetadata(data),expiry:Date.now()+120000,type:data.type==='video/mp4'?'video/mp4':'video/webm'})
        return reply(200,{ticket})
      }
      if(action==='upload'){
        const intent=intents.get(data.ticket)
        if(!tokens||!intent||intent.expiry<Date.now())fail('Upload confirmation expired.')
        intents.delete(data.ticket)
        if(completed.has(intent.id))return reply(200,completed.get(intent.id))
        if(working)fail('Another upload is running.')
        working=lock=true
        dir=await mkdtemp(join(tmpdir(),'splicewing-'))
        const path=join(dir,'post')
        await save(req,path)
        if(tokens.expires-Date.now()<60000){
          if(!tokens.refresh_token)fail('Reconnect YouTube first.')
          tokens={...tokens,...await exchange(send,{...client,grant_type:'refresh_token',refresh_token:tokens.refresh_token})}
        }
        const result=await upload(send,tokens.access_token,await openAsBlob(path,{type:intent.type}),intent.meta,signal)
        completed.set(intent.id,result)
        return reply(200,result)
      }
      dir=await mkdtemp(join(tmpdir(),'splicewing-'))
      const input=join(dir,'input')
      let output=join(dir,'converted.mp4')
      if(binary)await save(req,input)
      if(action==='source'||action==='detect'){
        if(!sourceKind(data.url)||data.authorized!==true)fail('Confirm permission and enter a YouTube, Twitch or Kick URL.')
        const common=['--ignore-config','--no-playlist','--no-cache-dir','--no-progress','--socket-timeout','20','--retries','2']
        if(sourceKind(data.url)==='YouTube')common.push('--js-runtimes','node:'+process.execPath)
        const live=data.mode==='live'||(action==='detect'||data.mode==='auto')&&isStreaming(await execute('yt-dlp',
          [...common,'--simulate','--print','%(live_status)s','--',data.url],signal,dir))
        if(action==='detect')return reply(200,{mode:live?'live':'video'})
        const args=[...common,'--max-filesize','4G',
          '--restrict-filenames','--merge-output-format','mp4','--remux-video','mp4','-f','bv[height<=1080][vcodec^=avc]+ba[ext=m4a]/b[height<=1080]/bv[height<=1080]+ba/best',
          '-o','source.%(ext)s','--print','after_move:filepath','--no-simulate']
        args.push(...rangeArgs(data,live))
        if(live)args.push('--wait-for-video','30','--downloader','ffmpeg','--downloader-args','ffmpeg_o:-t '+limit(data.seconds,10,1800))
        const result=await execute('yt-dlp',[...args,'--',data.url],signal,dir)
        const name=result.split(/\r?\n/).at(-1)
        if(!name.endsWith('source.mp4'))fail('The source could not be converted to MP4.')
        output=join(dir,'source.mp4')
      }else if(action==='analyze'){
        const script=fileURLToPath(new URL('./transcribe.py',import.meta.url))
        const result=await execute(python,[script,input,data.model||'base',data.language||'auto',data.scan||'auto',String(limit(data.start,0,86400)),String(limit(data.end,0,86400))],signal,dir)
        return reply(200,JSON.parse(result))
      }else{
        await execute('ffmpeg',['-nostdin','-loglevel','error','-protocol_whitelist','file,pipe','-i',input,'-map','0:v:0','-map','0:a:0?','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',output],signal,dir)
      }
      const size=(await stat(output)).size
      if(size>MAX)fail('Maximum import size is 4 GB.')
      res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':size})
      await pipeline(createReadStream(output),res)
    }catch(e){
      if(!res.headersSent&&!res.destroyed)reply(400,{error:e.code||e instanceof SyntaxError||e instanceof TypeError?safeMessage:e.message})
    }finally{
      if(lock)working=false
      if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{})
    }
  }
}
