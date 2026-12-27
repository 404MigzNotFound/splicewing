const {test}=require('node:test')
const assert=require('node:assert/strict')
const {clock,crop,srt,parse,highlight}=require('../clips.js')
const cues=[{start:1,end:3,text:'One'},{start:3.5,end:6,text:'A second line.'}]

test('trim clips overlap at both ends and rebase SRT timestamps',()=>{
  const body=srt(cues,2,5)
  assert.deepEqual(parse(body,3),[{start:0,end:1,text:'One'},{start:1.5,end:3,text:'A second line.'}])
  assert.equal(srt(cues,3,3.5),'')
  assert.equal(clock(59.999),'01:00.00')
  assert.match(srt([{start:3601,end:3602,text:'Later'}],0,3700),/01:00:01,000/)
})
test('VTT cues are bounded and labels stay plain text',()=>{
  const vtt='WEBVTT\r\n\r\n00:01.500 --> 00:09.000 align:left\r\n<b>Hello</b>\r\nworld'
  assert.deepEqual(parse(vtt,5),[{start:1.5,end:5,text:'Hello world'}])
  assert.deepEqual(parse('invalid',3),[])
})
test('vertical and landscape crops stay within the source',()=>{
  assert.deepEqual(crop(1600,900,1,.5),[350,0,900,900])
  assert.deepEqual(crop(900,1600,1,1),[0,700,900,900])
  assert.deepEqual(crop(900,1600,9/16,0),[0,0,900,1600])
})
test('highlight window is bounded, stable and leaves cue ordering alone',()=>{
  const unordered=[{start:35,end:65,text:'A long sentence'},...cues]
  const best=highlight(unordered,65)
  assert.equal(best.start,1)
  assert(best.end<=16)
  assert.equal(unordered[0].start,35)
  assert.equal(highlight([],20),undefined)
})
