// Private media API for the Pages client. No static files, publishing or OAuth routes.
import http from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {timingSafeEqual,randomUUID} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pipeline} from 'node:stream/promises'
import {pathToFileURL} from 'node:url'
import {youtubeId} from './planner.js'
import {importError} from './companion.mjs'
import {rank,readRankingRows} from './server.mjs'

const pages='https://404migznotfound.github.io'
const maxBytes=96*1024*1024
const run=promisify(execFile)
const failure=(message,status=400)=>Object.assign(Error(message),{status})
const maxSection=180

export function section(data){
  const id=youtubeId(data?.url)
  if(!id||data.authorized!==true)throw failure('Confirm permission and enter a YouTube video or replay URL.')
  if(data.mode==='live')throw failure('Use a recorded video or completed replay on this service.')
  const start=data.rangeStart??0,seconds=data.rangeSeconds??90
  if(!Number.isInteger(start)||start<0||start>604800||!Number.isInteger(seconds)||seconds<10||seconds>maxSection)
    throw failure('Use a start time of zero or later and a duration from 10 to 180 seconds.')
  return {url:'https://www.youtube.com/watch?v='+id,start,seconds}
}

// Only a canonical YouTube video ID reaches the downloader. Keep provider keys out of children.
export async function downloadSection({url,start,seconds},dir,signal){
  const env={PATH:process.env.PATH,HOME:dir,TMPDIR:dir,LANG:'C.UTF-8',NODE_OPTIONS:'--max-old-space-size=128'}
  const settings={cwd:dir,env,signal,timeout:240000,maxBuffer:256*1024,killSignal:'SIGKILL'}
  const args=['--ignore-config','--no-playlist','--no-cache-dir','--no-progress','--no-simulate',
    '--socket-timeout','15','--retries','1','--fragment-retries','1','--js-runtimes','node:'+process.execPath,
    '--match-filter','!is_live & !is_upcoming','--download-sections','*'+start+'-'+(start+seconds),
    '--merge-output-format','mp4','--remux-video','mp4','--downloader-args','ffmpeg_o:-fs '+maxBytes,
    '-f','bv[height<=720][vcodec^=avc]+ba[ext=m4a]/b[height<=720][ext=mp4][vcodec^=avc]',
    '-o','source.%(ext)s','--',url]
  try{
    await run('yt-dlp',args,settings)
  }catch(error){
    if(signal.aborted)throw signal.reason
    throw failure(error.killed?'Import timed out. Try a shorter range.':importError(error.stderr),422)
  }
  const file=join(dir,'source.mp4')
  const info=await stat(file).catch(()=>null)
  if(!info?.size)throw failure('No recorded video in this range. Check the start time and replay availability.',422)
  if(info.size>=maxBytes)throw failure('This section is too large. Try fewer seconds.',413)
  let streams,duration
  try{
    const probe=await run('ffprobe',['-v','error','-protocol_whitelist','file','-f','mov',
      '-show_entries','stream=codec_type,codec_name:format=duration','-of','json',file],{...settings,timeout:15000})
    const data=JSON.parse(probe.stdout)
    streams=data.streams;duration=Number(data.format.duration)
  }catch{throw failure('The host returned unreadable media. Attach the original recording.',422)}
  if(!streams.some(s=>s.codec_name==='h264')||!streams.some(s=>s.codec_type==='audio')||
     !Number.isFinite(duration)||duration<1||duration>seconds+15)
    throw failure('Import did not contain a usable, bounded video with audio. Try another range.',422)
  return {file,size:info.size,duration}
}
export function hostedServer({key=process.env.GROQ_API_KEY,token=process.env.STUDIO_ACCESS_TOKEN,
  origin=process.env.STUDIO_ORIGIN||pages,download=downloadSection,send=fetch}={}){
  if(!token||token.length<24||token===key)throw Error('Set a separate STUDIO_ACCESS_TOKEN of at least 24 characters.')
  if(!origin.startsWith('https://')||new URL(origin).origin!==origin)throw Error('STUDIO_ORIGIN must be the exact HTTPS origin.')
  const expected=Buffer.from('Bearer '+token)
  let job,ranking=false,used=0,resets=0
  async function clear(item){
    clearTimeout(item.expiry)
    item.controller.abort()
    if(job===item)job=null
    if(item.dir)await rm(item.dir,{recursive:true,force:true})
  }
  function consume(){
    if(Date.now()>resets){resets=Date.now()+3600000;used=0}
    if(++used>30)throw failure('Hourly service limit reached. Try again later.',429)
  }
  async function prepare(item,spec){
    try{
      item.dir=await mkdtemp(join(tmpdir(),'sw-'))
      if(item.controller.signal.aborted)return
      const media=await download(spec,item.dir,item.controller.signal)
      item.media=media;item.state='ready'
    }catch(err){
      item.state='failed'
      item.error=err.status?err.message:'Unable to import this video. Try a shorter section or attach its original file.'
    }finally{
      if(job!==item)await clear(item)
      else item.expiry=setTimeout(()=>clear(item).catch(()=>{}),300000).unref()
    }
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Vary','Origin')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    const reply=(code,data)=>{
      if(res.destroyed||res.headersSent)return
      res.writeHead(code,{'Content-Type':'application/json'})
      res.end(JSON.stringify(data))
    }
    const path=req.url
    if(req.method==='GET'&&path==='/healthz')return reply(200,{ok:true})
    if(req.headers.origin!==origin)return reply(403,{error:'Use the configured Studio origin.'})
    res.setHeader('Access-Control-Allow-Origin',origin)
    if(req.method==='OPTIONS'){
      res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'})
      return res.end()
    }
    const auth=Buffer.from(req.headers.authorization||'')
    if(auth.length!==expected.length||!timingSafeEqual(auth,expected))return reply(401,{error:'Check your Studio access token.'})
    try{
      if(req.method==='GET'&&path==='/v1/status')return reply(200,{service:'splicewing',version:1,groq:!!key,maxSection})
      if(req.method==='POST'&&['/v1/rank','/v1/import'].includes(path)){
        if(req.headers['content-type']!=='application/json')throw failure('Expected JSON.',415)
        if(path==='/v1/rank'){
          if(!key)throw failure('Groq is not configured on this service.',503)
          const rows=await readRankingRows(req).catch(()=>{throw failure('Invalid candidate list.')})
          if(ranking)throw failure('A ranking request is already running.',429)
          consume();ranking=true
          try{return reply(200,{clips:await rank(rows,key,send)})}
          catch(e){throw failure(e.status===429?'Groq rate limit reached.':e.status===401?'Groq rejected the server key.':'Groq could not rank these excerpts.',502)}
          finally{ranking=false}
        }
        const chunks=[]
        let size=0
        for await(const chunk of req){
          if((size+=chunk.length)>4096)throw failure('Import request is too large.',413)
          chunks.push(chunk)
        }
        let data
        try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{throw failure('Invalid import request.')}
        const spec=section(data)
        if(job&&job.state!=='failed')throw failure('An import is already active. Try again in a few minutes.',409)
        if(job)clear(job).catch(()=>{})
        consume()
        job={id:randomUUID(),state:'working',controller:new AbortController()}
        prepare(job,spec).catch(()=>{})
        return reply(202,{id:job.id})
      }
      const item=job
      if(!item||path!=='/v1/import/'+item.id&&path!=='/v1/import/'+item.id+'/media')throw failure('Import expired or unavailable.',404)
      if(req.method==='DELETE'){await clear(item);return reply(200,{removed:true})}
      if(req.method!=='GET')throw failure('Unsupported method.',405)
      if(!path.endsWith('/media'))return reply(200,{state:item.state,error:item.error,duration:item.media?.duration})
      if(item.state!=='ready')throw failure('Media is not ready.',409)
      item.state='sending';clearTimeout(item.expiry)
      res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':item.media.size})
      try{await pipeline(createReadStream(item.media.file),res)}finally{await clear(item)}
    }catch(err){reply(err.status||500,{error:err.status?err.message:'The service could not finish this operation.'})}
  })
  server.once('close',()=>{if(job)clear(job).catch(()=>{})})
  return server
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  hostedServer().listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Splicewing media service ready'))
}
