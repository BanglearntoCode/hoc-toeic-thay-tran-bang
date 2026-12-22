// Bỏ đáp án, giải thích, transcript khỏi tài liệu đề trước khi học sinh nộp bài. Hàm thuần, chạy được trong Node và Deno.
// Giữ nguyên cấu trúc mà giao diện cũ kiểm tra (vẫn có correctAnswer, acceptedAnswers…) nhưng giá trị là chỗ trống.
const clone = (x) => JSON.parse(JSON.stringify(x));
const LOCK = { lmsLocked: true };

function toeicListening(d) {
  const o = clone(d);
  for (const q of o.questions) {
    q.correctAnswer = 'A';                                    // giá trị giả, giống nhau ở mọi câu
    for (const k of ['transcript', 'translation', 'explanation', 'vocabulary', 'skill', 'note', 'needsReview']) delete q[k];
  }
  for (const c of [...(o.conversations || []), ...(o.talks || [])]) { delete c.translation; c.transcript = []; }
  return Object.assign(o, LOCK);
}
function reading(d) {
  const o = clone(d);
  for (const g of o.questionGroups) {
    if (Array.isArray(g.unorderedAnswers)) g.unorderedAnswers = g.unorderedAnswers.map(() => '•');
    for (const q of g.questions) {
      q.acceptedAnswers = ['•'];
      for (const k of ['evidence', 'explanationVi', 'keywords', 'paraphrases', 'explanation', 'answer', 'analysis']) delete q[k];
    }
  }
  if ((o.vocabulary || []).some((v) => 'question' in v)) o.vocabulary = [];   // từ gắn theo câu hỏi làm lộ gợi ý
  delete o.answerSource;
  return Object.assign(o, LOCK);
}
function nghe(d) {
  const o = clone(d);
  o.answers = {}; o.transcriptPages = []; o.keyPages = [];
  for (const s of o.segments || []) s.text = '';
  return Object.assign(o, LOCK);
}

/** role: 'toeic-l' | 'reading' | 'nghe' | 'questions' (không chứa đáp án sẵn) | 'key' | 'study'. Trả null nếu phải khóa hẳn. */
export function redact(role, doc) {
  switch (role) {
    case 'toeic-l': return toeicListening(doc);
    case 'reading': return reading(doc);
    case 'nghe': return nghe(doc);
    case 'questions': assertClean(doc); return doc;
    case 'study': return doc;
    case 'key': return null;
    default: throw new Error('Vai trò tài liệu lạ: ' + role);
  }
}
const FORBIDDEN = /^(correctAnswer|acceptedAnswers|unorderedAnswers|answers?|explanation(Vi)?|transcript|evidence|correct_answer|dap_an|giai_thich)$/;
function assertClean(x, at = '') {
  if (Array.isArray(x)) x.forEach((v, i) => assertClean(v, at + '[' + i + ']'));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (FORBIDDEN.test(k)) throw new Error('Đề còn trường đáp án: ' + at + '.' + k); assertClean(v, at + '.' + k); }
}
