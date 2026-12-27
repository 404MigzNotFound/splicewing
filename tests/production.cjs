const {test}=require('node:test')
const assert=require('node:assert/strict')
const {project,newClip,sourceKind,assemble,words,slots,subtitles,montage,durationOf,templates,optionsFor,shortlist,manilaDay}=require('../story.js')
const {uploadMetadata,upload}=require('../companion.mjs')
const {localEditor}=require('../server.mjs')
const p=()=>project({name:'Project',duration:120,flags:[{start:4,end:6,mode:'cut'},{start:8,end:9,mode:'mute'}],cues:[{start:1,end:3,text:'First words'},{start:4,end:5,text:'Hidden'},{start:6,end:8,text:'Back again'}]})
test('source classification rejects deceptive and unsupported hosts',()=>{
  for(const [url,type] of [['youtube.com/watch?v=abcdefghijk','YouTube'],['www.twitch.tv/videos/123','Twitch'],['clips.twitch.tv/Clip-123','Twitch'],['kick.com/user/videos/abc-9','Kick'],['www.twitch.tv/channel','Twitch'],['kick.com/channel?clip=abc','Kick']])assert.equal(sourceKind('https://'+url),type)
  for(const url of ['file:///etc/passwd','https://kick.com.invalid/clip','https://foo@twitch.tv/foo','http://localhost/hello','https://www.youtube.com/'])assert(!sourceKind(url))
})
test('joined timeline honors exclusions, mutes, cuts, holds and replay timing',()=>{
  const data=p(),c=newClip(data,{start:0,end:10})
  c.cuts.push({start:3,end:4})
  c.effects.push({kind:'Freeze',at:1,length:1},{kind:'Replay',at:7,length:.5})
  c.parts.push({start:10,end:12})
  const track=assemble(data,c)
  assert(track.every(t=>t.muted))
  assert(track.every(t=>t.end<=3||t.start>=6))
  assert.equal(durationOf(track),10.5)
  const srt=subtitles(data,track)
  assert.equal(srt[0].start,2)
  assert(!srt.some(w=>w.text==='Hidden'))
  assert.equal(words(data.cues)[1].start,2)
  assert.equal(words([{words:[{text:'Exact',start:1.3,end:1.92}]}])[0].start,1.3)
})
test('montage orders, budgets and countdown title cards',()=>{
  const data=p(),low=newClip(data,{start:10,end:20}),high=newClip(data,{start:30,end:33})
  low.score=5;high.score=80
  const result=montage(data,[high,low],'countdown',60,'Night')
  assert.equal(result.tracks[0].heading,'Night')
  assert(result.tracks[2].card.startsWith('#1'))
  assert.equal(result.tracks.at(-1).c.id,high.id)
  assert.throws(()=>montage(data,[low],'countdown',60))
  const recap=montage(data,[high,low],'recap',5)
  assert.equal(durationOf(recap.tracks),5)
  assert.equal(recap.tracks[0].c.id,low.id)
  assert.equal(recap.chapters.at(-1).at,2.5)
})
test('twelve distinct picks and all seventeen styles',()=>{
  const data=project({name:'Stream',duration:600})
  assert.equal(Object.keys(templates).length,17)
  const items=shortlist(data,optionsFor(data,12,30,'Context Hit'))
  assert.equal(items.length,12)
  for(const t of Object.keys(templates))assert.equal(newClip(data,items[0],t).style.template,t)
})
test('Manila schedules skip past, duplicate and reserved slots',()=>{
  assert.equal(manilaDay(Date.parse('2026-12-27T16:30:00Z')),'2026-12-28')
  assert.deepEqual(slots('2026-12-28','18:00,09:00,18:00',2,Date.parse('2026-12-28T02:00:00Z'),['2026-12-28T10:00:00Z']),['2026-12-29T01:00:00.000Z','2026-12-29T10:00:00.000Z'])
  assert.throws(()=>slots('2027-01-01','99:00',1))
})
test('YouTube metadata defaults fail closed and future releases stay private until due',async()=>{
  const post={title:'Synthetic',privacy:'scheduled',release:'2099-01-01T01:00:00Z',kids:false}
  assert.throws(()=>uploadMetadata({...post,privacy:''}))
  assert.throws(()=>uploadMetadata({...post,release:'2001-01-01'}))
  const meta=uploadMetadata(post)
  assert.equal(meta.status.privacyStatus,'private')
  assert.equal(meta.status.publishAt,'2099-01-01T01:00:00.000Z')
  const file=new Blob(['input'],{type:'video/mp4'})
  const requests=[]
  const result=await upload(async(url,options)=>{
    requests.push(options.method)
    if(options.method==='POST')return new Response(null,{headers:{location:'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=fake'}})
    assert.equal(await options.body.text(),'input')
    return Response.json({id:'test-id',status:{privacyStatus:'private'}})
  },'fixture',file,meta)
  assert.deepEqual(requests,['POST','PUT'])
  assert.equal(result.video,'test-id')
})
test('companion restricts local operations to the editor and validates OAuth state',async t=>{
  const server=localEditor({key:'',send:async()=>{throw Error('No outbound call expected')}})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port
  const post=(path,data,origin=base)=>fetch(base+'/studio/'+path,{method:'POST',headers:{'X-Splicewing':'studio',Origin:origin},body:JSON.stringify(data)})
  for(const file of ['studio.html','production.js','controls.js','cut.js','framing.js','vault.js','workflow.js','publishing.js','playback.js','story.js','drawing.js','production.css'])assert.equal((await fetch(base+'/'+file)).status,200)
  assert.equal((await post('status',{},'http://another.local')).status,403)
  assert.equal((await post('ticket',{confirmed:true})).status,400)
  assert.equal((await post('source',{url:'https://www.twitch.tv/broadcast',authorized:false})).status,400)
  const consent=await (await post('connect',{installed:{client_id:'test.apps.googleusercontent.com',client_secret:'test-secret'}})).json()
  assert(!consent.url.includes('test-secret'))
  assert.equal(new URL(consent.url).searchParams.get('scope'),'https://www.googleapis.com/auth/youtube.upload')
  await fetch(base+'/studio/callback?state=invalid&code=ignored')
  assert.equal((await (await post('status',{})).json()).connected,false)
})

