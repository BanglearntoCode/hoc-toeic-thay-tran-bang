const norm=x=>String(x??'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()
export function grade(lesson,answers={}){
 let correct=0,total=0,results=[]
 for(const g of lesson.questionGroups){
  let pool=g.unorderedAnswers.map(norm)
  for(const q of g.questions){
   let value=norm(answers[q.id]),ok=false
   if(g.unorderedAnswers.length){
    let i=pool.indexOf(value)
    if(i>=0){ok=true;pool.splice(i,1)}
   }else ok=!!value&&q.acceptedAnswers.some(a=>norm(a)===value)
   results.push({id:q.id,number:q.number,correct:ok,blank:!value,expected:g.unorderedAnswers.length?g.unorderedAnswers:q.acceptedAnswers})
   correct+=Number(ok);total++
  }
 }
 return {correct,total,results,missed:results.filter(r=>!r.correct).map(r=>r.id)}
}
