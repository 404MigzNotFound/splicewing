const {test}=require('node:test')
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const fs=require('node:fs'),http=require('node:http'),path=require('node:path')

async function fixture(t) {
  const root=process.cwd()
  const types={html:'text/html',svg:'image/svg+xml',css:'text/css',js:'text/javascript',woff2:'font/woff2',jpg:'image/jpeg',webp:'image/webp',mp3:'audio/mpeg',pdf:'application/pdf',webm:'video/webm'}
  const server=http.createServer((req,res)=>{
    let file=new URL(req.url,'http://localhost').pathname
    if(file.endsWith('/'))file+='index.html'
    const abs=path.resolve(root,'.'+file)
    if(!abs.startsWith(root+path.sep)||!fs.existsSync(abs)||!fs.statSync(abs).isFile())return res.writeHead(404).end()
    res.setHeader('Content-Type',types[abs.split('.').pop()]||'application/octet-stream')
    fs.createReadStream(abs).pipe(res)
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome'})
  t.after(()=>browser.close())
  const base='http://127.0.0.1:'+server.address().port+'/'
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(7000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  return {base,page,errors}
}

test('playback, framing, SRT export, highlight and real recorded output',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base)
  await page.click('#play')
  await page.waitForFunction(()=>Number(document.querySelector('#seek').value)>.15)
  await page.click('#play')
  for(const [ratio,size] of [['1:1','1080 × 1080'],['16:9','1280 × 720'],['9:16','720 × 1280']]){
    await page.click('[data-ratio="'+ratio+'"]')
    assert.equal(await page.innerText('#size'),size)
  }
  await page.click('#suggest')
  assert(parseFloat(await page.innerText('#duration'))<=15)
  await page.click('#reset')
  await page.fill('#end','1.2')
  await page.press('#end','Tab')
  await page.fill('.cue:first-child textarea','Demo caption')
  const saving=page.waitForEvent('download')
  await page.click('#srt')
  assert.match(fs.readFileSync(await (await saving).path(),'utf8'),/00:00:01,200\nDemo caption/)
  await page.click('#export')
  await page.waitForSelector('#download:visible',{timeout:15000})
  const output=await page.evaluate(async()=>{
    const video=document.createElement('video')
    video.muted=true
    video.src=document.querySelector('#download').href
    await video.play()
    return [video.videoWidth,video.videoHeight]
  })
  assert.deepEqual(output,[720,1280])
  await page.click('#cancel')
  for(const width of [320,390,768,1024,1440]){
    await page.setViewportSize({width,height:800})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow at '+width)
  }
  assert.deepEqual(errors,[])
})

// Two seconds of teal frames with a silent audio track, generated with ffmpeg.
const sample=Buffer.from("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","base64")
test('local video and subtitle import, cancel, audio export and demo reset',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base)
  await page.setInputFiles('#file',{name:'sample.webm',mimeType:'video/webm',buffer:sample})
  await page.waitForSelector('#demo:visible')
  await page.setInputFiles('#subs',{name:'sample.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:00,000 --> 00:00:01,500\nFirst line')})
  await page.waitForSelector('.cue')
  assert.equal(await page.inputValue('textarea'),'First line')
  await page.click('#forward')
  await page.click('#setIn')
  await page.click('#export')
  await page.click('#cancel')
  await page.click('#export')
  await page.waitForSelector('#download:visible',{timeout:15000})
  const blob=await page.evaluate(async()=>{
    const bytes=await (await fetch(document.querySelector('#download').href)).arrayBuffer()
    return {size:bytes.byteLength,opus:new TextDecoder().decode(bytes).includes('A_OPUS')}
  })
  assert(blob.size>1000)
  assert(blob.opus)
  await page.click('#cancel')
  await page.click('#demo')
  assert.equal(await page.locator('.cue').count(),4)
  assert.deepEqual(errors,[])
})

// Isolate external model availability from the normal, offline editor suite.
if(process.env.SPEECH_FIXTURE)test('speech model generates a local, reviewable draft',async t=>{
  const {page,base,errors}=await fixture(t)
  page.on('console',message=>{
    if(message.type()==='error')t.diagnostic(message.text().slice(0,300))
  })
  page.on('requestfailed',request=>t.diagnostic('Unavailable '+new URL(request.url()).pathname))
  await page.goto(base)
  await page.setInputFiles('#file',process.env.SPEECH_FIXTURE)
  await page.waitForSelector('#demo:visible')
  await page.click('#assist summary')
  await page.click('#transcribe')
  await page.waitForFunction(()=>!document.querySelector('#transcribe').disabled,null,{timeout:180000})
  const result=await page.innerText('#aiStatus')
  assert.match(result,/video|caption|studio|test/i)
  assert(await page.isVisible('#applyAI'),result)
  assert.equal(await page.locator('.cue').count(),0)
  await page.click('#applyAI')
  assert(await page.locator('.cue').count()>0)
  assert.deepEqual(errors,[])
})
