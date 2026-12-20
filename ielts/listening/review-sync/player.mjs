export function active(segments,ms){
 let i=0,j=segments.length
 while(i<j){const mid=(i+j)>>1;if(segments[mid].startMs<=ms)i=mid+1;else j=mid}
 const s=segments[i-1]
 return s && ms<s.endMs?s:null
}
// Use a dedicated HTMLAudioElement mounted only after submission.
export function reviewPlayer(audio,data,onChange,onError=console.error){
 let last,raf=0,clip=null,loop=false,disposed=false,seq=0
 function tick(){
  if(disposed)return
  const t=Math.round(audio.currentTime*1000)
  if(clip&&t>=clip.endMs){
   if(loop&&!audio.paused){audio.currentTime=clip.startMs/1000;return}
   clip=null;audio.pause()
  }
  const s=active(data.segments,t)
  if(last!==s){last=s;onChange(s)}
 }
 function frame(){raf=0;tick();if(!disposed&&!audio.paused)raf=requestAnimationFrame(frame)}
 function start(){if(!raf&&!disposed)raf=requestAnimationFrame(frame)}
 const events={play:start,playing:start,timeupdate:tick,seeked:tick,pause:tick,ended:tick}
 for(const [e,fn] of Object.entries(events))audio.addEventListener(e,fn)
 async function play(ms,end=null){
  if(disposed)return
  if(!Number.isFinite(audio.duration)||Math.abs(audio.duration*1000-data.audio.durationMs)>500)throw Error('Audio chưa sẵn sàng hoặc sai thời lượng')
  const n=++seq
  clip=end===null?null:{startMs:ms,endMs:end}
  audio.currentTime=ms/1000
  tick()
  try{await audio.play()}catch(e){if(n===seq&&!disposed){clip=null;onError(e)}}
 }
 return {
  question(number){const q=data.cues.find(c=>c.number===Number(number));if(!q)throw Error('Không tìm thấy câu');return play(q.startMs,q.endMs)},
  segment(id){const s=data.segments.find(s=>s.id===id);if(!s)throw Error('Không tìm thấy đoạn');return play(s.startMs)},
  continuous(){clip=null},setLoop(v){loop=!!v},
  destroy(){disposed=true;seq++;cancelAnimationFrame(raf);for(const [e,fn] of Object.entries(events))audio.removeEventListener(e,fn);audio.pause()}
 }
}
