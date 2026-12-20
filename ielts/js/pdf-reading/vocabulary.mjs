// All times in milliseconds, except the interval table (minutes).
export function nextReview(state={},rating,minutes,now=Date.now()){
 if(!['again','hard','good','easy'].includes(rating))throw Error('rating');
 const lvl=state.level??1;
 const level=rating==='again'?0:rating==='hard'?lvl:Math.min(minutes.length-1,lvl+(rating==='easy'?2:1));
 const delay=rating==='hard'&&state.level!=null?Math.max(1,minutes[level]/2):minutes[level];
 return {...state,level,lastRating:rating,reviewedAt:now,dueAt:now+delay*60000,seen:(state.seen||0)+1};
}
export function shuffle(list,rand=Math.random){
 const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[j],a[i]]=[a[i],a[j]]}return a;
}
export function rank(items,{states={},missed=[],failed=[],now=Date.now()}={}){
 const weights=r=>{const s=states[r.wordId]||{};
 return 8*Number(r.linkedQuestionIds.some(x=>missed.includes(x)))+6*Number(failed.includes(r.wordId))+4*Number(s.lastRating==='again'||s.known==='unknown')+3*Number(s.dueAt<=now)+2*Number(s.lastRating==='hard'||s.known==='unsure')+Number(r.quick)};
 return [...items].sort((a,b)=>weights(b)-weights(a));
}
export function quiz20(items,bank,context={},rand=Math.random){
 const types=shuffle(['en_vi','vi_en','paraphrase','context'],rand);
 return rank(shuffle(items,rand),context).slice(0,20).map((r,i)=>{
 const q=bank.find(x=>x.wordId===r.wordId&&x.type===types[i%4]);if(!q)throw Error(r.wordId);
 return {...q,options:shuffle(q.options,rand)}});
}
export const checkSpelling=(answer,expected)=>!!expected&&String(answer??'').trim().normalize('NFC').toLowerCase()===expected.toLowerCase();
