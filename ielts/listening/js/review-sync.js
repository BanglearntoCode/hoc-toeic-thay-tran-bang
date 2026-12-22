// Chữa bài IELTS Listening sau khi nộp: lời thoại đồng bộ theo audio + nút "▶ Nghe lại câu N" cạnh từng câu.
// - Chỉ gắn vào trang kết quả / bài đã nộp (KHÔNG có trên màn hình thi, không preload khi thi).
// - Dùng chung <audio> của trình phát chữa bài sẵn có (createAudioPlayer trong vùng "Xem lại đề"), không gắn vào player thi.
// - Dữ liệu tĩnh ở ../review-sync/ (index.json, data/<ID>.json, player.mjs), tải theo đường dẫn tương đối với URL của module
//   nên chạy được dưới subpath GitHub Pages. Đây không phải cơ chế giữ bí mật.
// - Mọi lỗi (tải, JSON, thiếu cue, sai thời lượng, autoplay bị chặn, mất mạng) chỉ ảnh hưởng phần này; kết quả, điểm,
//   lịch sử, gửi Sheets không bị gọi lại.
// - Văn bản OCR luôn chèn bằng textContent (qua el()), không dùng innerHTML.
import { el } from '../../js/ui.js';
import { fmtTime } from './audio-player.js';
import { LS } from './focus-ui.js';

const BASE = new URL('../review-sync/', import.meta.url);
const ID_RE = /^CAM\d{2}-T\d{2}-S\d{2}$/;
const SEG_RE = /^[A-Za-z0-9_-]{1,20}$/;
const DUR_TOL_MS = 500;   // giống player.mjs
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const safeRel = (p) => typeof p === 'string' && /^[A-Za-z0-9_./-]{1,200}$/.test(p) && !p.startsWith('/') && !p.split('/').some((x) => x === '..' || x === '' || x === '.');

let current = null;   // chỉ một phiên chữa trên trang

class SyncError extends Error {}

function ensureCss() {
  if (document.getElementById('ilr-css')) return;
  document.head.append(el('link', { rel: 'stylesheet', id: 'ilr-css', href: new URL('../css/review-sync.css?v=20261222a', import.meta.url).href }));
}

async function getJson(url, signal, what) {
  let res;
  try { res = await fetch(url, { cache: 'no-cache', signal }); }
  catch (e) { if (e && e.name === 'AbortError') throw e; throw new SyncError(`Mất kết nối mạng khi tải ${what}.`); }
  if (!res.ok) throw new SyncError(`Máy chủ trả về lỗi ${res.status} khi tải ${what}.`);
  try { return await res.json(); }
  catch (e) { if (e && e.name === 'AbortError') throw e; throw new SyncError(`Tệp ${what} bị lỗi định dạng.`); }
}

/** Kiểm tra dữ liệu của MỘT bài. Trả về { data, problems[] } – problems rỗng nghĩa là dùng được để tua. */
export function validateLesson(d, meta, numbers) {
  const fail = (m) => { throw new SyncError('Dữ liệu lời thoại không hợp lệ: ' + m); };
  if (!d || typeof d !== 'object') fail('không đọc được.');
  if (d.id !== meta.id || d.book !== meta.book || d.test !== meta.test || d.section !== meta.section) fail('không đúng bài.');
  if (!Array.isArray(d.segments) || !d.segments.length) fail('thiếu lời thoại.');
  if (!d.audio || !Number.isFinite(d.audio.durationMs)) fail('thiếu thông tin audio.');
  let end = 0;
  const ids = new Set();
  for (const s of d.segments) {
    if (!s || !SEG_RE.test(s.id || '') || ids.has(s.id) || typeof s.text !== 'string' || !s.text.trim()) fail('đoạn lời hỏng.');
    if (!(Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.startMs >= end && s.endMs > s.startMs && s.endMs <= d.audio.durationMs)) fail(`mốc thời gian đoạn ${s.id} sai.`);
    ids.add(s.id); end = s.endMs;
  }
  const problems = [];
  const cues = new Map();
  for (const c of Array.isArray(d.cues) ? d.cues : []) {
    if (!c || !Number.isInteger(c.number) || cues.has(c.number)) continue;
    const ok = Number.isFinite(c.startMs) && Number.isFinite(c.endMs) && c.startMs >= 0 && c.endMs > c.startMs && c.endMs <= d.audio.durationMs
      && Array.isArray(c.segmentIds) && c.segmentIds.length && c.segmentIds.every((x) => ids.has(x));
    if (ok) cues.set(c.number, c);
  }
  const missing = numbers.filter((n) => !cues.has(n));
  if (missing.length) problems.push('Chưa có mốc nghe cho câu ' + missing.join(', ') + '.');
  return { cues, missing, problems };
}

