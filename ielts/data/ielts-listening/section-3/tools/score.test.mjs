import {cases} from './validate.mjs'
import {scoreTest} from './score.mjs'
import assert from 'node:assert/strict'
for(const [q,a] of cases){
 const r={},wrong={}
 const score=x=>scoreTest(q,a,x)
 for(const i of a.items){
  const n=i.questionNumbers[0],g=q.groups.find(g=>g.questionNumbers.includes(n)),x=g.questions.find(z=>z.number===n)
  const choices=(x.options.length?x.options:g.options).map(o=>o.id).filter(k=>!i.acceptedAnswers.includes(k))
  if(i.mode==='unordered_set'){
   const [b,d]=i.acceptedAnswers
   r[g.id]=[d,b];wrong[g.id]=choices.slice(0,2)
   for(const [p,c] of [[[b,d],2],[[d,b],2],[[b,b],1],[[b],1],[[b,choices[0]],1],[[],0]]){
    const s=score({[g.id]:p})
    assert.equal(s.correctCount,c);assert.equal(s.groupResults.find(z=>z.groupId===g.id).missing,2-c)
    assert(!s.wrongQuestions.includes(n))
   }
   assert.equal(score({[g.id]:[b,d,choices[0]]}).status,'invalid')
  }else{
   r[x.id]=i.acceptedAnswers[0];wrong[x.id]=choices[0]??'zzz'
   for(const ans of i.acceptedAnswers){
    assert.equal(score({[x.id]:'  '+ans.toUpperCase()+' '}).correctCount,1)
    assert.equal(score({[x.id]:ans.toLowerCase()}).correctCount,1)
    assert.equal(score({[x.id]:ans+'x'}).correctCount,0)
    assert.equal(score({[x.id]:ans+' extra words 1 2'}).correctCount,0)
   }
  }
 }
 assert.equal(score(r).correctCount,10);assert.equal(score(r).percentage,100)
 assert.equal(score(wrong).correctCount,0);assert.equal(score({}).correctCount,0)
 assert.equal(score({}).unansweredQuestions.length+score({}).groupResults.reduce((n,g)=>n+g.unanswered,0),10)
 assert.equal(scoreTest(q,{...a,items:a.items.slice(1)},r).status,'needs_review')
 assert.equal(scoreTest(q,null,r).correctCount,null)
}
console.log('PASS: 20/20 perfect scores, negative and partial credit tests')
