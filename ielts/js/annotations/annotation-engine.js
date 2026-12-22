// Bộ máy Highlight & Ghi chú dùng chung cho IELTS Listening và Reading (từng phần, Full Test, luyện tập, thi thử, xem lại).
// Mỗi trang chỉ tạo MỘT bộ máy: một thanh công cụ, một bộ lắng nghe sự kiện. Không giữ, không gọi tới audio hay đồng hồ.
//
// Trạng thái: idle → selecting → toolbar (đang chọn chữ hoặc đang mở một dấu tô) → editing (đang viết ghi chú); panel (bảng ghi chú).
// Màu và ghi chú là hai loại mục riêng, nên tẩy màu không bao giờ làm mất ghi chú.
//   {id, kind:'hl',   part, label, q, ranges:[{t,a,b,x}], text, color, createdAt, updatedAt}
//   {id, kind:'note', part, label, q, ranges, text, note, createdAt, updatedAt}
//   {id, kind:'quick', part|null, q|null, note, createdAt, updatedAt}
import { el, modal, toast } from '../ui.js';
import { mapOf, newId, paintSegments, readSelection, sign, svg, unpaint, viewBox } from './annotation-utils.js?v=20261222h';
import { AnnotationStore, annotationKey, dropAnnotations, fromLegacy, toLegacy } from './annotation-storage.js?v=20261222h';
import { AnnotationToolbar, frameOf, isSmall, placeDock, placeNear } from './annotation-toolbar.js?v=20261222h';
import { NotePopup, NotesPanel } from './annotation-notes.js?v=20261222h';

export { annotationKey, dropAnnotations, fromLegacy, toLegacy, sign };

/** Đọc các mục đã lưu của một lượt làm mà không cần dựng công cụ (dùng cho trang tổng quan). */
export function storedItems(meta, { fallback, legacy } = {}) { const s = new AnnotationStore(meta, { fallback }); return s.found || !legacy ? s.items : legacy(); }

let lastStamp = 0;
/** Mốc thời gian luôn tăng, để so mới/cũ giữa các thẻ không bị hòa. */
function stamp() { lastStamp = Math.max(Date.now(), lastStamp + 1); return new Date(lastStamp).toISOString(); }
const TYPING_MS = 400;

/**
 * opts:
 *   meta      {skill, learner, cls, mode, book, test, part, attemptId}: xác định khóa lưu
 *   mode      'practice' (3 màu) | 'mock' (1 màu) | 'review' (chỉ xem)
 *   parts     [{id:'1', label:'Section 1', questions:[1,2…]}], partWord 'Section' | 'Passage'
 *   current() id phần đang hiện
 *   reveal({part, side, q}) chuyển tới Section/Passage, cột, câu tương ứng (không đụng audio)
 *   topSel, bottomSel   thanh đầu trang / cuối trang mà công cụ nổi phải tránh
 *   legacy()  mục kiểu cũ, chỉ hỏi khi lượt làm này chưa có bản ghi mới
 *   fallback  bản ghi đi kèm kết quả khi trình duyệt không cho lưu
 *   onChange()
 */
