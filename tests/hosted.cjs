const {test}=require('node:test')
const assert=require('node:assert/strict')
const {hostedServer,section}=require('../hosted.mjs')
const {join}=require('node:path')
const {writeFile,access}=require('node:fs/promises')
const {randomUUID}=require('node:crypto')
const origin='https://404migznotfound.github.io'
const sample={url:'https://youtu.be/abc123DEF45?si=tracking',authorized:true,rangeStart:690,rangeSeconds:60}
async function service(t,options={}){
  const token=randomUUID(),key='fixture-'+randomUUID()
  const server=hostedServer({token,key,...options})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port
  return (path,body,headers={},method=body?'POST':'GET')=>fetch(base+path,{method,
    headers:{origin,authorization:'Bearer '+token,'content-type':'application/json',...headers},
    body:body?JSON.stringify(body):undefined})
}
test('hosted API refuses unsafe deployment and keeps channel and device services private',async t=>{
  assert.throws(()=>hostedServer({token:''}))
  assert.throws(()=>hostedServer({token:'short'}))
  const call=await service(t)
  assert.equal((await call('/healthz',null,{authorization:''})).status,200)
  assert.equal((await call('/v1/status',null,{origin:'https://example.org'})).status,403)
  assert.equal((await call('/v1/status',null,{authorization:''})).status,401)
  const preflight=await call('/v1/import',null,{authorization:''},'OPTIONS')
  assert.equal(preflight.status,204)
  assert.equal(preflight.headers.get('access-control-allow-origin'),origin)
  assert.deepEqual(await (await call('/v1/status')).json(),{service:'splicewing',version:1,groq:true,maxSection:180})
  for(const path of ['/studio/upload','/studio/connect','/studio/source','/server.mjs','/.env','/api/rank'])assert.equal((await call(path,{})).status,404)
})
test('hosted imports validate recordings, durations and consent before download',async t=>{
  const call=await service(t,{download:()=>{throw Error('Unexpected import')}})
  for(const data of [{url:'https://127.0.0.1'},{url:'https://youtube.com.evil.test/watch?v=abc123DEF45'},{authorized:false},{mode:'live'},{rangeStart:-1},{rangeSeconds:181},{rangeSeconds:'1;test'}]){
    assert.equal((await call('/v1/import',{...sample,...data})).status,400)
  }
  assert.deepEqual(section(sample),{url:'https://www.youtube.com/watch?v=abc123DEF45',start:690,seconds:60})
})
test('one authenticated import at a time, temporary file removed after transfer',async t=>{
  let path
  const call=await service(t,{download:async(spec,dir)=>{
    path=join(dir,'video.mp4')
    await writeFile(path,'test')
    return {file:path,duration:60,size:4}
  }})
  const {id}=await (await call('/v1/import',sample)).json()
  const url='/v1/import/'+id
  assert.equal((await call('/v1/import',sample)).status,409)
  for(let i=0;i<100;i++){
    const {state}=await (await call(url)).json()
    if(state==='ready')break
    await new Promise(resolve=>setTimeout(resolve,10))
  }
  assert.equal((await call(url+'/media',null,{authorization:''})).status,401)
  const res=await call(url+'/media')
  assert.equal(res.headers.get('content-type'),'video/mp4')
  assert.equal(await res.text(),'test')
  for(let i=0;i<50&&await access(path).then(()=>true,()=>false);i++)await new Promise(r=>setTimeout(r,10))
  await assert.rejects(access(path))
  assert.equal((await call(url)).status,404)
})
test('hosted rank validates the payload, sends only transcript data and rejects unknown IDs',async t=>{
  let calls=0
  const call=await service(t,{send:async(url,options)=>{
    calls++
    assert.equal(url,'https://api.groq.com/openai/v1/chat/completions')
    const prompt=JSON.parse(options.body)
    assert.deepEqual(JSON.parse(prompt.messages.at(-1).content),[{id:2,text:'A sample'}])
    return Response.json({choices:[{message:{content:JSON.stringify({clips:[{id:2,title:'Pick'},{id:44,title:'Bad'}]})}}]})
  }})
  assert.equal((await call('/v1/rank',[])).status,400)
  assert.equal((await call('/v1/rank',[{id:2,text:'a'.repeat(421)}])).status,400)
  const res=await call('/v1/rank',[{id:2,text:'A sample',secret:'never send'}])
  assert.deepEqual((await res.json()).clips.map(c=>c.id),[2])
  assert.equal(calls,1)
})
