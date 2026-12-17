import {cases,read} from './validate.mjs'
import {scoreTest as score} from './score.mjs'
import assert from 'node:assert/strict'
for(const [q,a] of cases){
 const ids=q.groups.flatMap(g=>g.questions.map(x=>x.id)),r=Object.fromEntries(ids.map((id,i)=>[id,a.items[i].acceptedAnswers[0]]))
 assert.equal(score(q,a,r).correctCount,10)
 assert.equal(score(q,a,{}).unansweredQuestions.length,10)
 assert.equal(score(q,a,Object.fromEntries(ids.map(id=>[id,'zzz']))).wrongQuestions.length,10)
 for(const [i,id] of ids.entries()){
  for(const v of a.items[i].acceptedAnswers)assert.equal(score(q,a,{...r,[id]:' '+v.toUpperCase().replaceAll(' ','   ')+' '}).percentage,100)
  for(const s of ['x',' extra words',' 42 53'])assert.deepEqual(score(q,a,{...r,[id]:r[id]+s}).wrongQuestions,[i+1])
 }
 assert.equal(score(q,{...a,items:a.items.slice(1)},r).correctCount,null)
}
const q={id:'x',questionCount:2,groups:[{id:'g',questionNumbers:[1,2],constraints:{selectCount:2}}]},a={testId:'x',maxScore:2,items:[{mode:'unordered_set',questionNumbers:[1,2],acceptedAnswers:['B','D'],verificationStatus:'official'}]}
for(const [s,n] of [['DB',2],['BC',1],['BB',1],['B',1],['',0],['BCD',null]])assert.equal(score(q,a,{g:[...s]}).correctCount,n)
assert.equal(score(q,a,{g:['A','B','D']}).status,'invalid')
console.log('20/20 perfect scores and all regression cases passed')