/** Audio của manifest hiện hành có đúng file mà dữ liệu đồng bộ được căn trên đó không (đường dẫn + thời lượng). */
export function audioMatches(d, audioUrl, durationSeconds) {
  const path = decodeURIComponent(new URL(String(audioUrl), location.href).pathname);
  if (!safeRel(d.audio.path) || !path.endsWith('/' + d.audio.path)) return 'Audio của bài không phải file mà lời thoại được căn theo.';
  if (Number.isFinite(durationSeconds) && Math.abs(durationSeconds * 1000 - d.audio.durationMs) > DUR_TOL_MS) return 'Thời lượng audio khác với dữ liệu lời thoại.';
  return '';
}

/**
 * Gắn phần chữa bài vào vùng "Xem lại đề".
 * @param {object} o { reviewSec, playerBox (hàng audio, nằm ngoài vùng cuộn), paper, player (createAudioPlayer), meta, attempt, questionNumbers[] }
 * @returns {{ destroy(): void }}
 */
export function mountReviewSync(o) {
  if (current) current.destroy();
  const { reviewSec, paper, player, meta } = o;
  const audio = player.audio;
  const ac = new AbortController();           // hủy fetch + mọi listener của phiên này
  const on = (t, ev, fn, opt = {}) => t.addEventListener(ev, fn, { ...opt, signal: ac.signal });
  let disposed = false, rp = null, data = null, cues = new Map(), ready = false;
  let activeCue = null, curLine = null, autoScroll = true, userPaused = false, loop = false;
  const lines = new Map();   // segId → li
  const qBtns = new Map();   // number → button

  // ---------- Khung giao diện ----------
  const status = el('p', { class: 'ilr-status', role: 'status', 'aria-live': 'polite' });
  const contBtn = el('button', { type: 'button', class: 'btn btn-sm ilr-cont', hidden: true }, '▶ Nghe tiếp');
  const loopIn = el('input', { type: 'checkbox', id: 'ilr-loop' });
  const loopLb = el('label', { class: 'il-switch ilr-loop', for: 'ilr-loop' }, loopIn, el('span', {}, 'Lặp đoạn'));
  const tabQ = el('button', { type: 'button', class: 'ilr-tab', 'aria-pressed': 'true', 'aria-controls': 'il-review-paper' }, 'Câu hỏi');
  const tabT = el('button', { type: 'button', class: 'ilr-tab', 'aria-pressed': 'false', 'aria-controls': 'ilr-panel' }, 'Transcript');
  const tabs = el('div', { class: 'ilr-tabs', role: 'group', 'aria-label': 'Chọn khung hiển thị' }, tabQ, tabT);
  const bar = el('div', { class: 'ilr-bar' }, tabs, el('div', { class: 'ilr-bar-main' }, status, contBtn, loopLb));

  const autoIn = el('input', { type: 'checkbox', id: 'ilr-auto', checked: true });
  const backBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline ilr-back', hidden: true }, 'Về dòng đang phát');
  const note = el('p', { class: 'ilr-note ie-muted ie-small' });
  const list = el('ol', { class: 'ilr-lines', lang: 'en' });
  const scroller = el('div', { class: 'ilr-scroll', tabindex: 0, role: 'region', 'aria-label': 'Lời thoại (cuộn trong khung)' }, list);
  const retryBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline', hidden: true }, 'Thử tải lại lời thoại');
  const panelMsg = el('div', { class: 'ilr-msg' });
  const panel = el('aside', { class: 'ilr-panel', id: 'ilr-panel', 'aria-labelledby': 'ilr-h' },
    el('div', { class: 'ilr-panel-head' },
      el('h3', { id: 'ilr-h' }, 'Lời thoại (Transcript)'),
      el('div', { class: 'ilr-panel-tools' },
        el('label', { class: 'il-switch', for: 'ilr-auto' }, autoIn, el('span', {}, 'Tự cuộn')), backBtn)),
    note, panelMsg, el('div', {}, retryBtn), scroller);

  // Bố cục: [bar dưới trình phát] + [lưới: đề | lời thoại]
  const playerBox = o.playerBox || reviewSec.querySelector('#il-review-player');
  playerBox.append(bar);
  paper.id = paper.id || 'il-review-paper';
  const grid = el('div', { class: 'ilr-grid', 'data-view': 'q' });
  paper.replaceWith(grid);
  grid.append(paper, panel);
  reviewSec.classList.add('ilr-on');
  ensureCss();

  const setStatus = (msg, err) => { status.textContent = msg || ''; status.title = msg || ''; status.classList.toggle('is-err', !!err); };
  const setView = (v) => { grid.dataset.view = v; tabQ.setAttribute('aria-pressed', String(v === 'q')); tabT.setAttribute('aria-pressed', String(v === 't')); if (v === 't') { LS.scrollQuestionIntoVisibleArea(panel, { smooth: false }); scrollToLine(curLine || regionFirst(), true); } };
  on(tabQ, 'click', () => setView('q'));
  on(tabT, 'click', () => setView('t'));

  // ---------- Cuộn trong khung lời ----------
  let progScroll = 0;
  function scrollToLine(li, force = false) {
    if (!li || (!force && (!autoScroll || userPaused))) return;
    if (!scroller.offsetParent) return;   // khung đang ẩn (mobile tab Câu hỏi)
    // Dòng đang phát còn nằm trong phần trên của khung thì giữ nguyên, không cuộn theo từng dòng.
    const y = li.offsetTop - scroller.scrollTop;
    if (y >= 0 && y + li.offsetHeight <= scroller.clientHeight * 0.7) return;
    const top = li.offsetTop - scroller.clientHeight / 4;
    progScroll = performance.now();
    scroller.scrollTo({ top: Math.max(0, top), behavior: reduced() ? 'auto' : 'smooth' });
  }
  const regionFirst = () => (activeCue ? lines.get(activeCue.segmentIds[0]) : null);
  const pauseAuto = () => { if (!autoScroll || userPaused) return; userPaused = true; backBtn.hidden = false; };
  // Chỉ thao tác CỦA NGƯỜI HỌC mới tạm ngưng tự cuộn (không tính lệnh cuộn nội bộ)
  on(scroller, 'wheel', pauseAuto, { passive: true });
  on(scroller, 'touchmove', pauseAuto, { passive: true });
  on(scroller, 'pointerdown', (e) => { if (e.target === scroller) pauseAuto(); });
  on(scroller, 'keydown', (e) => {
    if (['PageUp', 'PageDown', 'Home', 'End'].includes(e.key) && e.target === scroller) pauseAuto();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {   // di chuyển giữa các dòng bằng bàn phím
      const btns = [...list.querySelectorAll('.ilr-line')];
      const i = btns.indexOf(document.activeElement);
      const j = i < 0 ? 0 : Math.max(0, Math.min(btns.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      if (btns[j]) { e.preventDefault(); pauseAuto(); btns[j].focus({ preventScroll: false }); }
    }
  });
  on(backBtn, 'click', () => { userPaused = false; backBtn.hidden = true; scrollToLine(curLine || regionFirst(), true); });
  on(autoIn, 'change', () => { autoScroll = autoIn.checked; userPaused = false; backBtn.hidden = true; if (autoScroll) scrollToLine(curLine || regionFirst(), true); });

  // ---------- Đánh dấu ----------
  function onChange(seg) {
    if (disposed) return;
    const li = seg ? lines.get(seg.id) : null;
    if (li === curLine) return;           // chỉ cập nhật DOM khi chuyển dòng
    if (curLine) { curLine.classList.remove('is-playing'); curLine.querySelector('.ilr-line')?.removeAttribute('aria-current'); }
    curLine = li;
    if (li) { li.classList.add('is-playing'); li.querySelector('.ilr-line')?.setAttribute('aria-current', 'true'); scrollToLine(li); }
  }
  function markCue(c) {
    for (const [n, b] of qBtns) { const on2 = !!c && n === c.number; b.classList.toggle('is-active', on2); b.setAttribute('aria-pressed', String(on2)); }
    for (const li of list.querySelectorAll('.is-cue')) li.classList.remove('is-cue', 'is-cue-first');
    activeCue = c;
    if (c) c.segmentIds.forEach((id, i) => { const li = lines.get(id); if (li) li.classList.add('is-cue', ...(i === 0 ? ['is-cue-first'] : [])); });
  }
  const onError = (e) => {
    if (disposed) return;
    contBtn.hidden = true;
    setStatus(e && e.name === 'NotAllowedError' ? 'Trình duyệt chưa cho phát audio. Em bấm lại nút nghe hoặc nút Phát.' : 'Chưa phát được audio. Em thử bấm lại.', true);
  };

  // ---------- Nút nghe lại cạnh từng câu ----------
  function targetFor(n) {
    const gap = paper.querySelector(`.il-rgap[data-q="${n}"]`);
    if (gap) return { kind: 'gap', node: gap };
    const set = [...paper.querySelectorAll('.il-rset[data-gaps]')].find((x) => x.getAttribute('data-gaps').split(',').map(Number).includes(n));
    return set ? { kind: 'set', node: set } : null;
  }
  function makeBtn(c) {
    const t = fmtTime(c.startMs / 1000);
    const b = el('button', { type: 'button', class: 'ilr-q', 'data-n': c.number, disabled: true, 'aria-pressed': 'false',
      'aria-label': `Nghe lại câu ${c.number}, từ ${t} đến ${fmtTime(c.endMs / 1000)}` },
    el('span', { 'aria-hidden': 'true' }, '▶ Nghe lại câu ' + c.number), el('span', { class: 'ilr-t', 'aria-hidden': 'true' }, t));
    on(b, 'click', () => playQuestion(c.number));
    qBtns.set(c.number, b);
    return b;
  }
  function placeButtons() {
    const setRows = new Map();
    for (const n of o.questionNumbers) {
      const c = cues.get(n);
      if (!c) continue;
      const tg = targetFor(n);
      if (!tg) continue;
      const b = makeBtn(c);
      if (tg.kind === 'gap') {
        // Không lồng vào label/form: đặt ngay sau ô đáp án (hoặc sau label/form chứa nó)
        const host = tg.node.closest('label, form') || tg.node;
        host.after(b);
      } else {
        let row = setRows.get(tg.node);
        if (!row) { row = el('div', { class: 'ilr-setbtns' }); tg.node.append(row); setRows.set(tg.node, row); }
        row.append(b);
      }
    }
  }
  const enableBtns = (v) => { for (const b of qBtns.values()) b.disabled = !v; for (const b of list.querySelectorAll('.ilr-line')) b.disabled = !v; };

  async function playQuestion(n) {
    if (!rp || !ready) return;
    const c = cues.get(n);
    contBtn.hidden = true;
    markCue(c);
    userPaused = false; backBtn.hidden = true;
    scrollToLine(lines.get(c.segmentIds[0]), true);   // kể cả khi bắt đầu ở khoảng lặng
    setStatus(`Đang nghe câu ${n} (${fmtTime(c.startMs / 1000)}–${fmtTime(c.endMs / 1000)})`);
    try { await rp.question(n); } catch (e) { onError(e); }
  }
  async function playSegment(id) {
    if (!rp || !ready) return;
    contBtn.hidden = true;
    markCue(null);
    setStatus('Đang phát liên tục từ dòng đã chọn');
    try { await rp.segment(id); } catch (e) { onError(e); }
  }
  on(contBtn, 'click', async () => {
    if (!rp) return;
    rp.continuous(); contBtn.hidden = true;
    markCue(null);
    setStatus('Đang phát liên tục');
    try { await audio.play(); } catch (e) { onError(e); }
  });
  on(loopIn, 'change', () => { loop = loopIn.checked; if (rp) rp.setLoop(loop); });

  // Người học tự kéo thanh tua / bấm tua lại, tua tới, phát từ đầu → bỏ giới hạn đoạn cũ.
  // Lệnh tua nội bộ của player.mjs (nhảy tới câu, lặp đoạn) không đi qua các nút này nên không bị tính.
  const manual = () => { if (!rp) return; rp.continuous(); contBtn.hidden = true; if (activeCue) { markCue(null); setStatus(''); } };
  for (const ev of ['input', 'change']) on(player.el, ev, (e) => { if (e.target.matches('.il-seek')) manual(); }, { capture: true });
  on(player.el, 'click', (e) => { const b = e.target.closest('.il-ab'); if (b && !b.classList.contains('il-ab-play') && !b.classList.contains('il-ab-sm')) manual(); }, { capture: true });
  on(audio, 'pause', () => {
    if (disposed || !rp || status.classList.contains('is-err')) return;
    if (activeCue && !loop && audio.currentTime * 1000 >= activeCue.endMs - 30) { contBtn.hidden = false; setStatus(`Đã nghe xong đoạn câu ${activeCue.number}.`); }
    else if (!audio.ended) setStatus('Đã tạm dừng.');
  });
  on(audio, 'play', () => {
    contBtn.hidden = true;
    if (!disposed && rp && /^Đã (tạm dừng|nghe xong)/.test(status.textContent)) setStatus(activeCue ? `Đang nghe câu ${activeCue.number} (${fmtTime(activeCue.startMs / 1000)}–${fmtTime(activeCue.endMs / 1000)})` : 'Đang phát liên tục');
  });

  // ---------- Vẽ lời thoại ----------
  function renderLines(interactive) {
    list.replaceChildren();
    lines.clear();
    for (const s of data.segments) {
      const t = el('span', { class: 'ilr-time' }, fmtTime(s.startMs / 1000));
      const sp = s.speaker ? el('span', { class: 'ilr-spk' }, String(s.speaker)) : null;
      const tx = el('span', { class: 'ilr-text' }, String(s.text));
      const inner = interactive
        ? el('button', { type: 'button', class: 'ilr-line', disabled: true, 'aria-label': `${fmtTime(s.startMs / 1000)}${s.speaker ? ' ' + s.speaker : ''}: phát từ dòng này` }, t, sp, tx)
        : el('div', { class: 'ilr-line is-static' }, t, sp, tx);
      if (interactive) on(inner, 'click', () => playSegment(s.id));
      const li = el('li', { 'data-seg': s.id }, inner);
      lines.set(s.id, li);
      list.append(li);
    }
  }

  function staticOnly(reason) {
    // Đúng bài nhưng không bảo đảm khớp audio: chỉ đọc, ẩn điều khiển tua
    if (rp) { rp.destroy(); rp = null; }
    for (const b of qBtns.values()) b.remove();
    qBtns.clear();
    renderLines(false);
    loopLb.hidden = true; contBtn.hidden = true;
    panel.classList.add('is-static');
    panelMsg.replaceChildren(el('p', { class: 'ie-alert ie-alert-warn' }, `${reason} Lời thoại chỉ hiển thị để đọc, chưa bật nghe lại theo câu cho bài ${meta.id}.`));
    setStatus('');
  }

  function whenAudioReady() {
    if (disposed || !rp) return;
    const d = audio.duration;
    if (!Number.isFinite(d) || Math.abs(d * 1000 - data.audio.durationMs) > DUR_TOL_MS) { staticOnly('Audio tải về có thời lượng khác dữ liệu lời thoại.'); return; }
    ready = true;
    enableBtns(true);
    setStatus('');
  }

  async function load() {
    retryBtn.hidden = true; panelMsg.replaceChildren(); setStatus('Đang tải lời thoại…');
    try {
      const idx = await getJson(new URL('index.json', BASE), ac.signal, 'danh sách lời thoại');
      const row = idx && Array.isArray(idx.lessons) ? idx.lessons.find((x) => x && x.id === meta.id && x.book === meta.book && x.test === meta.test && x.section === meta.section) : null;
      if (!row || !ID_RE.test(row.id) || !safeRel(row.file)) { panelMsg.replaceChildren(el('p', { class: 'ie-muted' }, 'Bài này chưa có lời thoại đồng bộ.')); setStatus(''); return; }
      const d = await getJson(new URL(row.file, new URL('index.json', BASE)), ac.signal, 'lời thoại');
      if (disposed) return;
      const v = validateLesson(d, meta, o.questionNumbers);
      data = d; cues = v.cues;
      note.textContent = d.status === 'pending_listening_review' ? 'Mốc nghe tham khảo. Lời thoại từ bản in, có thể còn lỗi chính tả hoặc tên riêng.' : '';
      const mismatch = audioMatches(d, audio.currentSrc || audio.src, meta.durationSeconds);
      if (mismatch) { staticOnly(mismatch); return; }
      renderLines(true);
      placeButtons();
      if (v.problems.length) panelMsg.replaceChildren(el('p', { class: 'ie-alert ie-alert-warn' }, v.problems.join(' ')));
      const mod = await import(new URL('player.mjs', BASE));
      if (disposed) return;
      rp = mod.reviewPlayer(audio, data, onChange, onError);
      rp.setLoop(loop);
      if (audio.readyState >= 1) whenAudioReady();
      else { setStatus('Đang chờ audio sẵn sàng…'); on(audio, 'loadedmetadata', whenAudioReady, { once: true }); }
      on(audio, 'emptied', () => { if (!disposed) { ready = false; enableBtns(false); } });
      on(audio, 'loadedmetadata', () => { if (!disposed && !ready && rp) whenAudioReady(); });
    } catch (e) {
      if (disposed || (e && e.name === 'AbortError')) return;
      setStatus('');
      panelMsg.replaceChildren(el('p', { class: 'ie-alert ie-alert-warn' }, (e instanceof SyncError ? e.message : 'Không tải được lời thoại.') + ' Kết quả bài làm không bị ảnh hưởng.'));
      retryBtn.hidden = false;
    }
  }
  on(retryBtn, 'click', () => load());

  const api = {
    destroy() {
      if (disposed) return;
      disposed = true;
      ac.abort();                 // hủy fetch và mọi listener của phiên
      if (rp) { rp.destroy(); rp = null; } else { try { audio.pause(); } catch (e) { /* bỏ qua */ } }
      if (current === api) current = null;
    },
  };
  current = api;
  // Rời trang / trang bị ẩn khỏi bộ nhớ đệm: hủy phiên. Quay lại từ bfcache: tải lại trang để dựng phiên mới sạch.
  window.addEventListener('pagehide', api.destroy, { once: true, signal: ac.signal });
  load();
  return api;
}

window.addEventListener('pageshow', (e) => { if (e.persisted && document.querySelector('.ilr-on')) location.reload(); });
