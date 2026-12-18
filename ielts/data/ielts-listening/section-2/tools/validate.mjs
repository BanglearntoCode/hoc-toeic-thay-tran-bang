import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const bytes=p=>readFileSync(new URL('../'+p,import.meta.url))
const read=p=>JSON.parse(bytes(p))
const hash=p=>createHash('sha256').update(bytes(p)).digest('hex')
const idx=read('index.json'),report=read('validation/report.json'),unique=new Set()
const optionIds=os=>os.map(o=>o.id)
function options(os){
 os.forEach((o,j)=>{assert.equal(o.id,String.fromCharCode(65+j));assert(o.text.trim())})
}
export const cases=[]
let maps=0,pairs=0
assert.equal(idx.course,'ielts-listening');assert.equal(idx.section,2);assert.equal(idx.tests.length,20)
for(const [j,t] of idx.tests.entries()){
 const b=[15,16,18,19,20][Math.floor(j/4)],k=j%4+1,id='CAM'+b+'-T0'+k+'-S02',dir='cam'+b+'/test-0'+k+'/'
 assert.equal(t.questionsPath,dir+'questions.json');assert.equal(t.answersPath,dir+'answers.json')
 const q=read(t.questionsPath),a=read(t.answersPath),v=report.tests[j]
 for(const o of [idx,q,a])assert.equal(o.schemaVersion,'1.0.0')
 for(const o of [q,t]){
  assert.equal(o.id,id);assert.equal(o.fullTestId,id.slice(0,-4));assert.equal(o.book,b);assert.equal(o.test,k);assert.equal(o.section,2);assert.equal(o.questionCount,10);assert.deepEqual(o.questionRange,[11,20])
 }
 assert.equal(q.title,t.title);assert.equal(t.status,'ready');assert.equal(t.audioPath,dir+q.audio);assert.match(q.audio,/^audio\.(mp3|m4a)$/);assert(t.durationSeconds>0)
 assert.equal(hash(t.audioPath),v.sha256);unique.add(v.decodedPCM);assert.equal(v.testId,id)
 assert.equal(a.testId,id);assert.equal(a.maxScore,10)
 const nums=Array.from({length:10},(_,i)=>i+11)
 assert.deepEqual(q.groups.flatMap(g=>g.questionNumbers),nums)
 assert.deepEqual(a.items.flatMap(i=>i.questionNumbers),nums)
 for(const [gi,g] of q.groups.entries()){
  assert.equal(g.id,id+'-G0'+(gi+1));assert(g.instruction.trim());options(g.options)
  assert.deepEqual(g.questions.map(x=>x.number),g.questionNumbers)
  const pair=g.type==='multiple_choice',table=g.type==='table_completion'
  const markers=[...JSON.stringify(g.blocks).matchAll(/\{\{(\d+)\}\}/g)].map(m=>+m[1])
  assert.deepEqual(markers,table?g.questionNumbers:[])
  if(pair){pairs++;assert.equal(g.constraints.selectCount,2);assert.equal(g.questions.length,2);assert.equal(g.options.length,5)}
  if(g.type==='map_labelling'){
   const img=g.blocks.find(x=>x.type==='image');assert.equal(img.src,'images/map-01.webp');assert.equal(hash(dir+img.src),v.maps[0].sha256)
   assert.equal(bytes(dir+img.src).toString('ascii',8,12),'WEBP');maps++
  }
  for(const x of g.questions){
   assert.equal(x.id,id+'-Q'+x.number);assert(x.text.trim());options(x.options)
   assert.equal(x.inputType,({single_choice:'radio',matching:'select',map_labelling:'select',multiple_choice:'checkbox_group',table_completion:'text'})[g.type])
   if(x.inputType==='radio')assert.equal(x.options.length,3)
   const item=a.items.find(z=>z.questionNumbers.includes(x.number))
   assert.equal(item.verificationStatus,b===20?'cross_checked':'official')
   assert(new Set(item.sourceIds).size>=(b===20?2:1)&&item.sourceIds.every(s=>a.sources.some(y=>y.id===s&&y.reference)))
   assert.equal(item.mode,pair?'unordered_set':table?'text':'choice')
   assert.deepEqual(item.questionNumbers,pair?g.questionNumbers:[x.number])
   assert.equal(new Set(item.acceptedAnswers).size,pair?2:1)
   for(const ans of item.acceptedAnswers)assert(table?/^[A-Za-z]+$|^\d+$/.test(ans):optionIds(x.options.length?x.options:g.options).includes(ans))
  }
 }
 cases.push([q,a])
}
assert.equal(unique.size,20);assert.equal(maps,7);assert.equal(pairs,22)
console.log('OK: 20 tests, 200 slots, 20 audio, 7 maps, 22 pairs')
