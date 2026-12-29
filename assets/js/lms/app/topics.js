// Chọn bài theo chuyên đề của khóa Ôn thi vào 10: tích dạng bài, xem các lượt bên trong rồi tích từng lượt để giao.
import { rpc, h, btn, chip, run, dialog, day, empty } from './ui.js?v=20261229a';
import { clsName } from './core.js?v=20261229a';
import { TYPES, typeName, isGroup, rich } from '../../vao10/kit.js?v=20261225a';

const unit = (t) => isGroup(t) ? 'văn bản' : 'lượt', nameOf = (t, l) => isGroup(t) ? l.label : 'Lượt ' + l.lot;
/** Xem trước câu hỏi, đáp án và lời giải của một lượt. Dùng hàm làm thử nên không ghi gì. */
async function preview(type, l) {
  const at = { p_type: type, p_lot: l.lot }, d = await rpc('hp10_try', at), r = await rpc('hp10_try_grade', { ...at, p_stamp: d.stamp, p_answers: {} }); let n = 0;
  dialog(`${typeName(type)}, ${nameOf(type, l)}`, h('div', { class: 'stack' }, r.sections.map((s) => [s.instruction ? h('p', { class: 'muted' }, rich(s.instruction)) : null, (s.passage || []).map((p) => h('p', { class: 'pre' }, rich(p))),
    s.questions.map((q) => { n++; return h('div', { class: 'tp-q' }, h('p', { class: 'pre' }, h('b', {}, `Câu ${isGroup(type) ? q.number : n}. `), rich(q.stem || '')), h('ul', {}, Object.entries(q.options).map(([k, t]) => h('li', {}, k === q.correct ? h('b', {}, `${k}. `, rich(t), ' (đáp án)') : [`${k}. `, rich(t)]))), q.explanation?.length ? h('details', {}, h('summary', {}, 'Lời giải'), q.explanation.map((t) => h('p', { class: 'pre' }, rich(t)))) : null); })])), { wide: true });
}

/**
 * classes(): mã các lớp đang chọn, để đánh dấu lượt đã giao. changed(tên gợi ý) chạy mỗi khi đổi lựa chọn.
 * → { node, load(), refresh(), count(), save() → mã bài đã sẵn sàng để giao }
 */
