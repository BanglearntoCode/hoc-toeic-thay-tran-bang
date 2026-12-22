// Bộ chấm Passage 1 Cambridge 15–20 (chép nguyên tools/grading.mjs của gói IELTS_Reading_P1_FullTest, namespace riêng).
// Khác grading-p23.mjs: chuẩn hóa dấu nháy cong, câu splitFields=2 (hai ô, nối "and") tính một điểm, cặp choose_two không xét thứ tự.
// 8 bài Passage 1 cũ vẫn chấm bằng grading.mjs; chọn bộ chấm ở scoring-select.mjs.
// Pure functions. No storage, network or DOM access.
export const normalize = s => String(s ?? '') .normalize('NFC').replace(/[’‘]/gu,"'").trim().replace(/\s+/gu,' ').toLowerCase();
export function grade(group,q,value) {
  let input=normalize(value);
  if(q.splitFields===2) input=input.replace(/\s*(?:\band\b|[,/&])\s*/gu,' ').trim();
  if (!input) return 'blank';
  if (group.limits) {
    const terms=input.split(' ');
    const numbers=terms.filter(t=>/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(t)).length;
    if(numbers>group.limits.maxNumbers || terms.length-numbers>group.limits.maxWords) return 'over_limit';
  }
  return q.acceptedAnswers.some(a=>normalize(a)===input) ? 'correct':'incorrect';
}
export function score(lesson, answers={}) {
  const rows=lesson.questionGroups.flatMap(g=>{
    const pool=g.unorderedAnswers?.map(normalize)??[];
    return g.questions.map(q=>{
      const v=normalize(answers[q.id]);
      let status=grade(g,q,v);
      if(g.type==='choose_two' && v){
        const i=pool.indexOf(v);
        status=i<0?'incorrect':'correct';
        if(i>=0)pool.splice(i,1);
      }
      return {id:q.id,number:q.number,type:g.type,status};
    });
  });
  const correct=rows.filter(x=>x.status==='correct').length;
  const blank=rows.filter(x=>x.status==='blank').length;
  return {rows,correct,blank,wrong:rows.length-blank-correct,total:rows.length};
}
