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

const source={name:'source.webm',mimeType:'video/webm',buffer:sample}
async function downloadPlan(page){
  const saving=page.waitForEvent('download')
  await page.click('#manifest')
  return JSON.parse(fs.readFileSync(await (await saving).path(),'utf8'))
}
async function readZip(page){
  await page.waitForSelector('#download:visible',{timeout:20000})
  const buffer=Buffer.from(await page.evaluate(async()=>{
    const data=await (await fetch(document.querySelector('#download').href)).arrayBuffer()
    return Array.from(new Uint8Array(data))
  }))
  const contents={}
  let pos=0
  while(buffer.readUInt32LE(pos)===0x04034b50){
    const size=buffer.readUInt32LE(pos+18)
    const start=pos+30+buffer.readUInt16LE(pos+26)
    const name=buffer.toString('utf8',pos+30,start)
    contents[name]=buffer.subarray(start,start+size)
    pos=start+size
  }
  return contents
}

test('demo produces a selectable vertical queue and refreshes after edits',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base)
  await page.click('[data-ratio="1:1"]')
  await page.click('#generate')
  assert.equal(await page.locator('.pick').count(),3)
  assert.equal(await page.innerText('#format'),'9:16')
  await page.locator('.pick input').first().uncheck()
  assert.equal((await downloadPlan(page)).clips.length,2)
  await page.locator('.pick .choice').first().click()
  await page.locator('.pick .tools button').first().click()
  await page.waitForFunction(()=>document.querySelector('#play').ariaLabel==='Pause')
  await page.click('#play')
  await page.fill('.cue:first-child textarea','A new thought')
  assert.equal(await page.locator('.pick').count(),0)
  await page.click('#groq')
  assert(await page.isVisible('#groqDialog'))
  assert(!await page.isChecked('#groq'))
  await page.click('#groqDialog [data-close]')
  assert.deepEqual(errors,[])
})

test('YouTube Short with timed text, link preview, matching source, muted ZIP and SRT',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base)
  await page.click('#youtube')
  await page.fill('#ytUrl','https://www.youtube.com/shorts/abc123DEF45')
  const text='WEBVTT\n\n00:00.000 --> 00:00.900\nShort caption\n\n00:01.000 --> 00:01.800\nSecret phrase'
  await page.setInputFiles('#ytSource',{name:'short.vtt',mimeType:'text/vtt',buffer:Buffer.from(text)})
  await page.click('#ytForm .primary')
  await page.waitForSelector('#planPreview:visible')
  assert(await page.isDisabled('#export'))
  assert(await page.isDisabled('#batch'))
  assert.match(await page.getAttribute('.pick a','href'),/watch\?v=abc123DEF45&t=0s/)
  await page.click('#rights summary')
  await page.fill('#flagFrom','1')
  await page.fill('#flagTo','1.8')
  await page.selectOption('#handling','mute')
  await page.click('#flag')
  await page.click('#generate')
  const plan=await downloadPlan(page)
  assert.equal(plan.clips.length,1)
  assert(plan.clips[0].muted)
  assert(!JSON.stringify(plan).includes('Secret phrase'))
  await page.setInputFiles('#match',source)
  await page.waitForFunction(()=>!document.querySelector('#batch').disabled)
  assert(await page.isHidden('#planPreview'))
  await page.click('#batch')
  const zip=await readZip(page)
  assert(zip['clip-01.webm'].length>500)
  assert(!zip['clip-01.webm'].includes('A_OPUS'))
  assert.match(zip['clip-01.srt'].toString(),/Short caption/)
  assert(!zip['clip-01.srt'].includes('Secret phrase'))
  assert.deepEqual(JSON.parse(zip['plan.json']),plan)
  assert.deepEqual(errors,[])
})

test('manual export splits around exclusions, local analysis cancels and can rerun',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base)
  await page.setInputFiles('#file',source)
  await page.waitForSelector('#demo:visible')
  await page.click('#rights summary')
  await page.fill('#flagFrom','.65')
  await page.fill('#flagTo','1.3')
  await page.click('#flag')
  await page.click('#export')
  const zip=await readZip(page)
  const plan=JSON.parse(zip['plan.json'])
  assert.equal(plan.clips.length,2)
  assert.equal(plan.clips[0].end,.65)
  assert.equal(plan.clips[1].start,1.3)
  assert(zip['clip-01.webm'].includes('A_OPUS'))
  assert(zip['clip-02.webm'].includes('A_OPUS'))
  await page.click('#cancel')
  await page.click('#flags button')
  await page.evaluate(()=>{
    document.querySelector('#generate').click()
    document.querySelector('#stopScan').click()
  })
  assert.match(await page.innerText('#progressText'),/cancelled/)
  await page.click('#generate')
  await page.waitForSelector('.pick',{timeout:18000})
  assert.deepEqual(errors,[])
})

test('capture a synthetic live canvas, stop tracks and auto-clip the recording',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.addInitScript(()=>{
    navigator.mediaDevices.getDisplayMedia=async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=160;canvas.height=90
      const ctx=canvas.getContext('2d')
      window.shared=canvas.captureStream(15)
      let tick=0
      const timer=setInterval(()=>{
        if(!shared.active)return clearInterval(timer)
        ctx.fillStyle=++tick%2?'salmon':'olive'
        ctx.fillRect(0,0,160,90)
      },60)
      return shared
    }
  })
  await page.goto(base)
  await page.click('#record')
  await page.click('#begin')
  await page.waitForSelector('#endCapture:visible')
  await page.waitForFunction(()=>document.querySelector('#captureState').textContent.includes('00:01.'))
  await page.click('#endCapture')
  await page.waitForSelector('#original:visible',{timeout:22000})
  await page.waitForSelector('.pick',{timeout:18000})
  assert(await page.evaluate(()=>!shared.active))
  assert.equal(await page.innerText('#sourceKind').then(x=>x.toLowerCase()),'stream')
  assert.deepEqual(errors,[])
})

