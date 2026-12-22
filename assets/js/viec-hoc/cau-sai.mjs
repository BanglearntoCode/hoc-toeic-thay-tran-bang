/*
 * GOM CÂU SAI từ các lượt đã nộp và đã chấm (dữ liệu của nguon.mjs) thành các mục của Sổ tay.
 * Không chấm lại. Mỗi mục là một câu, hoặc một nhóm chọn nhiều đáp án (cặp "chọn hai" không bị tách).
 * Số lần sai đếm theo MÃ LƯỢT (attemptId) nên mở lại một kết quả không làm tăng số lần.
 *
 * Phần ghi thêm của Sổ tay (chỉ tham chiếu, không chép đề, đáp án hay audio):
 *   tb-so-tay-v1-<nhóm khóa>-<mã hồ sơ>   { v:1, items: { "<khóa>|<bài>|<phiên bản>|<câu>": { w:[mã lượt sai], b:[mã lượt bỏ trống], at,
 *                                            c, t, q (nhãn hiển thị), ok: ISO "Đã nhớ" do học sinh chọn, r: { at, s } lần ôn gần nhất } } }
 * Nhóm khóa có mã hồ sơ ngẫu nhiên → localStorage. TOEIC chỉ có tên và lớp (hai bạn có thể trùng) → sessionStorage, mất khi đóng thẻ.
 */
import { getJson, pad2 } from './nguon.mjs';
const TYPE = { multiple_choice: 'Trắc nghiệm', fill_blank: 'Tự điền đáp án' };
const P5_ROOT = { 5: 'READING/PART_5', 6: 'READING/PART_6', 7: 'READING/PART_7' };
const blankOr = (s) => (s === 'blank' ? 'blank' : s === 'correct' ? 'correct' : 'wrong');
const numOf = (id) => Number((/(\d+)\D*$/.exec(id) || [])[1]) || 0;

