const norm=x=>typeof x==='string'?x.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase():''
export function scoreTest(q,a,r={}){
 const groups=q.groups,nums=groups.flatMap(g=>g.questionNumbers)
 const fail=status=>({status,correctCount:null,maxScore:q.questionCount,percentage:null,wrongQuestions:[],unansweredQuestions:[],groupResults:[]})
 if(a?.testId!==q.id||a.maxScore!==q.questionCount||!Array.isArray(a.items)||a.items.flatMap(i=>i.questionNumbers).length!==nums.length||nums.some(n=>a.items.filter(i=>i.questionNumbers.includes(n)).length!==1)||a.items.some(i=>!['official','cross_checked'].includes(i.verificationStatus)||!i.acceptedAnswers?.length||i.acceptedAnswers.some(x=>!norm(x))))return fail('needs_review')
 const res={status:'scored',correctCount:0,maxScore:a.maxScore,percentage:0,wrongQuestions:[],unansweredQuestions:[],groupResults:[]}
 for(const i of a.items){
  const ns=i.questionNumbers,n=ns[0],g=groups.find(g=>g.questionNumbers.includes(n)),key=i.acceptedAnswers.map(norm)
  if(i.mode==='unordered_set'){
   const raw=r[g.id]??[]
   if(!Array.isArray(raw)||raw.length>(g.constraints.selectCount??ns.length))return fail('invalid')
   if(new Set(key).size!==ns.length)return fail('needs_review')
   const picks=[...new Set(raw.map(norm).filter(Boolean))],correct=picks.filter(v=>key.includes(v)).length
   res.correctCount+=correct
   res.groupResults.push({groupId:g.id,questionNumbers:ns,correctCount:correct,missing:ns.length-correct,unanswered:ns.length-picks.length})
   continue
  }
  if(ns.length!==1)return fail('needs_review')
  const v=norm(r[g.questions.find(x=>x.number===n).id])
  // Exact whitelist. Preserve printed numeric expressions (dates, phone numbers, times).
  if(!v)res.unansweredQuestions.push(n)
  else if(key.includes(v))res.correctCount++
  else res.wrongQuestions.push(n)
 }
 res.percentage=100*res.correctCount/a.maxScore
 return res
}