export function createAnnotations(opts) {
  const readOnly = opts.mode === 'review';
  const colors = opts.mode === 'mock' ? ['yellow'] : ['yellow', 'green', 'blue'];
  const store = new AnnotationStore(opts.meta, { fallback: opts.fallback, onFail: () => toast('Không lưu được highlight và ghi chú trên trình duyệt này. Bài làm vẫn tiếp tục bình thường.') });
  if (!store.found && opts.legacy) store.items = opts.legacy();
  const roots = [];
  const ac = new AbortController();
  const on = (t, type, fn, o) => t.addEventListener(type, fn, { signal: ac.signal, ...(o || {}) });
  let state = 'idle';
  let active = null;      // phần đang chọn {root, ranges, text, range} hoặc dấu tô đang mở {root, anchor, hl, note}
  let preview = null;     // tô tạm phần đang viết ghi chú
  let selTimer = 0, saveTimer = 0, raf = 0, down = null, dismissed = '', undo = null, returnFocus = null, dead = false;
  const buttons = new Set();

  // ---------- Dữ liệu ----------
  const items = () => store.items;
  const byId = (id) => store.items.find((i) => i.id === id);
  const save = () => { clearTimeout(saveTimer); saveTimer = 0; if (readOnly) return; store.save(); };
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { save(); if (opts.onChange) opts.onChange(); }, TYPING_MS); };
  function changed(parts) {
    save();
    paintAll(parts); refresh();
    if (opts.onChange) opts.onChange();
  }
  function kill(ids) { const at = stamp(); ids.forEach((id) => { store.dead[id] = at; }); store.items = store.items.filter((i) => !ids.includes(i.id)); }
  const same = (r, s) => r.t === s.t;
  /** Bỏ phần giao nhau với ranges khỏi mọi màu của part; phần còn lại giữ nguyên, tách thành mục riêng khi bị cắt giữa. */
  function subtract(part, ranges, root) {
    const out = []; let hit = false;
    for (const it of store.items) {
      if (it.kind !== 'hl' || it.part !== part || !it.ranges.some((r) => ranges.some((s) => same(r, s) && r.a < s.b && s.a < r.b))) { out.push(it); continue; }
      hit = true;
      const runs = [[]];
      for (const r of it.ranges) {
        let pieces = [[r.a, r.b]];
        for (const s of ranges) if (same(r, s)) pieces = pieces.flatMap(([a, b]) => (s.b <= a || s.a >= b ? [[a, b]] : [[a, s.a], [s.b, b]].filter(([x, y]) => y > x)));
        const text = textOf(root, r.t);
        let at = r.a;
        for (const [a, b] of pieces) {
          if (a > at && runs[runs.length - 1].length) runs.push([]);
          runs[runs.length - 1].push(a === r.a && b === r.b ? r : { t: r.t, a, b, x: text == null ? '' : sign(text.slice(a, b)) });
          at = b;
        }
        if (at < r.b && runs[runs.length - 1].length) runs.push([]);
      }
      const kept = runs.filter((x) => x.length);
      if (!kept.length) { store.dead[it.id] = stamp(); continue; }
      kept.forEach((rs, k) => out.push({ ...it, id: k ? newId('h') : it.id, ranges: rs, text: textFor(root, rs), updatedAt: stamp() }));
    }
    store.items = out;
    return hit;
  }
  const targetIn = (root, t) => root.el.querySelector(`[data-an="${CSS.escape(t)}"]`);
  const textOf = (root, t) => { const n = targetIn(root, t); return n ? mapOf(n).text : null; };
  const textFor = (root, rs) => rs.map((r) => (textOf(root, r.t) || '').slice(r.a, r.b)).join(' … ').slice(0, 600);
  function base(sel) {
    const first = targetIn(sel.root, sel.ranges[0].t);
    const at = stamp();
    return { part: sel.root.part, label: first.dataset.anL || '', q: first.dataset.anQ || null, ranges: sel.ranges, text: sel.text, createdAt: at, updatedAt: at };
  }
  const snapshot = () => { undo = JSON.stringify(store.items); };
  function color(sel, c) {
    subtract(sel.root.part, sel.ranges, sel.root);
    const add = { id: newId('h'), kind: 'hl', color: c, ...base(sel) };
    // Nối liền với phần cùng màu đứng sát bên để bôi thêm vài chữ không tạo ra nhiều mục vụn.
    if (add.ranges.length === 1) {
      const text = textOf(sel.root, add.ranges[0].t);
      for (const o of store.items.filter((i) => i.kind === 'hl' && i.part === add.part && i.color === c && i.ranges.length === 1 && i.ranges[0].t === add.ranges[0].t)) {
        const r = add.ranges[0], s = o.ranges[0];
        if (s.b !== r.a && s.a !== r.b) continue;
        const a = Math.min(r.a, s.a), b = Math.max(r.b, s.b);
        add.ranges = [{ t: r.t, a, b, x: sign(text.slice(a, b)) }];
        add.text = s.b === r.a ? o.text + ' ' + add.text : add.text + ' ' + o.text;
        kill([o.id]);
      }
    }
    store.items.push(add);
    changed([add.part]);
  }

  // ---------- Vẽ ----------
  function paintTarget(root, target) {
    unpaint(target);
    const t = target.dataset.an;
    const mine = store.items.filter((i) => i.kind !== 'quick' && i.part === root.part && i.ranges.some((r) => r.t === t));
    const tmp = preview && preview.root === root ? preview.ranges.filter((r) => r.t === t) : [];
    if (!mine.length && !tmp.length) return;
    const map = mapOf(target);
    const fits = (r) => r.t === t && r.b <= map.text.length && sign(map.text.slice(r.a, r.b)) === r.x;   // đề đã đổi → không tô nhầm chỗ
    const hls = [], notes = [];
    for (const i of mine) {
      const last = i.ranges[i.ranges.length - 1];
      for (const r of i.ranges) if (fits(r)) (i.kind === 'hl' ? hls : notes).push({ a: r.a, b: r.b, i, end: r === last });
    }
    const pre = tmp.filter(fits);
    hls.sort((x, y) => y.i.updatedAt.localeCompare(x.i.updatedAt));
    notes.sort((x, y) => (x.b - x.a) - (y.b - y.a));
    const cuts = [...new Set([...hls, ...notes, ...pre].flatMap((x) => [x.a, x.b]))].sort((a, b) => a - b);
    const segs = [];
    for (let k = 0; k < cuts.length - 1; k++) {
      const a = cuts[k], b = cuts[k + 1];
      const h = hls.find((x) => x.a <= a && x.b >= b), ns = notes.filter((x) => x.a <= a && x.b >= b), p = pre.some((x) => x.a <= a && x.b >= b);
      if (!h && !ns.length && !p) continue;
      const done = ns.find((x) => x.end && x.b === b);
      segs.push({ a, b, hl: h && h.i.id, notes: ns.map((x) => x.i.id), dot: done && done.i.id, cls: [h ? 'an-hl an-' + h.i.color : '', ns.length ? 'an-note' : '', p ? 'an-pre' : ''].filter(Boolean).join(' ') });
    }
    paintSegments(target, map, segs);
  }
  function paintRoot(root) { root.el.querySelectorAll('[data-an]').forEach((t) => paintTarget(root, t)); }
  function paintAll(parts) { roots.forEach((r) => { if (!parts || parts.includes(r.part)) paintRoot(r); }); }
  function refresh() {
    const n = store.items.filter((i) => i.kind !== 'hl').length;
    buttons.forEach((b) => { b.querySelector('.an-count').textContent = `(${n})`; b.classList.toggle('has-notes', n > 0); b.setAttribute('aria-label', `Ghi chú của tôi, ${n} ghi chú`); });
    panel.render();
  }

  // ---------- Khung nổi ----------
  const frame = () => ({ ...frameOf(opts.topSel, opts.bottomSel), vbottom: viewBox().bottom });
  const toolbar = new AnnotationToolbar({ colors, onAct });
  const popup = new NotePopup();
  const panel = new NotesPanel({
    items, parts: opts.parts, partWord: opts.partWord, readOnly, current: opts.current, questions: (p) => (opts.parts.find((x) => x.id === p) || {}).questions || [],
    goTo, close: () => closePanel(true), commit: commitTyping, countHl: (p) => store.items.filter((i) => i.kind === 'hl' && (p == null || i.part === p)).length,
    save: (id, note) => editNote(id, note), remove: removeNote, clear: clearColors,
    quick: () => store.quick, setQuick: (q) => { store.quick = q; saveSoon(); },
    addQuick: (q) => { const at = stamp(); store.items.push({ id: newId('q'), kind: 'quick', part: q.part, q: q.q, note: q.note, createdAt: at, updatedAt: at }); store.quick = null; changed([]); },
    typing: (p) => { const i = p && byId(p.id); store.pending = i ? { id: i.id, part: i.part, ranges: i.ranges || [], note: p.note } : null; saveSoon(); },
  });
  const undoBar = el('div', { class: 'an-ui an-undo', role: 'status', lang: 'vi', hidden: true });
  document.body.append(undoBar);
  // Phím bấm trong công cụ không lọt ra phím tắt của trang (← → chuyển câu…)
  for (const n of [toolbar.el, popup.el, panel.el]) on(n, 'keydown', (e) => e.stopPropagation());
  let undoTimer = 0;
  function offerUndo(msg) {
    clearTimeout(undoTimer);
    undoBar.replaceChildren(el('span', {}, msg), el('button', { type: 'button', class: 'an-link', onclick: () => {
      const back = JSON.parse(undo), at = stamp(), keep = new Set(back.map((i) => i.id));
      undoBar.hidden = true;
      kill(store.items.filter((i) => !keep.has(i.id)).map((i) => i.id));
      back.forEach((i) => { delete store.dead[i.id]; i.updatedAt = at; });
      store.items = back; changed();
    } }, 'Hoàn tác'));
    undoBar.style.bottom = Math.max(0, document.documentElement.clientHeight - frame().bottom) + 12 + 'px';
    undoBar.hidden = false;
    undoTimer = setTimeout(() => { undoBar.hidden = true; }, 6000);
  }

  function rectsNow() {
    if (!active) return [];
    const anchor = active.anchor;
    if (anchor) return anchor.isConnected ? [...anchor.getClientRects()] : [];
    if (preview) return [...active.root.el.querySelectorAll('.an-pre')].flatMap((n) => [...n.getClientRects()]);
    return [...active.range.getClientRects()].filter((r) => r.width > 0);
  }
  function place() {
    const f = frame();
    if (toolbar.open) {
      const rects = rectsNow();
      toolbar.el.classList.toggle('is-dock', isSmall());
      if (!rects.length) return closeToolbar();
      if (isSmall()) placeDock(toolbar.el, rects, f);
      else if (!placeNear(toolbar.el, rects, f, active.root.el)) closeToolbar();   // cuộn khuất phần đang chọn
    }
    if (popup.open) { const rects = rectsNow(); if (rects.length) popup.place(rects, f, active.root.el); }
    if (panel.open) panel.place(f);
  }
  const placeSoon = () => { if (!raf && (toolbar.open || popup.open || panel.open)) raf = requestAnimationFrame(() => { raf = 0; place(); }); };

  // ---------- Thanh công cụ ----------
  const sigOf = (sel) => sel.root.part + '|' + sel.root.side + '|' + sel.ranges.map((r) => `${r.t}:${r.a}-${r.b}`).join(',');
  function openForSelection(sel) {
    commitTyping(); if (panel.open) closePanel(false);
    active = sel; state = 'toolbar';
    toolbar.show(null); place();
  }
  function openForMark(root, anchor, hl, note) {
    commitTyping(); if (panel.open) closePanel(false);
    active = { root, anchor, hl, note };
    if (readOnly) { if (note) { (root.el.closest('dialog') || document.body).append(popup.el); openPopup(); } return; }   // trong hộp thoại thì ô ghi chú phải nằm trên hộp thoại
    state = 'toolbar'; toolbar.show({ color: hl && hl.color, note: note && note.note }); place();
  }
  /** Đóng thanh công cụ. Không xóa gì. Vùng chọn vừa đóng không tự làm thanh mở lại. */
  function closeToolbar(clearSel) {
    clearTimeout(selTimer);
    if (active && active.ranges) dismissed = sigOf(active);
    toolbar.hide();
    if (state === 'toolbar' || state === 'selecting') { state = 'idle'; active = null; }
    if (clearSel) { const s = window.getSelection(); if (s) s.removeAllRanges(); }
  }
  function onAct(act, c) {
    const a = active; if (!a) return closeToolbar();
    if (act === 'close') return closeToolbar(true);
    if (act === 'note') { toolbar.hide(); return openPopup(); }
    const sel = !!a.ranges;
    if (act === 'color' && sel) { closeToolbar(true); color(a, c); return; }
    if (act === 'erase' && sel) { snapshot(); closeToolbar(true); if (subtract(a.root.part, a.ranges, a.root)) { changed([a.root.part]); offerUndo('Đã tẩy màu phần đã chọn.'); } return; }
    closeToolbar(true);
    if (act === 'color') {
      const hl = a.hl && byId(a.hl.id);
      if (hl) { hl.color = c; hl.updatedAt = stamp(); changed([hl.part]); }
      else if (a.note && byId(a.note.id)) color({ root: a.root, ranges: a.note.ranges, text: a.note.text }, c);   // tô màu cho đoạn chỉ có ghi chú
    } else if (act === 'delete' && a.hl) { snapshot(); kill([a.hl.id]); changed([a.root.part]); offerUndo('Đã xóa highlight.'); }
  }

  // ---------- Ghi chú ----------
  function openPopup() {
    const a = active; state = 'editing';
    const src = a.note ? byId(a.note.id) : null;
    const where = a.ranges ? a : a.hl ? { ...a, ranges: a.hl.ranges, text: a.hl.text } : { ...a, ranges: a.note.ranges, text: a.note.text };
    // Bôi lại đúng đoạn đã có ghi chú: mở ghi chú đó thay vì tạo thêm một ghi chú trùng.
    const old = src || store.items.find((i) => i.kind === 'note' && i.part === a.root.part && JSON.stringify(i.ranges) === JSON.stringify(where.ranges));
    a.old = old ? old.id : null; a.where = where;
    if (a.ranges) { preview = { root: a.root, ranges: a.ranges }; paintAll([a.root.part]); }
    popup.show({
      quote: old ? old.text : where.text, value: old ? old.note : '', readOnly,
      onCancel: () => { store.pending = null; save(); closePopup(); }, onSave: (t) => { commitNote(t); closePopup(); },
      onType: (t) => { store.pending = { id: a.old, part: a.root.part, ranges: where.ranges, text: where.text, label: base(where).label, q: base(where).q, note: t }; saveSoon(); },
      onDelete: old && !readOnly ? () => { store.pending = null; closePopup(); removeNote(old.id); } : null,
    });
    place();
    const s = window.getSelection(); if (s && a.ranges) s.removeAllRanges();
    if (popup.form) popup.form.focus();
    placeSoon();
  }
  function commitNote(text) {
    const a = active; store.pending = null;
    if (!a || !text.trim()) return;
    if (a.old && byId(a.old)) return editNote(a.old, text);
    store.items.push({ id: newId('n'), kind: 'note', note: text.trim(), ...base(a.where) });
    changed([a.root.part]);
  }
  function editNote(id, text) {
    const i = byId(id); store.pending = null;
    if (!i || !text.trim() || i.note === text.trim()) { save(); return; }
    i.note = text.trim(); i.updatedAt = stamp(); changed([]);
  }
  function removeNote(id) { const i = byId(id); if (!i) return; snapshot(); kill([id]); changed(i.part ? [i.part] : []); offerUndo('Đã xóa ghi chú.'); }
  function closePopup() {
    if (!popup.open) return;
    const part = active && active.root.part;
    popup.hide(); state = 'idle'; active = null;
    if (preview) { preview = null; paintAll([part]); }
  }
  /** Lưu chữ đang gõ dở (chuyển phần, nộp bài, hết giờ, bấm ra ngoài). Ô trống thì bỏ. */
  function commitTyping() {
    if (popup.open) { const t = popup.form ? popup.form.text : ''; if (!readOnly && t.trim()) commitNote(t); store.pending = null; closePopup(); }
    if (panel.form) { const { editing, form } = panel; panel.editing = null; panel.form = null; editNote(editing, form.text); panel.render(); }
  }
  async function clearColors(part) {
    const p = opts.parts.find((x) => x.id === part), where = p ? p.label : 'cả đề';
    const hit = store.items.filter((i) => i.kind === 'hl' && (part == null || i.part === part));
    if (!hit.length) return;
    const ok = await modal({ title: 'Xóa hết highlight?', body: el('p', {}, `Bỏ ${hit.length} chỗ tô màu của ${where}. Ghi chú và câu trả lời vẫn được giữ.`),
      buttons: [{ label: 'Xóa highlight', value: 'yes' }, { label: 'Hủy', value: null, cls: 'btn-ghost' }] });
    if (ok !== 'yes' || dead) return;
    snapshot(); kill(hit.map((i) => i.id)); changed(); offerUndo('Đã xóa highlight.');
  }

  // ---------- Bảng ghi chú ----------
  function openPanel(btn) { commitTyping(); closeToolbar(); returnFocus = btn || null; state = 'panel'; panel.show(); place(); buttons.forEach((b) => b.setAttribute('aria-expanded', 'true')); }
  function closePanel(focus) {
    if (!panel.open) return;
    commitTyping(); panel.hide(); state = 'idle';
    buttons.forEach((b) => b.setAttribute('aria-expanded', 'false'));
    if (focus && returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
  }
  async function goTo(i) {
    if (isSmall()) closePanel(false);
    const known = i.kind !== 'quick' && roots.find((r) => r.part === i.part && targetIn(r, i.ranges[0].t));
    if (opts.reveal) await opts.reveal({ part: i.part, side: known ? known.side : i.kind === 'quick' ? 'questions' : i.ranges[0].t.startsWith('p:') || i.ranges[0].t === 'title' ? 'passage' : 'questions', q: i.kind === 'quick' ? i.q : null, item: i });
    if (i.kind === 'quick') return;
    const root = roots.find((r) => r.part === i.part && r.el.getClientRects().length && targetIn(r, i.ranges[0].t));
    if (!root) return;
    const marks = [...root.el.querySelectorAll(`.an-m[data-an-note~="${CSS.escape(i.id)}"]`)];
    const to = marks[0] || targetIn(root, i.ranges[0].t);
    to.scrollIntoView({ block: 'center', behavior: 'auto' });
    const flash = marks.length ? marks : [to];
    flash.forEach((n) => n.classList.add('an-flash'));
    setTimeout(() => flash.forEach((n) => n.classList.remove('an-flash')), 1600);
    if (panel.open) { const a = to.getBoundingClientRect(), b = panel.el.getBoundingClientRect(); if (a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom) closePanel(false); }
  }

  // ---------- Sự kiện (một bộ duy nhất cho cả trang) ----------
  const inUI = (t) => !!(t && t.closest && t.closest('.an-ui, .an-open'));
  const typingField = (t) => !!(t && t.closest && t.closest('input:not([type=radio]):not([type=checkbox]),textarea,select'));
  function check() {
    if (dead || readOnly || state === 'editing' || document.querySelector('dialog[open]')) return;
    const sel = readSelection(roots);
    if (!sel) { if (toolbar.open && active && active.ranges) closeToolbar(); if (!toolbar.open && state === 'selecting') state = 'idle'; dismissed = ''; return; }
    if (sigOf(sel) === dismissed || (toolbar.open && active && active.ranges && sigOf(sel) === sigOf(active))) return;
    openForSelection(sel);
  }
  function checkSoon(ms) { clearTimeout(selTimer); selTimer = setTimeout(check, ms); }

  on(document, 'pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', ui: inUI(e.target), moved: false };
    if (down.ui) return;
    for (let k = roots.length - 1; k >= 0; k--) if (roots[k].temp && !roots[k].el.isConnected) roots.splice(k, 1);   // thẻ chữa bài đã bị thay
    clearTimeout(selTimer);
    if (toolbar.open) closeToolbar();
    if (popup.open) { const typed = popup.form && popup.form.dirty; commitTyping(); if (typed) toast('Đã lưu ghi chú'); }
    if (panel.open && panel.el.classList.contains('is-sheet')) closePanel(false);
    if (down.mouse && roots.some((r) => r.el.contains(e.target))) state = panel.open ? state : 'selecting';
  }, { capture: true });
  on(document, 'pointermove', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down.moved = true; }, { capture: true, passive: true });
  const up = () => { if (!down) return; down.up = true; if (!down.ui) checkSoon(down.mouse ? 10 : 250); };
  on(document, 'pointerup', up, { capture: true });
  on(document, 'pointercancel', up, { capture: true });
  on(document, 'selectionchange', () => {
    // Vùng chọn cũ đã mất nên lần bôi đen sau luôn mở lại được thanh. Bấm vào nút hay ô chọn thì vùng chọn cũ còn nguyên, thanh vẫn phải đóng.
    const s = window.getSelection(); if (!s || s.isCollapsed) dismissed = '';
    if (down && down.mouse && !down.up) return;      // đang kéo chuột: đợi thả ra
    if (state === 'editing') return;
    checkSoon(isSmall() ? 300 : 160);
  });
  on(document, 'click', (e) => {
    if (!e.detail || inUI(e.target)) return;          // bàn phím, hoặc click do label sinh ra
    const root = roots.find((r) => r.el.contains(e.target)); if (!root) return;
    const s = window.getSelection();
    // Vừa kéo để bôi đen trong một phương án: không để trình duyệt chọn luôn phương án đó.
    if (down && down.moved && s && !s.isCollapsed) { e.preventDefault(); e.stopPropagation(); return; }
    const mark = e.target.closest('.an-m[data-an-hl], .an-m[data-an-note], .an-dot');
    if (!mark || (s && !s.isCollapsed && !mark.classList.contains('an-dot'))) return;   // bấm nút không làm mất vùng chọn cũ, nên dấu ghi chú vẫn phải mở được
    const note = mark.dataset.anNote && byId(mark.dataset.anNote.split(' ')[0]), hl = mark.dataset.anHl && byId(mark.dataset.anHl);
    if (readOnly && !note) return;
    e.preventDefault(); e.stopPropagation(); clearTimeout(selTimer);
    openForMark(root, mark, hl, note);
  }, { capture: true });
  on(document, 'keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && toolbar.open && !toolbar.el.contains(document.activeElement) && !typingField(document.activeElement)) { e.preventDefault(); toolbar.el.querySelector('button').focus(); return; }
    if (e.key !== 'Escape' || e.isComposing) return;
    if (!popup.open && document.querySelector('dialog[open]')) return;
    if (popup.open) { if (popup.form) popup.form.escape(); else closePopup(); }
    else if (toolbar.open) closeToolbar(true);
    else if (panel.open) { if (panel.form) panel.form.escape(); else closePanel(true); }
    else return;
    e.preventDefault(); e.stopPropagation();
  }, { capture: true });
  // Chuyển sang gõ đáp án: chỉ ẩn công cụ, không đụng tới con trỏ của ô nhập.
  on(document, 'focusin', (e) => { if (!inUI(e.target) && typingField(e.target)) { if (toolbar.open) closeToolbar(); if (popup.open) commitTyping(); } }, { capture: true });
  on(document, 'input', (e) => { if (!inUI(e.target) && toolbar.open) closeToolbar(); }, { capture: true });
  on(document, 'scroll', (e) => { if (!inUI(e.target)) placeSoon(); }, { capture: true, passive: true });
  on(window, 'resize', placeSoon);
  if (window.visualViewport) { on(window.visualViewport, 'resize', placeSoon); on(window.visualViewport, 'scroll', placeSoon); }
  on(window, 'pagehide', () => { if (!readOnly && (saveTimer || store.pending)) save(); });
  on(document, 'visibilitychange', () => { if (document.hidden && !readOnly && saveTimer) save(); });
  on(window, 'storage', (e) => {
    if (e.key !== store.key || !e.newValue || readOnly) return;
    const rec = store.read(); if (!rec) return;
    store.merge(rec);
    if (toolbar.open) closeToolbar();
    paintAll(); refresh();
    if (opts.onChange) opts.onChange();
  });

  // Chữ gõ dở của lần trước (trang bị đóng giữa chừng) được giữ lại thành ghi chú.
  if (store.pending) {
    const p = store.pending; store.pending = null;
    if (p.note.trim()) {
      const i = p.id && byId(p.id), at = stamp();
      if (i) { i.note = p.note.trim(); i.updatedAt = at; }
      else if (p.ranges.length) store.items.push({ id: newId('n'), kind: 'note', part: p.part, label: p.label || '', q: p.q || null, ranges: p.ranges, text: p.text || '', note: p.note.trim(), createdAt: at, updatedAt: at });
    }
    store.save();
  }

  const api = {
    /** Đăng ký một vùng đề (cột bài đọc, cột câu hỏi, một Section). Gọi lại với vùng mới sau khi trang tự vẽ lại. */
    addRoot(node, { part, side = 'questions', temp = false }) { const r = { el: node, part: String(part), side, temp }; roots.push(r); paintRoot(r); return r; },
    removeRoot(node) { const i = roots.findIndex((r) => r.el === node); if (i >= 0) roots.splice(i, 1); },
    /** PassageView vừa vẽ lại một đoạn (đổi bằng chứng): tô lại phần của học sinh lên đoạn đó. */
    repaint(node) { const r = roots.find((x) => x.el.contains(node)); if (r) paintTarget(r, node); },
    button(cls = '') {
      const b = el('button', { type: 'button', class: 'an-open ' + cls, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Ghi chú của tôi', onclick: () => (panel.open ? closePanel(true) : openPanel(b)) }, svg('note'), el('span', { class: 'an-open-tx' }, 'Ghi chú'), ' ', el('span', { class: 'an-count' }));
      buttons.add(b); refresh(); return b;
    },
    openPanel, closePanel,
    /** Trước khi đổi Section/Passage, tạm dừng, nộp bài: lưu chữ đang gõ và đóng mọi công cụ. */
    settle() { commitTyping(); if (toolbar.open || state === 'selecting') closeToolbar(true); closePanel(false); clearTimeout(selTimer); undoBar.hidden = true; if (saveTimer) save(); },
    items, has: (part) => store.items.some((i) => part == null || i.part === part),
    legacy: (part) => toLegacy(store.items, String(part)),
    refreshPanel: () => { if (panel.open) panel.render(); },
    /** Bản ghi để đính kèm kết quả tạm khi trình duyệt chặn lưu trữ; null nếu đã lưu được. */
    unsaved: () => (store.failed ? store.record() : null),
    /** Đổi sang mã lượt làm khác (mã cũ đã được một thẻ khác nộp trước). */
    moveTo(attemptId) { store.meta = { ...store.meta, attemptId }; store.key = annotationKey(store.meta); store.save(); },
    get state() { return state; },
    /** Bộ nút bật/tắt lớp khi xem lại. evidence: có dữ liệu bằng chứng hay không. */
    layers({ evidence = false } = {}) {
      const item = (cls, label) => {
        const box = el('input', { type: 'checkbox', checked: !document.body.classList.contains(cls) });
        box.addEventListener('change', () => { document.body.classList.toggle(cls, !box.checked); document.querySelectorAll(`[data-an-layer="${cls}"]`).forEach((x) => { x.checked = box.checked; }); });
        box.dataset.anLayer = cls;
        return el('label', { class: 'an-layer ' + cls }, box, el('span', {}, label));
      };
      return el('div', { class: 'an-layers', role: 'group', 'aria-label': 'Lớp hiển thị', lang: 'vi' }, item('an-off-hl', 'Highlight của tôi'), item('an-off-note', 'Ghi chú của tôi'), evidence ? item('an-off-ev', 'Bằng chứng đáp án') : null);
    },
    /** Bật lại lớp bằng chứng khi học sinh chủ động bấm "Xem bằng chứng". */
    showEvidenceLayer() { document.body.classList.remove('an-off-ev'); document.querySelectorAll('[data-an-layer="an-off-ev"]').forEach((x) => { x.checked = true; }); },
    destroy() {
      if (dead) return;
      api.settle(); dead = true; ac.abort(); clearTimeout(selTimer); clearTimeout(undoTimer); cancelAnimationFrame(raf);
      toolbar.destroy(); popup.destroy(); panel.destroy(); undoBar.remove(); buttons.clear();
    },
  };
  return api;
}
