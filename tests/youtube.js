// Public NASA Goddard recording. This check never connects to a channel or posts a video.
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {localEditor} from '../server.mjs'
const {chromium}=createRequire(import.meta.url)('playwright-core')
const source='https://www.youtube.com/watch?v=t-Sm4kTUGCc'
const archive='https://assets.science.nasa.gov/content/dam/science/cds/svs/a010000/a010400/a010453/'
const dir=mkdtempSync(join(tmpdir(),'splicewing-check-'))
const key=process.env.GROQ_API_KEY
const env={...process.env}
delete env.GROQ_API_KEY
delete process.env.GROQ_API_KEY
const server=localEditor({key})
let browser
const report=text=>console.log('CHECK '+text)
const run=(file,args)=>execFileSync(file,args,{env,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe']})
try{
  await new Promise(resolve=>server.listen(4178,'127.0.0.1',resolve))
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,env})
  const page=await browser.newPage({acceptDownloads:true})
  const errors=[],events=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('response',response=>{
    const path=new URL(response.url()).pathname
    if(path.startsWith('/studio/')||path==='/api/rank'){
      events.push([path,response.status()])
      report(path+' HTTP '+response.status())
    }
  })
  await page.goto('http://127.0.0.1:4178/studio.html')
  await page.waitForSelector('#provider option[value="GROQ"]',{state:'attached'})
  if(key){
    await page.waitForSelector('#provider option[value="GROQ"]:enabled',{state:'attached'})
    await page.selectOption('#provider','GROQ')
    report('Groq ranking requested')
  }else report('GROQ_API_KEY unavailable. Checking real speech and local ranking only.')
  await page.fill('#link',source)
  await page.check('#authorized')
  await page.selectOption('#sourceMode','video')
  await page.selectOption('#model','tiny.en')
  await page.selectOption('#amount','2')
  await page.selectOption('#target','15')
  await page.selectOption('#outFormat','vertical')
  await page.click('[data-layout="blur"]')
  await page.check('#autoRender')
  async function create(){
    await page.click('#create')
    await page.waitForFunction(()=>!document.querySelector('#busy').open&&
      (!!document.querySelector('#cards article')||!document.querySelector('#notice').hidden),null,{timeout:480000})
    const notice=await page.innerText('#notice')
    if(notice)report(notice)
    return page.locator('#cards article').count()
  }
  let count=await create()
  if(!count&&events.some(([path,code])=>path==='/studio/source'&&code!==200)){
    report('Direct YouTube import unavailable. Testing the matching original from NASA SVS 10453 with the YouTube link.')
    const path=join(dir,'original.mov')
    let fetched=false
    for(const base of [archive,'https://svs.gsfc.nasa.gov/vis/a010000/a010400/a010453/']){
      for(const ext of ['YouTube.mov','AppleTv-webmhd.webm','H264_720p.mov']){
        try{
          run('curl',['-fsSL','--max-time','90','--max-filesize','180000000','-o',path,base+'Apollo_11_Comp_EVA_1_'+ext])
          if(!existsSync(path))continue
          run('ffprobe',['-v','error',path])
          report('Read NASA comparison footage '+ext)
          fetched=true;break
        }catch{}
      }
      if(fetched)break
    }
    assert(fetched,'NASA source unavailable')
    const mp4=join(dir,'NASA.mp4')
    run('ffmpeg',['-loglevel','error','-i',path,'-t','120','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-c:a','aac',mp4])
    await page.setInputFiles('#media',mp4)
    count=await create()
  }
  assert(count>0,'No clips were generated')
  report(await page.innerText('#facts'))
  report(await page.innerText('#rankStatus'))
  assert(events.some(([p,s])=>p==='/studio/analyze'&&s===200),'Local transcription failed')
  assert.match(await page.innerText('#facts'),/\b[1-9]\d* words/)
  await page.waitForFunction(n=>document.querySelectorAll('#cards video[src]').length===n,count,{timeout:15000})
  let timed=0
  for(let i=0;i<count;i++){
    const card=page.locator('#cards article').nth(i)
    const download=page.waitForEvent('download')
    await card.getByText('Video ↓',{exact:true}).click()
    const saved=await download
    const file=await saved.path()
    const info=JSON.parse(run('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_name,width,height','-of','json',file]))
    report('Short '+(i+1)+' '+JSON.stringify(info))
    assert(info.streams.some(t=>t.width===1080&&t.height===1920&&t.codec_name==='h264'))
    assert(info.streams.some(t=>t.codec_name==='aac'))
    assert(+info.format.duration>1&&+info.format.duration<19)
    run('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-'])
    await card.locator('summary').click()
    const sub=page.waitForEvent('download')
    await card.getByText('SRT',{exact:true}).click()
    const captions=await (await sub).path()
    const {readFileSync}=await import('node:fs')
    const cues=(readFileSync(captions,'utf8').match(/-->/g)||[]).length
    timed+=cues
    report('Timed subtitles '+cues)
  }
  assert(timed>0,'No subtitles in the exported clips')
  assert.deepEqual(errors,[])
  assert(!events.some(([path])=>/upload|ticket|connect/.test(path)))
  if(key){
    assert(events.some(([p,s])=>p==='/api/rank'&&s===200),'Groq ranking failed')
    assert.match(await page.innerText('#rankStatus'),/^GROQ · [1-9]/)
  }
}finally{
  await browser?.close()
  server.close()
  rmSync(dir,{recursive:true,force:true})
}
