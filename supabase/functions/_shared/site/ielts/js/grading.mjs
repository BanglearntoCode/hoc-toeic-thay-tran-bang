// Pure functions. No storage, network or DOM access.
export const normalize = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
export function grade(group,q,value) {
  const input=normalize(value);
  if (!input) return 'blank';
  if (group.limits) {
    const terms=input.split(' ');
    const numbers=terms.filter(t=>/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(t)).length;
    if(numbers>group.limits.maxNumbers || terms.length-numbers>group.limits.maxWords) return 'over_limit';
  }
  return q.acceptedAnswers.some(a=>normalize(a)===input) ? 'correct':'incorrect';
}
export function score(lesson, answers={}) {
  const rows=lesson.questionGroups.flatMap(g=>g.questions.map(q=>({id:q.id,number:q.number,type:g.type,status:grade(g,q,answers[q.id])})));
  const correct=rows.filter(x=>x.status==='correct').length;
  const blank=rows.filter(x=>x.status==='blank').length;
  return {rows,correct,blank,wrong:rows.length-blank-correct,total:rows.length};
}
