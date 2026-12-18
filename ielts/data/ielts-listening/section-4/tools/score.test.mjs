import {cases} from './validate.mjs'
import {scoreTest} from './score.mjs'
import assert from 'node:assert/strict'
let variants=0
for(const [q,a] of cases){
 const ids=q.groups[0].questions.map(x=>x.id)
 const r=Object.fromEntries(ids.map((id,i)=>[id,a.items[i].acceptedAnswers[0]]))
 const score=responses=>scoreTest(q,a,responses)
 assert.equal(score(r).correctCount,10);assert.equal(score(r).percentage,100)
 assert.equal(score({}).unansweredQuestions.length,10);assert.equal(score({}).correctCount,0)
 assert.equal(score(Object.fromEntries(ids.map(id=>[id,'zzz']))).wrongQuestions.length,10)
 for(const [i,id] of ids.entries()){
  for(const v of a.items[i].acceptedAnswers){
   variants++
   assert.equal(score({...r,[id]:'  '+v.toUpperCase()+' '}).correctCount,10)
   assert.equal(score({...r,[id]:v.toLowerCase()}).correctCount,10)
   for(const suffix of ['x','.',' extra',' 123'])assert.deepEqual(score({...r,[id]:v+suffix}).wrongQuestions,[31+i])
  }
 }
 const mix=score({...r,[ids[1]]:' ',[ids[2]]:'zzz',[ids[9]]:'123'})
 assert.equal(mix.percentage,70);assert.deepEqual(mix.wrongQuestions,[33,40]);assert.deepEqual(mix.unansweredQuestions,[32])
 for(const bad of [null,{...a,items:a.items.slice(1)},{...a,testId:'wrong'}]){
  const s=scoreTest(q,bad,r);assert.equal(s.status,'needs_review');assert.equal(s.correctCount,null)
 }
}
const q={id:'demo',questionCount:2,groups:[{id:'g',questionNumbers:[1,2],constraints:{selectCount:2}}]}
const a={testId:'demo',maxScore:2,items:[{mode:'unordered_set',questionNumbers:[1,2],acceptedAnswers:['B','D'],verificationStatus:'official'}]}
for(const [s,n] of [['DB',2],['BC',1],['BB',1],['B',1],['',0],['BCD',null]])assert.equal(scoreTest(q,a,{g:[...s]}).correctCount,n)
assert.equal(scoreTest(q,a,{g:['B','C','D']}).status,'invalid')
console.log('PASS: 20/20 full marks, '+variants+' accepted forms, negative and compatibility tests')
