// Đọc và kiểm tra gói đề ôn thi vào 10 (thư mục có A/ và B/). Chỉ đọc. Dùng chung cho công cụ nhập và kiểm thử.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const TYPES = ['pronunciation', 'dialogue', 'grammar_vocab', 'combine', 'announcement', 'reading', 'cloze', 'equivalent'];
const GROUP = ['announcement', 'reading', 'cloze'], SETS = { A: { prefix: 'HP10_', offset: 0 }, B: { prefix: 'HP10B_', offset: 40 } };
const pad = (n, w) => String(n).padStart(w, '0');

/** Câu thiếu trong nguồn thuộc dạng nào: dạng có dải số chứa nó; nếu nằm giữa hai dạng thì dạng đọc có ô (n), rồi tới bài đọc hiểu. */
function missingType(sections, n) {
  const r = sections.map((s) => ({ s, a: Math.min(...s.questions.map((q) => q.number)), z: Math.max(...s.questions.map((q) => q.number)) }));
  const inside = r.find((x) => x.a < n && n < x.z); if (inside) return inside.s.type;
  const near = r.filter((x) => x.z === n - 1 || x.a === n + 1).map((x) => x.s);
  return (near.find((s) => s.passage.join(' ').includes(`(${n})`)) || near.find((s) => s.type === 'reading') || near[0])?.type || null;
}

/** → { rows, errors, stats }. rows là dữ liệu gửi lên máy chủ. */
export function readPackage(dir, only = ['A', 'B']) {
  const rows = [], errors = [], stats = {}, bad = (m) => errors.push(m);
  for (const set of only) {
    const base = join(dir, set), J = (p) => JSON.parse(readFileSync(join(base, p + '.json'), 'utf8')), opt = (p, d) => (existsSync(join(base, p + '.json')) ? J(p) : d);
    if (!existsSync(join(base, 'manifest.json'))) { bad(`Không thấy ${set}/manifest.json`); continue; }
    const man = J('manifest'), index = J('practice'), review = new Map(opt('private/review', [])), eligible = opt('private/eligible', man.exams), matches = opt('private/matches', []), vocab = opt('private/vocab', []), st = (stats[set] = { exams: 0, questions: 0, options: 0, groups: 0, keys: 0, eligible: eligible.length });
    const seen = Object.fromEntries(Object.keys(index).map((t) => [t, []])), words = {};
    for (const v of vocab) (words[v.question_id] ||= []).push({ word: v.word, ipa: v.ipa, meaning: v.meaning });
    if (man.duration_seconds !== 3600 || man.points_per_correct !== 0.25) bad(`${set}: thời gian hoặc thang điểm khác 60 phút, 0,25 điểm`);
    for (const id of man.exams) {
      const m = new RegExp(`^${SETS[set].prefix}(\\d{3})$`).exec(id); if (!m) { bad('Sai mã đề ' + id); continue; }
      const exam = J('content/' + id), key = J('private/' + id), number = +m[1], ids = [], answers = {};
      if (exam.id !== id || key.id !== id) bad(id + ': mã trong tệp không khớp');
      for (const s of exam.sections) {
        if (!TYPES.includes(s.type) || !Array.isArray(s.passage)) bad(`${id}: phần ${s.type} không hợp lệ`);
        if (GROUP.includes(s.type)) { st.groups++; if (!s.passage.length) bad(`${id}: ${s.type} thiếu văn bản`); }
        for (const q of s.questions) {
          const k = key.answers[q.id], opts = Object.keys(q.options);
          ids.push(q.id); (seen[s.type] ||= []).push(q.id); st.options += opts.length;
          if (q.id !== `${id}_Q${pad(q.number, 3)}`) bad('Sai mã câu ' + q.id);
          if ('correct' in q || 'explanation' in q) bad(q.id + ': nội dung công khai có đáp án');
          if (!k) { bad(q.id + ': không có mục đáp án'); continue; }
          if (opts.some((o) => !'ABCD'.includes(o))) bad(q.id + ': nhãn phương án lạ');
          const warn = [...new Set([...(k.review || []), ...(review.has(q.id) ? review.get(q.id).split(' / ') : [])])];
          if (!(opts.includes(k.correct) && k.explanation?.length) && !warn.length) bad(q.id + ': đáp án lỗi nhưng không có cảnh báo');
          if (k.correct) st.keys++;
          answers[q.id] = { correct: k.correct ?? null, explanation: k.explanation || [], review: warn };
        }
      }
      if (new Set(ids).size !== ids.length || Object.keys(key.answers).length !== ids.length) bad(id + ': câu và đáp án không khớp một một');
      st.exams++; st.questions += ids.length;
      const have = new Set(exam.sections.flatMap((s) => s.questions.map((q) => q.number))), missing = [];
      for (let n = 1; n <= 40; n++) if (!have.has(n)) missing.push({ number: n, type: missingType(exam.sections, n) });
      const content = { sections: exam.sections.map((s) => ({ type: s.type, instruction: s.instruction, passage: s.passage, questions: s.questions.map((q) => ({ id: q.id, number: q.number, stem: q.stem || '', options: q.options })) })) };
      const full = { answers, passage_notes: key.passage_notes || {}, vocab: Object.fromEntries(ids.filter((q) => words[q]).map((q) => [q, words[q]])), missing };
      const display = number + SETS[set].offset, label = pad(display, 2) + (set === 'B' ? ` · B${pad(number, 2)}` : '');
      rows.push({ exercise_id: id, set, number, display, title: 'Vào 10 – Đề ' + label, eligible: eligible.includes(id), content, key: full,
        matches: matches.filter((x) => x.id.startsWith(id + '_')).flatMap((x) => [x.old, x.within].filter(Boolean).map((o) => [x.id, o])), sha256: createHash('sha256').update(JSON.stringify([content, full])).digest('hex') });
    }
    if (JSON.stringify(seen) !== JSON.stringify(index)) bad(set + ': practice.json không khớp nội dung đề');
    if ([...review.keys()].some((q) => !man.exams.some((e) => q.startsWith(e + '_Q')))) bad(set + ': review.json có mã lạ');
  }
  if (existsSync(join(dir, 'topics.json')) && only.length === 2) {
    const all = (t) => rows.flatMap((r) => r.content.sections.filter((s) => s.type === t).flatMap((s) => s.questions.map((q) => q.id))).sort().join();
    const topics = JSON.parse(readFileSync(join(dir, 'topics.json'), 'utf8'));
    if (topics.map((t) => t.type).join() !== TYPES.join() || topics.some((t) => [...t.question_ids].sort().join() !== all(t.type))) bad('topics.json không khớp nội dung đề');
  }
  return { rows, errors, stats };
}
/** Gửi từng nhóm vào bảng tạm rồi ghi cả lô trong một giao dịch. rpc(tên hàm, tham số) phải ném lỗi khi thất bại. */
export async function pushPackage(rows, rpc, { dry = true, force = false } = {}) {
  const batch = crypto.randomUUID();
  for (let i = 0; i < rows.length; i += 10) await rpc('svc_hp10_stage', { p_batch: batch, p_rows: rows.slice(i, i + 10) });
  return rpc('svc_hp10_commit', { p_batch: batch, p_expect: rows.length, p_dry: dry, p_force: force });
}
