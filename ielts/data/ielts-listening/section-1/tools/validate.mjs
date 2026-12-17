import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
export const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url)))
const idx=read('index.json'),report=read('validation/report.json'),hashes=new Set()
export const cases=[]
assert.equal(idx.tests.length,20)
assert.equal(idx.section,1)
for(const [j,t] of idx.tests.entries()){
 const b=[15,16,18,19,20][Math.floor(j/4)],k=j%4+1,id='CAM'+b+'-T0'+k+'-S01',dir='cam'+b+'/test-0'+k+'/'
 const q=read(t.questionsPath),a=read(t.answersPath),v=report.tests[j]
 for(const o of [idx,q,a])assert.equal(o.schemaVersion,'1.0.0')
 for(const o of [t,q]){
  assert.equal(o.id,id);assert.equal(o.fullTestId,id.slice(0,-4));assert.equal(o.book,b);assert.equal(o.test,k);assert.equal(o.section,1);assert.equal(o.questionCount,10);assert.deepEqual(o.questionRange,[1,10])
 }
 assert.equal(t.status,'ready');assert.equal(t.questionsPath,dir+'questions.json');assert.equal(t.answersPath,dir+'answers.json')
 assert.equal(t.audioPath,dir+q.audio);assert.match(q.audio,/^audio\.(mp3|m4a)$/);assert(t.durationSeconds>0)
 const h=createHash('sha256').update(fs.readFileSync(new URL('../'+t.audioPath,import.meta.url))).digest('hex')
 assert.equal(h,v.sha256);hashes.add(h);assert.equal(v.testId,id)
 assert.equal(a.testId,id);assert.equal(a.maxScore,10)
 const numbers=Array.from({length:10},(_,i)=>i+1)
 assert.deepEqual(q.groups.flatMap(g=>g.questionNumbers),numbers)
 assert.deepEqual(a.items.map(i=>i.questionNumbers),numbers.map(n=>[n]))
 for(const [i,g] of q.groups.entries()){
  assert.equal(g.id,id+'-G0'+(i+1));assert.deepEqual(g.options,[])
  assert.deepEqual(g.questions.map(x=>x.number),g.questionNumbers)
  assert.deepEqual([...JSON.stringify(g.blocks).matchAll(/\{\{(\d+)\}\}/g)].map(m=>+m[1]),g.questionNumbers)
  for(const block of g.blocks){
   if(block.type==='image')assert(fs.existsSync(new URL('../'+dir+block.src,import.meta.url)))
   if(block.type==='table')assert(block.rows.every(row=>row.length===block.rows[0].length))
  }
  for(const x of g.questions){
   assert.equal(x.id,id+'-Q'+String(x.number).padStart(2,'0'));assert.equal(x.inputType,'text');assert.deepEqual(x.options,[])
   const item=a.items[x.number-1]
   assert.equal(item.mode,'text');assert.equal(item.verificationStatus,b===20?'cross_checked':'official')
   assert(item.acceptedAnswers.length&&item.acceptedAnswers.every(s=>s.trim()))
   assert(new Set(item.sourceIds).size>=(b===20?2:1)&&item.sourceIds.every(s=>a.sources.some(y=>y.id===s&&y.reference)))
   if(!g.constraints.maxNumbers)assert(item.acceptedAnswers.every(s=>!/[0-9]/.test(s)&&s.split(' ').length<=g.constraints.maxWords))
  }
 }
 cases.push([q,a])
}
assert.equal(hashes.size,20)
console.log('Validated 20 tests / 200 questions / 20 audio files')
