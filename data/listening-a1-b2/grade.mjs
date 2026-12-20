export function normalize(input, mode='text') {
  let s=String(input??'').normalize('NFKC').trim().replace(/\s+/g,' ').replace(/’/g,"'").toLowerCase()
  if(mode==='date'){
    const d=s.match(/^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(?:19)?(\d\d)$/)
    if(d)return [Number(d[1]),Number(d[2]),d[3]].join('/')
  }
  if(mode==='address')return s.replace(/\s*\/\s*/g,'/')
  if(mode==='integer' && /^\d{1,3}(?:,\d{3})+$/.test(s))return s.replaceAll(',','')
  if(mode==='phone') return s.replace(/[ ()-]/g,'')
  if(mode==='price') return s.replace(/^£\s*/,'').replace(/^(\d{1,3}(?:,\d{3})+)(\.\d+)?$/,x=>x.replace(/,/g,''))
  return s
}
export function grade(lesson, responses={}, only=null) {
  const qs=lesson.groups.flatMap(g=>g.questions).filter(q=>!only||only.includes(q.id))
  if(!qs.length) throw Error('Không có câu cần chấm')
  const wrong=[]
  for(const {id} of qs){
    const answer=normalize(responses[id],lesson.normalizer)
    if(!answer||!lesson.answers[id].some(x=>normalize(x,lesson.normalizer)===answer)) wrong.push(id)
  }
  const total=qs.length, correct=total-wrong.length
  return {correct,total,wrong,score:Math.round(100*correct/total)/10}
}