export function topicPicker({ classes, changed }) {
  const on = new Map(), tabs = h('div', { class: 'tp-types' }), panels = h('div', { class: 'stack' }), sum = h('p', { class: 'small', role: 'status' }); let started = null;
  const total = () => [...on.values()].reduce((n, t) => n + t.sel.size, 0), quiz = () => [...on.values()].reduce((n, t) => n + t.lots.filter((l) => t.sel.has(l.lot)).reduce((a, l) => a + l.n, 0), 0);
  const order = () => TYPES.map(([t]) => t).filter((t) => on.has(t)), picked = () => order().filter((t) => on.get(t).sel.size);
  const suggest = () => { const p = picked(); return !p.length ? '' : p.length > 2 ? `Luyện ${p.length} chuyên đề: ${total()} bài` : p.map((t) => { const l = on.get(t).lots.filter((x) => on.get(t).sel.has(x.lot)); return typeName(t) + ': ' + (l.length > 3 ? `${l.length} ${unit(t)}` : isGroup(t) ? l.map((x) => x.label).join(', ') : 'lượt ' + l.map((x) => x.lot).join(', ')); }).join('; '); };
  const paint = () => { sum.textContent = total() ? `Đã chọn ${total()} bài, ${quiz()} câu: ` + picked().map((t) => `${typeName(t)} (${on.get(t).sel.size})`).join(', ') + '.' : on.size ? 'Hãy tích các bài muốn giao trong từng chuyên đề.' : 'Tích một hoặc nhiều chuyên đề để xem các bài bên trong.'; changed(suggest()); };
  /** Những lần đã giao lượt này cho các lớp đang chọn; chưa chọn lớp nào thì tính mọi lớp thầy cô xem được. */
  const given = (l) => { const c = classes(); return l.given.filter((g) => !c.length || c.includes(g.class_id)); };
  const place = () => panels.replaceChildren(...order().map((t) => on.get(t).node));

  function panel(type, lots) {
    const T = { lots, sel: new Set(), node: null, draw: null }, body = h('div', { class: 'tp-lots' }), head = h('span', { class: 'muted small', role: 'status' }), only = h('input', { type: 'checkbox', onchange: () => T.draw() }), text = h('input', { type: 'search', placeholder: isGroup(type) ? 'Tìm theo đề hoặc nội dung' : 'Tìm theo số lượt hoặc nội dung', 'aria-label': 'Tìm bài trong ' + typeName(type), oninput: () => T.draw() });
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });                                      // Enter trong ô tìm không gửi cả biểu mẫu
    const view = () => { const q = text.value.trim().toLowerCase(); return lots.filter((l) => (!only.checked || !given(l).length) && (!q || (nameOf(type, l) + ' ' + l.text).toLowerCase().includes(q))); };
    const count = () => { head.textContent = `Đã chọn ${T.sel.size}/${lots.length} bài`; paint(); }, set = (list, yes) => { list.forEach((l) => yes ? T.sel.add(l.lot) : T.sel.delete(l.lot)); T.draw(); };
    const row = (l) => {
      const g = given(l), names = [...new Set(g.map((x) => clsName(x.class_id)))], id = `tp-${type}-${l.lot}`;
      return h('div', { class: 'tp-lot' }, h('input', { type: 'checkbox', id, checked: T.sel.has(l.lot), onchange: (e) => { e.target.checked ? T.sel.add(l.lot) : T.sel.delete(l.lot); count(); } }),
        h('label', { for: id }, h('b', {}, nameOf(type, l)), h('span', { class: 'muted small' }, ` ${l.n} câu`), g.length ? [' ', h('span', { title: g.map((x) => `${clsName(x.class_id)}: ${x.title}, ${x.due_at ? 'hạn ' + day(x.due_at) : 'không hạn'}`).join('\n') }, chip('Đã giao ' + (names.length > 2 ? names.length + ' lớp' : names.join(', ')), 'warn'))] : null, h('span', { class: 'tp-text' }, l.text)),
        btn('Xem câu hỏi', (e) => run(e.currentTarget, () => preview(type, l)), 'sm'));
    };
    T.draw = () => { const v = view(); body.replaceChildren(...(v.length ? v.map(row) : [empty(only.checked && !text.value ? 'Các bài của chuyên đề này đều đã giao.' : 'Không có bài nào khớp.')])); count(); };
    T.node = h('section', { class: 'tp-panel', 'aria-label': typeName(type) }, h('div', { class: 'row between' }, h('h3', {}, typeName(type)), head), h('div', { class: 'row tp-tools' }, text, h('label', { class: 'check' }, only, 'Chỉ hiện bài chưa giao')),
      h('div', { class: 'row' }, btn('Chọn thêm 5 bài chưa giao', () => set(lots.filter((l) => !given(l).length && !T.sel.has(l.lot)).slice(0, 5), true), 'sm'), btn('Chọn các bài đang hiện', () => set(view(), true), 'sm'), btn('Bỏ chọn', () => set(lots, false), 'sm')), body);
    return T;
  }
  async function load() {
    if (started) return started; tabs.replaceChildren(empty('Đang tải chuyên đề…'));
    started = (async () => {
      const o = await rpc('hp10_overview');
      tabs.replaceChildren(...TYPES.filter(([t]) => o.topics[t]?.available).map(([t, name]) => { const box = h('input', { type: 'checkbox', onchange: async () => {
        if (!box.checked) { on.delete(t); place(); return paint(); }
        box.disabled = true; try { const l = await rpc('hp10_lot_list', { p_type: t }); if (box.checked) { on.set(t, panel(t, l)); on.get(t).draw(); place(); } } catch (e) { box.checked = false; sum.textContent = e.code === 'PGRST202' ? 'Phần giao chuyên đề chưa bật trên máy chủ. Hãy báo Admin chạy migration mới nhất.' : e.message; } finally { box.disabled = false; }
      } }); return h('label', { class: 'tp-type' }, box, h('span', {}, h('b', {}, name), h('span', { class: 'muted small' }, `${o.topics[t].lots} ${unit(t)}, ${o.topics[t].available} câu`))); })); paint();
    })().catch((e) => { started = null; tabs.replaceChildren(h('p', { class: 'err' }, e.message), btn('Thử lại', load, 'sm')); });
    return started;
  }
  return { node: h('div', { class: 'stack' }, tabs, panels, sum), load, refresh: () => on.forEach((t) => t.draw()), count: total,
    async save() {
      const none = order().filter((t) => !on.get(t).sel.size); if (none.length) throw new Error(`Đã tích ${none.map(typeName).join(', ')} nhưng chưa chọn bài nào bên trong.`);
      if (!total()) return []; return rpc('hp10_make_sets', { p_lots: order().flatMap((t) => on.get(t).lots.filter((l) => on.get(t).sel.has(l.lot)).map((l) => ({ type: t, lot: l.lot, sig: l.sig }))) });
    } };
}