test('sparse long-stream indexing preserves late highlights',()=>{
  const data=project({duration:27000,name:'Long source'})
  data.signals=Array.from({length:27000},(_,at)=>({at,energy:at===26823?1:0}))
  const options=optionsFor(data,12,30,'Context Hit')
  assert(options.pool.length<2200)
  const items=shortlist(data,options)
  assert(items.some(item=>item.start<=26823&&item.end>26823))
  assert.equal(items.length,12)
})

test('live detection distinguishes archived streams, uploads and current broadcasts',()=>{
  const {isStreaming}=require('../companion.mjs')
  for(const value of ['was_live','not_live','post_live','NA',''])assert.equal(isStreaming(value),false)
  assert(isStreaming('is_live\n'))
  assert(isStreaming('is_upcoming'))
})

test('word cuts remove text from captions, hooks, exports and automation without shifting source time',()=>{
  const {segmentCue,spokenText,hookChoices,speechBeats,hypeMarkers}=require('../story.js')
  const {rules}=require('../workflow.js')
  const data=project({duration:8,name:'Story',cues:[{start:0,end:4,text:'Wait removed now go!'}]})
  const c=newClip(data,{start:0,end:4})
  c.style.autoEffects=true
  c.cuts.push({start:1,end:2})
  const chain=assemble(data,c)
  assert.deepEqual(subtitles(data,chain),[{start:0,end:1,text:'Wait'},{start:1,end:3,text:'now go!'}])
  assert.equal(spokenText(data,c),'Wait now go!')
  assert.equal(segmentCue(data.cues[0],chain[1]).text,'now go!')
  assert(hookChoices(data,c).includes('Wait now go!'))
  assert.deepEqual(speechBeats(data,c),[0,2])
  assert.equal(hypeMarkers(data)[0].count,2)
  rules(data,c,{template:'Context Hit',title:'{title}',description:'{transcript}',format:'vertical'})
  assert.equal(c.description,'Wait now go!')
  c.cuts=[];c.style.offset=100
  assert.equal(subtitles(data,assemble(data,c))[0].start,.1)
})
test('split view uses bounded, aspect-correct, independent crop rectangles at both output sizes',()=>{
  const {panelRect}=require('../framing.js')
  const s=newClip(p(),{start:0,end:3},'Cam Split').style
  for(const src of [16/9,9/16,1])for(const dst of [9/16,16/9])for(const panelHeight of [18,38,65]){
    Object.assign(s,{panelHeight,camX:100,camY:0,gameX:0,gameY:90})
    for(const key of ['cam','game']){
      const rect=panelRect(s,key,src,dst)
      assert(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=1.000001&&rect.y+rect.height<=1.000001)
      const ratio=dst/(key==='cam'?panelHeight/100:1-panelHeight/100)
      assert(Math.abs(rect.width*src/rect.height-ratio)<.00001)
    }
  }
  const face={x:.15,y:.3}
  const tracking=panelRect(s,'cam',16/9,9/16,face)
  s.manual=true
  assert.notEqual(tracking.x,panelRect(s,'cam',16/9,9/16,face).x)
})
test('pause trimming uses measured word gaps within one transcript row',()=>{
  const data=project({duration:7,name:'Gaps',cues:[{start:0,end:6,text:'First last',words:[{start:0,end:1,text:'First'},{start:5,end:6,text:'last'}]}]})
  const c=newClip(data,{start:0,end:6})
  c.style.pause=.5
  const chain=assemble(data,c)
  assert(durationOf(chain)<2.2)
  assert.deepEqual(subtitles(data,chain).map(s=>s.text),['First','last'])
})

