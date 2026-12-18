import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const bytes=p=>readFileSync(new URL('../'+p,import.meta.url))
const read=p=>JSON.parse(bytes(p))
const hash=p=>createHash('sha256').update(bytes(p)).digest('hex')
const idx=read('index.json'),report=read('validation/report.json'),unique=new Set()
export const cases=[]
assert.equal(idx.course,'ielts-listening');assert.equal(idx.section,4);assert.equal(idx.tests.length,20)
for(const [j,t] of idx.tests.entries()){
 const b=[15,16,18,19,20][Math.floor(j/4)],k=j%4+1,id='CAM'+b+'-T0'+k+'-S04',dir='cam'+b+'/test-0'+k+'/'
 assert.equal(t.questionsPath,dir+'questions.json');assert.equal(t.answersPath,dir+'answers.json')
 const q=read(t.questionsPath),a=read(t.answersPath),v=report.tests[j]
 for(const o of [idx,q,a])assert.equal(o.schemaVersion,'1.0.0')
 for(const o of [q,t]){
  assert.equal(o.id,id);assert.equal(o.fullTestId,id.slice(0,-4));assert.equal(o.book,b);assert.equal(o.test,k);assert.equal(o.section,4);assert.equal(o.questionCount,10);assert.deepEqual(o.questionRange,[31,40])
 }
 assert.equal(q.title,t.title);assert.equal(t.status,'ready');assert.equal(t.audioPath,dir+q.audio);assert.match(q.audio,/^audio\.(mp3|m4a)$/);assert(t.durationSeconds>0)
 assert.equal(hash(t.audioPath),v.sha256);unique.add(v.decodedPCM);assert.equal(v.testId,id)
 assert.equal(a.testId,id);assert.equal(a.maxScore,10)
 const nums=Array.from({length:10},(_,i)=>i+31)
 assert.deepEqual(q.groups.flatMap(g=>g.questionNumbers),nums)
 assert.equal(q.groups.length,1)
 const g=q.groups[0]
 assert.equal(g.id,id+'-G01');assert.equal(g.type,'note_completion')
 assert.deepEqual(g.questionNumbers,nums)
 assert.equal(g.constraints.maxWords,1);assert.equal(g.constraints.maxNumbers,0)
 assert.match(g.instruction,/ONE WORD ONLY/)
 assert.equal(g.blocks[0].text,t.title)
 assert.deepEqual(g.blocks.flatMap(x=>[...x.text.matchAll(/\{\{(\d+)\}\}/g)].map(m=>Number(m[1]))),nums)
 assert.deepEqual(g.questions.map(x=>x.number),nums)
 assert.deepEqual(a.items.map(x=>x.questionNumbers),nums.map(n=>[n]))
 assert.equal(t.transcriptPath,null)
 assert.equal(v.verificationStatus,b===20?'cross_checked':'official')
 assert.equal(new Set(a.sources.map(s=>s.reference)).size,b===20?2:1)
 for(const [i,x] of g.questions.entries()){
  const item=a.items[i]
  assert.equal(x.id,id+'-Q'+x.number);assert.equal(x.inputType,'text')
  assert.equal(g.blocks.find(k=>k.text.includes('{{'+x.number+'}}')).text,x.text)
  assert.equal(item.mode,'text');assert.equal(item.verificationStatus,v.verificationStatus)
  assert.deepEqual(item.sourceIds,a.sources.map(z=>z.id))
  assert(item.acceptedAnswers.length>0&&item.acceptedAnswers.every(s=>/^[A-Za-z]+$/.test(s)))
 }
 cases.push([q,a])
}
assert.equal(unique.size,20)
console.log('PASS: 20 tests / 200 blanks / 20 audio checksums')