test('Groq opt-in calls the local companion, renders results as text and falls back on errors',async t=>{
  const {page,errors}=await fixture(t)
  const {localEditor}=require('../server.mjs')
  let calls=0
  const server=localEditor({key:'fixture',send:async(url,options)=>{
    if(++calls>1)return new Response('',{status:429})
    const rows=JSON.parse(JSON.parse(options.body).messages[1].content)
    const clips=[{id:rows[0].id,title:'<img src=x> An idea',description:'Suggested text',reason:'Strong hook'}]
    return Response.json({choices:[{message:{content:JSON.stringify({clips})}}]})
  }})
  await new Promise(resolve=>server.listen(4178,'127.0.0.1',resolve))
  t.after(()=>server.close())
  await page.goto('http://127.0.0.1:4178/')
  await page.waitForFunction(()=>document.querySelector('#connect').textContent==='Connected')
  assert.equal(calls,0)
  await page.check('#groq')
  await page.selectOption('#count','1')
  await page.click('#generate')
  await page.waitForSelector('.pick')
  assert.equal(await page.locator('.pick img').count(),0)
  assert.equal((await downloadPlan(page)).clips[0].description,'Suggested text')
  await page.click('#generate')
  await page.waitForFunction(()=>document.querySelector('#progressText').textContent.includes('rate limit'))
  assert.equal(await page.locator('.pick').count(),1)
  assert.equal(calls,2)
  assert.deepEqual(errors,[])
})

test('Studio loads the Quick editor queue, edits captions and effects and restores projects',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base)
  await page.click('#generate')
  await page.click('#studioLaunch')
  await page.waitForSelector('#review:visible',{timeout:15000})
  assert.equal(await page.locator('#cards article').count(),3)
  await page.getByRole('button',{name:'Edit',exact:true}).first().click()
  await page.click('#fx button:first-child')
  await page.click('#undo')
  assert.equal(await page.locator('#effectList .line').count(),0)
  await page.click('#redo')
  await page.fill('#clipName','Studio test')
  await page.click('[data-tool="design"]')
  await page.selectOption('#template','Cam Split')
  await page.check('[data-style="progress"]')
  await page.click('[data-tool="details"]')
  await page.fill('[data-field="uploadTitle"]','Posting test')
  await page.click('#saveEdits')
  await page.waitForSelector('#edit:not([open])',{state:'attached'})
  await page.getByText('Studio test',{exact:true}).waitFor()
  await page.reload()
  await page.getByText('Studio test',{exact:true}).waitFor()
  await page.getByRole('button',{name:'Edit',exact:true}).first().click()
  assert.equal(await page.locator('#effectList .line').count(),1)
  await page.click('[data-tool="design"]')
  assert.equal(await page.inputValue('#template'),'Cam Split')
  await page.click('#cancelEdit')
  await page.click('nav [data-page="flows"]')
  await page.check('#scriptMode')
  const data=JSON.parse(await page.inputValue('#jsonScript'))
  assert.equal(data.posting,'files')
  await page.click('#saveFlow')
  await page.waitForSelector('#scripts strong')
  assert.deepEqual(errors,[])
})

test('Studio records input, builds a ZIP and schedules a draft without uploading',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base+'studio.html')
  await page.setInputFiles('#media',source)
  await page.setInputFiles('#timed',{name:'source.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:00,000 --> 00:00:01,500\nShort title')})
  await page.click('#create')
  await page.waitForSelector('#cards article',{timeout:20000})
  await page.click('#prepare')
  await page.waitForSelector('#zip:enabled',{timeout:18000})
  const packed=page.waitForEvent('download')
  await page.click('#zip')
  const bytes=fs.readFileSync(await (await packed).path())
  assert(bytes.includes('clip-01.srt'))
  assert(bytes.includes('clip-01.json'))
  assert(bytes.includes('clip-01.mp4')||bytes.includes('clip-01.webm'))
  await page.click('#allDrafts')
  await page.waitForSelector('#posts video')
  await page.click('#schedule')
  await page.getByText('Draft · Scheduled',{exact:true}).waitFor()
  assert.equal(await page.locator('#posts a').count(),0)
  assert.deepEqual(errors,[])
})

test('Studio demo renders a countdown with title cards, playback and mobile layout',async t=>{
  const {page,base,errors}=await fixture(t)
  await page.goto(base+'studio.html')
  for(const width of [320,390,768,1024,1440]){
    await page.setViewportSize({width,height:805})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Studio overflow at '+width)
  }
  await page.click('#try')
  await page.waitForSelector('#cards article')
  assert.equal(await page.locator('#cards article').count(),3)
  await page.locator('#cards input').last().uncheck()
  await page.fill('#countTitle','Top two')
  await page.click('#countdown')
  await page.waitForSelector('#compilations h3',{timeout:45000})
  await page.getByRole('button',{name:'Preview',exact:true}).first().click()
  await page.waitForFunction(()=>document.querySelector('#utility video')?.videoWidth===1080)
  assert.equal(await page.locator('#utility video').evaluate(v=>v.videoHeight),1920)
  assert.deepEqual(errors,[])
})