test('desktop OAuth, private upload, duplicate prevention and disconnect work with simulated YouTube',async t=>{
  const calls=[]
  const location='https://www.googleapis.com/upload/youtube/v3/videos?upload_id=fixture'
  const server=localEditor({key:'',send:async(url,options)=>{
    calls.push([url,options.method])
    if(url==='https://oauth2.googleapis.com/token'){
      assert.equal(options.body.get('code'),'fixture')
      assert(options.body.get('code_verifier'))
      return Response.json({access_token:'test-token'})
    }
    assert.equal(options.headers.Authorization,'Bearer test-token')
    if(options.method==='POST'){
      assert.equal(JSON.parse(options.body).status.privacyStatus,'private')
      assert.equal(options.headers['X-Upload-Content-Type'],'video/mp4')
      return new Response(null,{headers:{location}})
    }
    assert.equal(url,location)
    assert.equal(await options.body.text(),'synthetic payload')
    return Response.json({id:'test-video',status:{privacyStatus:'private'}})
  }})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port
  const post=(path,data={})=>fetch(base+'/studio/'+path,{method:'POST',headers:{Origin:base,'X-Splicewing':'studio'},body:typeof data==='string'?data:JSON.stringify(data)})
  const {url}=await (await post('connect',{installed:{client_id:'test.apps.googleusercontent.com',client_secret:'fixture'}})).json()
  const params=new URL(url).searchParams
  const callback=new URL(params.get('redirect_uri'))
  assert.equal(callback.origin,base)
  callback.search=new URLSearchParams({code:'fixture',state:params.get('state')})
  await fetch(callback)
  assert.equal((await (await post('status')).json()).connected,true)
  const clip={id:'test',title:'Preview',privacy:'private',kids:false,type:'video/mp4',confirmed:true}
  assert.equal((await post('ticket',{...clip,confirmed:false})).status,400)
  const {ticket}=await (await post('ticket',clip)).json()
  assert(ticket)
  const path='upload?ticket='+ticket
  const result=await (await post(path,'synthetic payload')).json()
  assert.deepEqual(result,{video:'test-video',visibility:'private'})
  assert.equal((await post(path,'synthetic payload')).status,400)
  assert.deepEqual(await (await post('ticket',clip)).json(),result)
  await post('disconnect')
  assert.equal((await (await post('status')).json()).connected,false)
  assert.equal((await post('ticket',clip)).status,400)
  assert.deepEqual(calls.map(c=>c[1]),['POST','POST','PUT'])
})

test('editor keeps generated metadata in sync with visible words and preserves custom text',()=>{
  const {draftFields}=require('../story.js')
  const data=project({duration:5,name:'Interview',cues:[{start:0,end:4,text:'Before keep remove last'}]})
  const c=newClip(data,{start:1,end:4,title:'Before keep remove last',words:'Before keep remove last'})
  assert.equal(c.title,'keep remove last')
  const initial=draftFields(data,c)
  c.hook='A custom hook'
  c.cuts.push({start:2,end:3})
  const next=draftFields(data,c,initial)
  assert.equal(c.hook,'A custom hook')
  assert.equal(c.uploadTitle,'keep last')
  assert.equal(c.description,'keep last\n#Shorts')
  c.description='Custom notes'
  data.cues[0].text='Before keep remove corrected'
  draftFields(data,c,next)
  assert.equal(c.title,'keep corrected')
  assert.equal(c.description,'Custom notes')
})

test('recorded-link ranges are bounded and provider failures stay actionable',()=>{
  const {rangeArgs,importError}=require('../companion.mjs')
  assert.deepEqual(rangeArgs({mode:'video'},false),[])
  const data={mode:'video',rangeStart:690,rangeSeconds:90}
  assert.deepEqual(rangeArgs(data,false),['--download-sections','*690-780','--force-keyframes-at-cuts'])
  for(const bad of [{rangeStart:-1},{rangeSeconds:3601},{rangeStart:'123'},{mode:'live'}])assert.throws(()=>rangeArgs({...data,...bad},false))
  assert.throws(()=>rangeArgs(data,true))
  assert.match(importError('Sign in to confirm you’re not a bot'),/verification/)
  assert.match(importError('HTTP Error 429'),/rate limiting/)
  assert(!importError('unexpected error: private-data').includes('private-data'))
})

test('saved automation restores layout and ranking with backwards compatible defaults',()=>{
  const {validate,rules}=require('../workflow.js')
  const script={name:'Test',mode:'video',template:'Context Hit',model:'off',format:'vertical',posting:'files',title:'{title}',segments:1,seconds:30,count:2,minimum:0,max:2,daily:4}
  assert.equal(validate(script).layout,'template')
  assert.equal(validate(script).provider,'local')
  const next=validate({...script,layout:'fit',provider:'GROQ'})
  const data=p(),clip=newClip(data,{start:0,end:3})
  assert.equal(next.provider,'GROQ')
  assert.equal(rules(data,clip,next).style.layout,'fit')
  assert.throws(()=>validate({...script,layout:'missing'}))
  assert.throws(()=>validate({...script,provider:'unknown'}))
})