/** Kết quả từng câu của một lượt: [{ id, ids, label, order, type, status }]. null = lượt không còn chi tiết. */
function outcomes(a, pairs) {
  const r = a.raw;
  if (a.course === 'grammar' || a.course === 'tenses' || r.items) {
    if (!Array.isArray(r.items)) return null;
    const n = {};
    return r.items.map((it) => {
      n[it.type] = (n[it.type] || 0) + 1;
      const key = it.type === 'multiple_choice' ? it.correctOption : it.type === 'fill_blank' && it.accepted && it.accepted.length;
      if (!key || !['correct', 'wrong', 'blank'].includes(it.status)) return null;      // chờ giáo viên hoặc không có khóa: bỏ qua
      return { id: it.id, ids: [it.id], label: `${it.type === 'multiple_choice' ? 'Phần A' : 'Phần B'}, câu ${n[it.type]}`, order: (it.type === 'multiple_choice' ? 0 : 1000) + n[it.type], type: TYPE[it.type], status: it.status };
    }).filter(Boolean);
  }
  if (a.course.startsWith('toeic-')) {
    const st = r.results || r.status;
    if (!st || typeof st !== 'object') return null;
    return Object.entries(st).filter(([, s]) => ['correct', 'wrong', 'blank'].includes(s)).map(([id, s]) => ({ id, ids: [id], label: 'Câu ' + numOf(id), order: numOf(id), type: '', status: s }));
  }
  if (a.course === 'ielts-reading' || a.course === 'ielts-reading-full') {
    const rows = (a.course === 'ielts-reading' ? r.result && r.result.rows : r.rows) || null;
    if (!rows || !rows.length) return null;
    const out = [], done = new Set();
    for (const x of rows) {
      if (done.has(x.id)) continue;
      // Lượt luyện lại có thể chỉ có một câu của cặp: vẫn ghi vào đúng cặp đó.
      const whole = pairs.get(x.id) || [x], group = whole.map((m) => rows.find((y) => y.id === m.id)).filter(Boolean);
      group.forEach((y) => done.add(y.id));
      const s = group.map((y) => blankOr(y.status)), ok = s.filter((v) => v === 'correct').length;
      const lesson = a.course === 'ielts-reading' ? null : (r.passages || []).find((p) => p.passage === x.passage);
      out.push({ id: whole.map((y) => y.id).join('+'), ids: whole.map((y) => y.id), label: 'Câu ' + whole.map((y) => y.number).join(' và '), order: x.number, type: 'loai:' + (x.type || ''),
        status: ok === s.length ? 'correct' : s.every((v) => v === 'blank') ? 'blank' : 'wrong', part: whole.length > 1 && group.length > 1 ? `đúng ${ok}/${group.length}` : '', lesson });
    }
    return out;
  }
  if (a.course === 'ielts-listening' || a.course === 'ielts-listening-full') {
    const list = a.course === 'ielts-listening' ? [{ section: r.section, result: r, testId: r.testId }]
      : (r.sectionResults || []).map((s) => ({ ...s, testId: ((r.parts || []).find((p) => p.part === s.section) || {}).sourceId }));
    if (!list.length) return null;
    const out = [];
    for (const { section, result, testId } of list) {
      if (!result || !testId) continue;
      const one = (n, status) => out.push({ id: `${testId}#${n}`, ids: [n], label: 'Câu ' + n, order: n, type: '', status, testId, section });
      (result.wrongQuestions || []).forEach((n) => one(n, 'wrong'));
      (result.unansweredQuestions || []).forEach((n) => one(n, 'blank'));
      for (const g of result.groupResults || []) {
        const ns = (g.questionNumbers || []).slice().sort((x, y) => x - y);
        if (!ns.length || !g.missing) continue;
        out.push({ id: `${testId}#${ns.join('+')}`, ids: ns, label: 'Câu ' + ns.join(' và '), order: ns[0], type: '', status: g.unanswered === ns.length ? 'blank' : 'wrong', part: `đúng ${g.correctCount}/${ns.length}`, testId, section });
      }
    }
    return out;
  }
  if (a.course.startsWith('nghe-')) {
    if (!Array.isArray(r.wrongIds)) return null;
    const bad = new Set(r.wrongIds);
    return (Array.isArray(r.scoredIds) ? r.scoredIds : r.wrongIds).map((id) => ({ id, ids: [id], label: nghe(id), order: numOf(id), type: '',
      status: !bad.has(id) ? 'correct' : String((r.responses || {})[id] ?? '').trim() ? 'wrong' : 'blank' }));
  }
  return null;
}
const nghe = (id) => { const m = /-g(\d+)-q0*(\d+)/.exec(id); return m ? (m[1] === '1' ? `Câu ${m[2]}` : `Phần ${m[1]}, câu ${m[2]}`) : id; };
const versionOf = (a) => String(a.raw.version || a.raw.dataVersion || a.version || a.raw.dbVersion || (a.raw.revision != null ? 'r' + a.raw.revision : '') || '');
/** Cặp "chọn hai": lấy từ lượt làm CẢ bài (đủ câu), vì lượt luyện lại có thể chỉ có một câu của cặp. */
function pairMap(attempts) {
  const m = new Map();
  for (const a of attempts) {
    if (a.practice) continue;
    const rows = (a.raw.result && a.raw.result.rows) || a.raw.rows;
    if (!Array.isArray(rows)) continue;
    const two = rows.filter((r) => r.type === 'choose_two').sort((x, y) => x.number - y.number);
    for (let i = 0; i + 1 < two.length; i += 2) { const pair = [two[i], two[i + 1]].map((r) => ({ id: r.id, number: r.number })); pair.forEach((r) => m.set(r.id, pair)); }
  }
  return m;
}

// ---------------------------------------------------------------- phần ghi thêm của Sổ tay
const area = (me) => { try { return me.src === 'toeic' ? sessionStorage : localStorage; } catch (e) { return null; } };
const storeKey = (me) => `tb-so-tay-v1-${me.src}-${me.id || encodeURIComponent((me.name + '|' + me.className).normalize('NFC').toLowerCase())}`;
const memory = new Map();
function readBook(me) {
  try { const v = JSON.parse(area(me).getItem(storeKey(me))); if (v && v.v === 1 && v.items && typeof v.items === 'object') return v; } catch (e) { /* hỏng hoặc bị chặn: coi như mới */ }
  return memory.get(storeKey(me)) || { v: 1, items: {} };
}
function writeBook(me, book) { memory.set(storeKey(me), book); try { area(me).setItem(storeKey(me), JSON.stringify(book)); return true; } catch (e) { return false; } }
export const sessionOnly = (me) => me.src === 'toeic';

/** Đánh dấu / bỏ "Đã nhớ" (do học sinh chọn, độc lập với việc trả lời đúng). */
export function setRemembered(entry, on) { return patch(entry, (x) => { if (on) x.ok = new Date().toISOString(); else delete x.ok; }); }
/** Ghi lần ôn gần nhất. s: 'correct' | 'wrong' | 'seen' (chỉ xem đáp án). */
export function setPracticed(entry, s) { return patch(entry, (x) => { x.r = { at: new Date().toISOString(), s }; }); }
function patch(entry, fn) {
  const book = readBook(entry.me), x = book.items[entry.key] || (book.items[entry.key] = { w: [], b: [], at: entry.at });
  fn(x); entry.saved = x;
  return writeBook(entry.me, book);
}

