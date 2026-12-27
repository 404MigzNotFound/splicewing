const {test}=require('node:test')
const assert=require('node:assert/strict')
const {localEditor}=require('../server.mjs')
const {archive}=require('../archive.js')
const {youtubeId,watch,cleanParts,cleanCaptions,mustMute,overlaps,candidates,selectClips}=require('../planner.js')
const {crc32}=require('node:zlib')

test('YouTube videos, live replays, Shorts and short links are normalized',()=>{
  const id='a09dEFghi-_'
  for(const prefix of ['www.youtube.com/watch?v=','youtube.com/live/','m.youtube.com/shorts/','youtu.be/']){
    assert.equal(youtubeId('https://'+prefix+id+(prefix.endsWith('=')?'&list=xx':'?si=abc')),id)
  }
  for(const wrong of ['https://youtube.com.evil.test/live/'+id,'javascript:alert(2)','http://youtu.be/'+id,'https://a@youtube.com/watch?v='+id,'https://youtu.be/short'])assert.equal(youtubeId(wrong),null)
  assert.equal(watch(id,9.99),'https://www.youtube.com/watch?v='+id+'&t=9s')
})
test('coalescing exclusions, touching endpoints and whole-clip audio policy',()=>{
  const flags=[{start:2,end:4,mode:'cut'},{start:0,end:3,mode:'cut'},{start:6,end:7,mode:'mute'},{start:9,end:16,mode:'cut'}]
  assert.deepEqual(cleanParts(1,13,flags),[{start:4,end:9}])
  assert.deepEqual(cleanParts(1,3,flags),[])
  assert.equal(mustMute({start:4,end:6},flags),false)
  assert.equal(mustMute({start:5,end:6.1},flags),true)
  const cues=[{start:1,end:2,text:'omit'},{start:4,end:6,text:'safe'},{start:5,end:8,text:'omit'}]
  assert.deepEqual(cleanCaptions(cues,flags),[cues[1]])
  const pool=candidates({duration:13,captions:cues,flags,count:1,seconds:12})
  assert.deepEqual(pool.map(p=>p.words),['safe'])
})
test('selection can choose a full batch over one blocking middle candidate',()=>{
  const pool=[{start:1,end:5,score:9},{start:0,end:4,score:2},{start:4,end:8,score:1}]
  assert.deepEqual(selectClips(pool,2),pool.slice(1))
  const ranked=selectClips(pool,1,[{id:99},{id:1,title:'Edited',start:1,end:800}])
  assert.equal(ranked[0].title,'Edited')
  assert.equal(ranked[0].start,0)
  assert.equal(ranked[0].end,4)
})
test('automatic scoring favors motion and audio and stays bounded on long sources',()=>{
  const args={duration:7200,captions:[],count:3,seconds:15}
  const signals=[{at:5262,motion:1,energy:.9}]
  const picks=selectClips(candidates({...args,signals}),3)
  assert(picks[0].start<=5262&&picks[0].end>5262)
  for(let n=1;n<=80;n++){
    const duration=n*4.383,flags=[{mode:'cut',start:duration*.1,end:duration*.22},{mode:'cut',start:duration*.5,end:duration*.85}]
    const pool=candidates({...args,duration,flags,seconds:n%3===1?0:n*5})
    const batch=selectClips(pool,3)
    assert(batch.length>0&&batch.length<=3)
    for(const p of batch){
      assert(p.start>=0&&p.end<=duration&&p.end>p.start&&p.end-p.start<=180.00001)
      assert(!flags.some(flag=>overlaps(flag,p)))
      assert(!batch.some(q=>q!==p&&overlaps(p,q)))
    }
  }
})
test('ZIP entries have independently verifiable CRCs, offsets and names',async()=>{
  const files=['clip-01.webm','clip-01.srt','plan.json'].map(name=>({name,blob:new Blob(['✓ '+name])}))
  const buf=Buffer.from(await (await archive(files)).arrayBuffer())
  assert.equal(buf.readUInt32LE(buf.length-22),0x06054b50)
  assert.equal(buf.readUInt16LE(buf.length-12),files.length)
  let offset=buf.readUInt32LE(buf.length-6)
  for(const {name,blob} of files){
    assert.equal(buf.readUInt32LE(offset),0x02014b50)
    const local=buf.readUInt32LE(offset+42)
    assert.equal(buf.readUInt32LE(local),0x04034b50)
    assert.equal(buf.toString('utf8',local+30,local+30+name.length),name)
    const data=buf.subarray(local+30+name.length,local+30+name.length+blob.size)
    assert.equal(crc32(data),buf.readUInt32LE(offset+16))
    assert.equal(data.toString(),await blob.text())
    offset+=46+name.length
  }
  await assert.rejects(archive([{name:'../bad',blob:new Blob()}]))
})
async function companion(t,options){
  const server=localEditor(options)
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port
  const post=(body,origin=base)=>fetch(base+'/api/rank',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  return {post,base}
}
test('companion sends only excerpts and validates Groq ranking before returning it',async t=>{
  let requests=0
  const {post,base}=await companion(t,{key:'test-only',send:async(url,options)=>{
    requests++
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions')
    assert.equal(options.headers.Authorization,'Bearer test-only')
    const payload=JSON.parse(options.body)
    assert.equal(payload.response_format.type,'json_object')
    assert.deepEqual(JSON.parse(payload.messages[1].content),[{id:4,text:'How does this work?'}])
    const clips=[{id:99,title:'Unknown'},{id:4,title:'How it works',start:-10,description:'A short demo'},{id:4,title:'Duplicate'}]
    return Response.json({choices:[{message:{content:JSON.stringify({clips})}}]})
  }})
  assert.deepEqual(await (await fetch(base+'/api/status')).json(),{groq:true})
  for(const path of ['/.env','/server.mjs','/tests/browser.cjs'])assert.equal((await fetch(base+path)).status,404)
  for(const path of ['/','/editor.js?v=2','/workspace.js','/planner.js','/studio.css','/archive.js','/capture.js','/signals.js']){
    const response=await fetch(base+path)
    assert.equal(response.status,200);assert(!(await response.text()).includes('test-only'))
  }
  const body=[{id:4,text:'How does this work?',path:'sensitive.webm'}]
  assert.equal((await post(body,'https://example.org')).status,403)
  assert.equal((await post([{id:0,text:'a'.repeat(421)}])).status,400)
  assert.equal((await post([])).status,400)
  assert.deepEqual(await (await post(body)).json(),{clips:[{id:4,title:'How it works',description:'A short demo',reason:''}]})
  assert.equal(requests,1)
})
test('no key, rate limit and unusable provider output produce recoverable errors',async t=>{
  const rows=[{id:0,text:'Test'}]
  for(const [options,status] of [[{key:''},503],[{key:'fixture',send:async()=>new Response('sensitive',{status:429})},502],
    [{key:'fixture',send:async()=>Response.json({choices:[{message:{content:'bad'}}]})},502]]){
    const {post}=await companion(t,options)
    const res=await post(rows)
    assert.equal(res.status,status)
    assert.doesNotMatch(await res.text(),/sensitive|fixture/)
  }
})
