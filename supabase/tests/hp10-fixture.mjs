// Gói đề GIẢ cho khóa ôn thi vào 10, cùng định dạng với gói thật. Không có câu hỏi hay lời giải thật.
// Bộ A: 3 đề đạt. Bộ B: B01 đạt, B02 thiếu câu 25 và 37, B03 không có hội thoại và câu 30 chỉ có A/B/C, B04 có hai cảnh báo và một câu mất key.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TYPES } from '../../tools/lms/hp10-package.mjs';
const A = [['pronunciation', 2], ['dialogue', 2], ['grammar_vocab', 12], ['combine', 5], ['announcement', 3], ['reading', 6], ['cloze', 5], ['equivalent', 5]];
const B = [['pronunciation', 2], ['dialogue', 2], ['grammar_vocab', 12], ['announcement', 3], ['cloze', 5], ['reading', 6], ['equivalent', 5], ['combine', 5]];
/** Đáp án giả có quy luật để kiểm thử tự tính được điểm. */
export const correctOf = (n) => 'ABC'[n % 3];
export function writeFixture(dir = mkdtempSync(join(tmpdir(), 'hp10-gia-'))) {
  const index = { A: {}, B: {} }, put = (p, o) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), JSON.stringify(o)); };
  const make = (set, i, shape, { skip = [], three = [], warn = {}, nokey = [], same = {} } = {}) => {
    const id = (set === 'A' ? 'HP10_' : 'HP10B_') + String(i).padStart(3, '0'), sections = [], answers = {}; let n = 0;
    for (const [type, count] of shape) {
      const nums = Array.from({ length: count }, () => ++n).filter((x) => !skip.includes(x)), blank = ['announcement', 'cloze'].includes(type);
      const questions = nums.map((k) => {
        const q = `${id}_Q${String(k).padStart(3, '0')}`, tag = same[k] || `${id} câu ${k}`; (index[set][type] ||= []).push(q);
        answers[q] = { correct: nokey.includes(k) ? null : correctOf(k), explanation: [`Giải thích giả của ${tag}.`, `✅ Chọn ${correctOf(k)}`], ...(set === 'B' ? { review: warn[k] ? [warn[k]] : [] } : {}) };
        const word = (o) => type === 'pronunciation' ? `s<u>o</u>und${o}${k}${tag.length}${i}${set}` : `Lựa chọn ${o} của ${tag}`;
        return { id: q, number: k, stem: blank || type === 'pronunciation' ? '' : type === 'dialogue' ? `a. Lan: Xin chào ${tag}.\nb. Nam: Chào bạn.\nc. Lan: <img src=x onerror=alert(1)> & tạm biệt.` : `Câu hỏi giả ________ ${tag}.`, options: Object.fromEntries((three.includes(k) ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D']).map((o) => [o, word(o)])) };
      });
      sections.push({ type, instruction: 'Hướng dẫn giả: ' + type, passage: ['announcement', 'reading', 'cloze'].includes(type) ? [`VĂN BẢN GIẢ ${id} ${type}`, blank ? nums.map((k) => `Từ này (${k}) ________ thuộc đoạn giả.`).join(' ') : 'Đoạn văn giả có từ <u>gạch chân</u> để kiểm tra hiển thị. '.repeat(12)] : [], questions });
    }
    put(`${set}/content/${id}.json`, { id, sections }); put(`${set}/private/${id}.json`, { id, answers, passage_notes: set === 'A' ? { reading: ['Dịch bài giả.'], cloze: ['Dịch bài giả.'], announcement: ['Dịch bài giả.'] } : {} }); return id;
  };
  const a = [make('A', 1, A), make('A', 2, A, { same: { 5: 'câu trùng' } }), make('A', 3, A, { same: { 5: 'câu trùng' } })];
  const w2 = { 25: 'Thiếu câu trong nguồn', 37: 'Thiếu câu trong nguồn' }, w4 = { 1: 'Duyệt phát âm', 9: 'Thiếu đáp án hoặc đề lỗi', 26: 'Kiểm tra khác biệt câu chữ' };
  const b = [make('B', 1, B), make('B', 2, B, { skip: [25, 37] }), make('B', 3, [['pronunciation', 2], ['grammar_vocab', 14], ...B.slice(3)], { three: [30] }), make('B', 4, B, { warn: w4, nokey: [9] })];
  const man = (id, exams) => ({ id, version: 1, title: 'Gói giả ' + id, duration_seconds: 3600, points_per_correct: 0.25, exams });
  put('A/manifest.json', man('a', a)); put('B/manifest.json', man('b', b)); put('A/practice.json', index.A); put('B/practice.json', index.B);
  put('A/private/vocab.json', [{ question_id: a[0] + '_Q001', word: 'gia', ipa: 'zaː', meaning: 'nghĩa giả' }]);
  put('B/private/eligible.json', [b[0], b[2]]); put('B/private/matches.json', [{ id: b[0] + '_Q005', old: a[0] + '_Q005', within: null }]);
  put('B/private/review.json', [...Object.entries(w2).map(([k, v]) => [`${b[1]}_Q0${k}`, v]), ...Object.entries(w4).map(([k, v]) => [`${b[3]}_Q${k.padStart(3, '0')}`, v])]);
  put('topics.json', TYPES.map((type) => ({ type, title: type, question_ids: [...(index.A[type] || []), ...(index.B[type] || [])] })));
  return dir;
}