/** groups: [{ me, items }] → danh sách mục, mới nhất trước. */
export async function buildEntries(groups) {
  const all = [];
  let saveOk = true;
  for (const { me, items } of groups) {
    const attempts = items.filter((i) => i.kind === 'attempt' && (i.status === 'graded' || i.status === 'partial')).sort((a, b) => (a.at || '').localeCompare(b.at || ''));
    const pairs = pairMap(attempts), map = new Map(), book = readBook(me);
    for (const a of attempts) {
      const list = outcomes(a, pairs), version = versionOf(a);
      if (!list) continue;
      const scope = `${a.course}|${a.lessonId}|${version}|`;
      const seen = new Set();
      for (const o of list) {
        const key = scope + o.id;
        seen.add(key);
        if (o.status === 'correct') { const e = map.get(key); if (e) e.later = 'correct'; continue; }
        let e = map.get(key);
        if (!e) map.set(key, e = { key, me, version, course: a.course, courseLabel: a.courseLabel, lessonId: a.lessonId, title: a.title, qLabel: o.label, order: o.order, type: o.type, w: new Set(), b: new Set(), review: false });
        (o.status === 'blank' ? e.b : e.w).add(a.attemptId);
        Object.assign(e, { at: a.at, status: o.status, part: o.part || '', attempt: a, ref: o, later: '', href: a.href });
      }
      // Lượt cả bài chỉ liệt kê câu sai (IELTS Listening): câu không có trong danh sách là đã đúng ở lượt này.
      if (a.course.startsWith('ielts-listening')) for (const [k, e] of map) if (k.startsWith(scope) && !seen.has(k)) e.later = 'correct';
    }
    let changed = false;
    for (const e of map.values()) {
      const x = book.items[e.key] || (book.items[e.key] = { w: [], b: [], at: '' });
      for (const f of ['w', 'b']) { if (!Array.isArray(x[f])) x[f] = []; for (const id of e[f]) if (!x[f].includes(id)) { x[f].push(id); changed = true; } }
      if (x.at !== e.at) { x.at = e.at; x.c = e.courseLabel; x.t = e.title; x.q = e.qLabel; changed = true; }
      e.saved = x; e.nWrong = x.w.length; e.nBlank = x.b.length;
    }
    // Lượt gốc đã bị xóa bớt khỏi lịch sử: vẫn giữ số lần, không luyện được.
    for (const [key, x] of Object.entries(book.items)) {
      if (map.has(key) || !x || !Array.isArray(x.w) || !Array.isArray(x.b) || !(x.w.length + x.b.length)) continue;
      const [course, lessonId, version, id] = key.split('|');
      map.set(key, { key, me, version, course, courseLabel: x.c || course, lessonId, title: x.t || lessonId, qLabel: x.q || id, order: 0, type: '', status: x.w.length ? 'wrong' : 'blank', part: '', at: x.at || '', later: '', saved: x, nWrong: x.w.length, nBlank: x.b.length, gone: true, href: '' });
    }
    if (changed) saveOk = writeBook(me, book) && saveOk;
    all.push(...map.values());
  }
  await enrich(all);
  all.sort((a, b) => (b.at || '').localeCompare(a.at || '') || a.course.localeCompare(b.course) || a.order - b.order);
  return { entries: all, saveOk };
}

/** Nhãn dạng câu và cờ "cần rà soát" chỉ có trong dữ liệu đề. Chỉ đọc hai nhãn này, không giữ đáp án. */
async function enrich(entries) {
  const { TYPE_LABELS } = await import('../../../ielts/js/ui.js');
  for (const e of entries) if (e.type.startsWith('loai:')) e.type = TYPE_LABELS[e.type.slice(5)] || '';
  const tests = new Map();
  for (const e of entries) {
    const m = /^toeic-p([567])$/.exec(e.course);
    if (!m || e.gone) continue;
    const k = m[1] + '|' + e.lessonId; if (!tests.has(k)) tests.set(k, []); tests.get(k).push(e);
  }
  await Promise.all([...tests].map(async ([k, list]) => {
    const [part, id] = k.split('|'), dir = `data/KHOA_LUYEN_DE_TOEIC/${P5_ROOT[part]}`;
    try {
      const [key, index] = await Promise.all([getJson(`${dir}/test_${pad2(numOf(id))}/answers.json`), part === '5' ? getJson(dir + '/index.json') : null]);
      for (const e of list) {
        const x = key.version === e.version && key.answers[e.ref.id];
        if (!x) continue;
        e.review = x.needsReview === true;
        if (index && index.skills && index.skills[x.skill]) e.type = index.skills[x.skill];
      }
    } catch (err) { console.warn('[Sổ tay] Không đọc được nhãn của', id, err); }
  }));
}
