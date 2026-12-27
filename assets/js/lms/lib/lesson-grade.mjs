// Chấm bài theo buổi (ngữ pháp, 12 thì). Chuyển nguyên quy tắc từ apps-script/Code.gs: normalizeFill_, gradeLesson_, publicResult_.
export const FORMATS = {
  de30: { multiple_choice: 10, fill_blank: 10, translation: 10 },
  de50: { multiple_choice: 20, fill_blank: 20, translation: 10 },
  full: { multiple_choice: 50, fill_blank: 50, translation: 20 },
};
const MAX = { multiple_choice: 1, fill_blank: 200, translation: 1000 };
export const TYPES = ['multiple_choice', 'fill_blank', 'translation'];
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function normalizeFill(s) {
  return String(s || '').normalize('NFC').replace(/[‘’ʼ`´]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Kiểm tra đề học sinh bốc: đúng dạng đề, không trùng, mọi câu nằm trong ngân hàng của đúng buổi. */
export function checkItems(input, bank) {
  const fmt = FORMATS[input.format];
  if (!fmt) throw new Error('Dạng đề không hợp lệ.');
  if (!Array.isArray(input.items) || input.items.length > 200) throw new Error('Bài nộp không có câu hỏi.');
  const byId = new Map(bank.questions.map((q) => [q.id, q]));
  const seen = new Set(), n = { multiple_choice: 0, fill_blank: 0, translation: 0 };
  const items = input.items.map((it) => {
    const id = String(it && it.id || ''), q = byId.get(id);
    if (!q) throw new Error('Câu không thuộc ngân hàng của buổi này: ' + id.slice(0, 40));
    if (seen.has(id)) throw new Error('Đề bị trùng câu: ' + id);
    seen.add(id); n[q.type]++;
    let answer = clean(it.answer, MAX[q.type]);
    if (q.type === 'multiple_choice' && !/^[A-H]$/.test(answer)) answer = '';
    return { id, type: q.type, answer, prompt: q.prompt };
  });
  for (const t of TYPES) {
    const have = bank.questions.filter((q) => q.type === t).length;
    if (n[t] !== Math.min(fmt[t], have)) throw new Error(`Dạng đề cần ${fmt[t]} câu ${t}, bài nộp có ${n[t]} câu.`);
  }
  return items;
}

/** keys: { [id]: { accepted[], mode, correct_text, explanation } } */
export function gradeLesson(items, keys) {
  const s = {
    total: items.length, answered: 0, unanswered: 0, pending: 0,
    multiple_choice: { count: 0, correct: 0, graded: 0, pending: 0 }, fill_blank: { count: 0, correct: 0, graded: 0, pending: 0 },
    translation: { count: 0, answered: 0, pending: 0 }, provisional: { correct: 0, total: 0, percent: null },
  };
  const out = items.map((it) => {
    const k = keys[it.id] || null, ans = it.answer, has = ans !== '';
    const accepted = k ? k.accepted : [];
    const g = { id: it.id, type: it.type, answer: ans, status: '', correctOption: '', correctText: '', accepted: [], samples: [], explanation: k ? k.explanation : '', reviewNote: '', prompt: it.prompt };
    if (has) s.answered++; else s.unanswered++;
    const st = s[it.type]; st.count++;
    if (it.type === 'multiple_choice') {
      const co = accepted.length ? accepted[0].toUpperCase() : '';
      if (!co) { g.status = has ? 'pending' : 'skipped'; g.reviewNote = 'Chưa có đáp án trong hệ thống.'; } else { g.correctOption = co; g.correctText = k.correct_text; g.status = !has ? 'blank' : ans === co ? 'correct' : 'incorrect'; }
    } else if (it.type === 'fill_blank') {
      if (!(accepted.length && k.mode !== 'teacher_review')) {
        g.status = has ? 'pending' : 'skipped'; g.samples = accepted;
        if (!accepted.length) g.reviewNote = 'Chưa có đáp án đủ tin cậy để chấm tự động.';
      } else {
        g.accepted = accepted;
        const n = normalizeFill(ans);
        g.status = !has ? 'blank' : accepted.some((a) => normalizeFill(a) === n) ? 'correct' : 'incorrect';
        if (g.status === 'incorrect' && /review/.test(k.mode)) g.reviewNote = 'Nếu cách viết của em cũng đúng ngữ pháp, giáo viên có thể xem lại câu này.';
      }
    } else { g.status = has ? 'pending' : 'skipped'; g.samples = accepted; if (has) st.answered++; }
    if (['correct', 'incorrect', 'blank'].includes(g.status)) { st.graded++; s.provisional.total++; if (g.status === 'correct') { st.correct++; s.provisional.correct++; } } else if (g.status === 'pending') { st.pending++; s.pending++; }
    return g;
  });
  if (s.provisional.total) s.provisional.percent = Math.round((s.provisional.correct / s.provisional.total) * 1000) / 10;
  return { items: out, scores: s };
}
export const publicItem = (g, open) => ({ id: g.id, status: open ? g.status : g.type === 'translation' ? g.status : 'pending',
  correctOption: open ? g.correctOption : '', correctText: open ? g.correctText : '', accepted: open ? g.accepted : [], samples: open ? g.samples : [], explanation: open ? g.explanation : '', reviewNote: open ? g.reviewNote : 'Đáp án sẽ mở theo lịch của thầy.' });
