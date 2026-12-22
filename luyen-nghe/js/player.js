// Thanh audio gọn, dính đáy màn hình. Chỉ một player trên trang; không tự phát; chỉ tải audio của bài đang mở.
// destroy(): dừng phát, gỡ mọi listener (AbortController), bỏ src để trình duyệt ngừng tải.
import { LN_CONFIG as CFG } from './config.js?v=20261220u';
import { el, icon, mmss } from './dom.js?v=20261222r';

let active = null;
export function stopActivePlayer() { if (active) active.destroy(); }

/**
 * @param {object} o src, title, durationHint, startTime, playCount, onChange(state)
 */
export function createPlayer(o) {
  stopActivePlayer();
  const ac = new AbortController();
  const on = (t, ev, fn, extra) => t.addEventListener(ev, fn, { ...extra, signal: ac.signal });
  const audio = new Audio();
  audio.preload = 'metadata';
  let plays = Math.max(0, Number(o.playCount) || 0);
  let pendingSeek = Math.max(0, Number(o.startTime) || 0);
  let loopA = null, loopB = null, ended = false, destroyed = false, startedOnce = false;
  // Nghe lại một đoạn (segment): phát từ start tới end rồi dừng. Một đoạn tại một thời điểm.
  let seg = null; // { start, end, timer, onEnd }

  const playBtn = el('button', { type: 'button', class: 'ln-pb ln-pb-main', 'aria-label': 'Phát' }, icon('play'));
  const backBtn = el('button', { type: 'button', class: 'ln-pb', 'aria-label': `Lùi ${CFG.SEEK_STEP} giây`, title: `Lùi ${CFG.SEEK_STEP} giây` }, icon('rew'), el('span', { class: 'ln-pb-n', 'aria-hidden': 'true' }, CFG.SEEK_STEP));
  const fwdBtn = el('button', { type: 'button', class: 'ln-pb', 'aria-label': `Tới ${CFG.SEEK_STEP} giây`, title: `Tới ${CFG.SEEK_STEP} giây` }, icon('fwd'), el('span', { class: 'ln-pb-n', 'aria-hidden': 'true' }, CFG.SEEK_STEP));
  const seek = el('input', { type: 'range', class: 'ln-seek', min: 0, max: Math.max(1, Math.round(o.durationHint || 0)), step: 0.1, value: 0, 'aria-label': 'Vị trí audio' });
  const time = el('span', { class: 'ln-ptime', 'aria-live': 'off' }, mmss(pendingSeek) + ' / ' + mmss(o.durationHint));
  const speed = el('select', { class: 'ln-speed', 'aria-label': 'Tốc độ phát' }, CFG.RATES.map((r) => el('option', { value: String(r), selected: r === 1 }, r + 'x')));
  const aBtn = el('button', { type: 'button', class: 'ln-pb ln-pb-txt', 'aria-label': 'Đặt điểm A (bắt đầu đoạn lặp)', title: 'Đặt điểm A' }, 'A');
  const bBtn = el('button', { type: 'button', class: 'ln-pb ln-pb-txt', 'aria-label': 'Đặt điểm B (kết thúc đoạn lặp)', title: 'Đặt điểm B' }, 'B');
  const clrBtn = el('button', { type: 'button', class: 'ln-pb ln-pb-txt', 'aria-label': 'Xóa điểm lặp', title: 'Xóa điểm lặp', disabled: true }, icon('x'));
  const abGroup = el('span', { class: 'ln-ab-group', role: 'group', 'aria-label': 'Lặp đoạn A–B', hidden: !o.showAB }, aBtn, bBtn, clrBtn);
  const abBtn = el('button', { type: 'button', class: 'ln-pb ln-pb-txt ln-ab-toggle', 'aria-expanded': String(!!o.showAB), title: 'Tự chọn đoạn A–B để nghe lặp lại', hidden: !!o.showAB }, 'Lặp A–B');
  const loopInfo = el('span', { class: 'ln-loop-info' });
  const playsInfo = el('span', { class: 'ln-plays', title: 'Số lượt nghe' }, icon('headphones'), el('span', {}, plays));
  const status = el('p', { class: 'ln-pstatus', role: 'status' });
  const retryBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline', hidden: true }, icon('retry'), ' Thử tải lại audio');

  const root = el('section', { class: 'ln-player', 'aria-label': 'Trình phát audio' + (o.title ? ': ' + o.title : '') },
    el('div', { class: 'ln-prow' }, backBtn, playBtn, fwdBtn, seek, time),
    el('div', { class: 'ln-prow ln-prow2' }, speed, abBtn, abGroup, loopInfo, playsInfo),
    status, retryBtn);

  const state = () => ({ currentTime: audio.currentTime || pendingSeek, playCount: plays, duration: audio.duration || o.durationHint || 0 });
  const emit = () => { try { o.onChange && o.onChange(state()); } catch (e) { /* bỏ qua */ } };
  const setStatus = (t, err) => { status.textContent = t || ''; status.classList.toggle('is-error', !!err); retryBtn.hidden = !err; };
  const fmtLoop = () => {
    loopInfo.textContent = loopA == null ? '' : 'Lặp ' + mmss(loopA) + (loopB == null ? ' → …' : ' → ' + mmss(loopB));
    clrBtn.disabled = loopA == null && loopB == null;
    aBtn.setAttribute('aria-pressed', String(loopA != null)); bBtn.setAttribute('aria-pressed', String(loopB != null));
  };
  const updTime = () => {
    const d = Number.isFinite(audio.duration) ? audio.duration : (o.durationHint || 0);
    seek.max = String(Math.max(1, d)); seek.value = String(audio.currentTime || 0);
    time.textContent = mmss(audio.currentTime || 0) + ' / ' + mmss(d);
  };
  function cancelSegment() {
    if (!seg) return;
    const s0 = seg; seg = null;
    clearInterval(s0.timer);
    if (!status.classList.contains('is-error')) setStatus('');
    try { s0.onEnd && s0.onEnd(); } catch (e) { /* bỏ qua */ }
  }
  function clearLoop() { if (loopA == null && loopB == null) return; loopA = loopB = null; fmtLoop(); if (o.onLoopClear) o.onLoopClear(); }
  const setPlaying = (p) => { playBtn.replaceChildren(icon(p ? 'pause' : 'play')); playBtn.setAttribute('aria-label', p ? 'Tạm dừng' : 'Phát'); };

  function load() {
    setStatus('');
    audio.src = o.src;
    audio.load();
  }
  on(audio, 'loadedmetadata', () => {
    if (pendingSeek && pendingSeek < (audio.duration || Infinity)) { audio.currentTime = pendingSeek; }
    pendingSeek = 0; updTime();
  });
  on(audio, 'timeupdate', () => {
    if (seg && audio.currentTime >= seg.end) { audio.pause(); cancelSegment(); }
    if (loopA != null && loopB != null && audio.currentTime >= loopB) audio.currentTime = loopA;
    updTime();
  });
  on(audio, 'play', () => {
    if (!startedOnce || ended || audio.currentTime < 0.3) { plays += 1; playsInfo.lastChild.textContent = plays; }
    startedOnce = true; ended = false; setPlaying(true); emit();
  });
  on(audio, 'pause', () => { setPlaying(false); if (seg && audio.currentTime < seg.end - 0.15) cancelSegment(); emit(); });
  on(audio, 'ended', () => { ended = true; setPlaying(false); cancelSegment(); emit(); });
  on(audio, 'waiting', () => setStatus('Đang tải audio…'));
  on(audio, 'playing', () => setStatus(seg ? 'Đang nghe lại đoạn ' + mmss(seg.start) + ' – ' + mmss(seg.end) : ''));
  on(audio, 'error', () => {
    if (destroyed || !audio.getAttribute('src')) return;
    pendingSeek = audio.currentTime || pendingSeek;
    setPlaying(false); cancelSegment();
    setStatus('Không tải được audio (mất mạng hoặc thiếu tệp). Bài làm của em vẫn được giữ.', true);
  });
  on(playBtn, 'click', () => {
    if (!audio.getAttribute('src')) load();
    if (audio.paused) {
      if (ended) audio.currentTime = loopA != null ? loopA : 0;
      audio.playbackRate = Number(speed.value) || 1;
      const pr = audio.play(); if (pr && pr.catch) pr.catch(() => {});
    } else audio.pause();
  });
  const jump = (d) => { cancelSegment(); if (!audio.getAttribute('src')) return; audio.currentTime = Math.min(Math.max(0, (audio.currentTime || 0) + d), audio.duration || Infinity); updTime(); };
  on(backBtn, 'click', () => jump(-CFG.SEEK_STEP));
  on(fwdBtn, 'click', () => jump(CFG.SEEK_STEP));
  on(seek, 'input', () => { cancelSegment(); if (!audio.getAttribute('src')) { load(); pendingSeek = Number(seek.value); return; } audio.currentTime = Number(seek.value); });
  on(speed, 'change', () => { audio.playbackRate = Number(speed.value) || 1; });
  on(aBtn, 'click', () => { cancelSegment(); loopA = audio.currentTime || 0; if (loopB != null && loopB <= loopA + 0.5) loopB = null; fmtLoop(); });
  on(bBtn, 'click', () => {
    const t = audio.currentTime || 0;
    if (loopA == null) { setStatus('Đặt điểm A trước rồi mới đặt điểm B.'); return; }
    if (t <= loopA + 0.5) { setStatus('Điểm B phải sau điểm A.'); return; }
    loopB = t; setStatus(''); fmtLoop();
    if (!audio.paused) audio.currentTime = loopA;
  });
  on(clrBtn, 'click', clearLoop);
  on(abBtn, 'click', () => { abGroup.hidden = !abGroup.hidden; abBtn.setAttribute('aria-expanded', String(!abGroup.hidden)); });
  on(retryBtn, 'click', () => { load(); });
  on(document, 'visibilitychange', () => { if (document.hidden) emit(); });

  // Không tải audio cho tới khi cần: chỉ đặt src (preload=metadata) cho bài đang mở.
  load();
  fmtLoop();
  /** Tua tới t rồi phát; chờ metadata nếu audio chưa sẵn sàng. */
  let atSeq = 0;
  function playAt(t) {
    const seq = ++atSeq;
    ended = false;
    if (!audio.getAttribute('src') || audio.error) load();
    const go = () => { if (destroyed || seq !== atSeq) return; audio.currentTime = t; audio.playbackRate = Number(speed.value) || 1; const pr = audio.play(); if (pr && pr.catch) pr.catch(() => {}); };
    if (audio.readyState >= 1) go(); else on(audio, 'loadedmetadata', go, { once: true });
  }
  const api = {
    el: root,
    state,
    pause() { audio.pause(); },
    /**
     * Nghe lại một đoạn: dừng đoạn/vòng lặp cũ, tua tới start, phát và tự dừng tại end (giây, tính từ đầu MP3).
     * Mốc là ước lượng, không phải ranh giới chính xác từng từ. onEnd được gọi khi đoạn kết thúc hoặc bị hủy
     * (người học tua, đổi đoạn, thoát bài).
     */
    playSegment(start, end, onEnd) {
      if (destroyed) return;
      start = Math.max(0, Number(start) || 0); end = Number(end);
      if (!(end > start)) return;
      cancelSegment();
      clearLoop();
      if (!audio.getAttribute('src')) load();
      const go = () => {
        try { audio.currentTime = start; } catch (e) { /* bỏ qua */ }
        audio.playbackRate = Number(speed.value) || 1;
        const pr = audio.play(); if (pr && pr.catch) pr.catch(() => { cancelSegment(); });
      };
      seg = { start, end, onEnd, timer: setInterval(() => { if (seg && !audio.paused && audio.currentTime >= seg.end) { audio.pause(); cancelSegment(); } }, 80) };
      ended = false; atSeq += 1;
      setStatus('Đang nghe lại đoạn ' + mmss(start) + ' – ' + mmss(end));
      if (audio.readyState >= 1) go(); else on(audio, 'loadedmetadata', () => { if (seg && seg.start === start) go(); }, { once: true });
    },
    cancelSegment() { cancelSegment(); },
    /** Lặp một đoạn liên tục bằng chính vòng lặp A–B của trình phát (không tạo audio thứ hai). Tốc độ đang chọn được giữ. */
    loopSegment(start, end) {
      if (destroyed || !(end > start)) return;
      cancelSegment(); clearLoop();
      loopA = Math.max(0, start); loopB = end; abGroup.hidden = false; abBtn.setAttribute('aria-expanded', 'true'); fmtLoop();
      playAt(loopA);
    },
    /** Dừng phát và bỏ đoạn / vòng lặp cũ (khi đổi câu). Không đụng tốc độ. */
    reset() { atSeq += 1; audio.pause(); cancelSegment(); clearLoop(); },
    playAll() { cancelSegment(); clearLoop(); playAt(0); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelSegment();
      try { audio.pause(); } catch (e) { /* bỏ qua */ }
      emit();
      ac.abort();
      audio.removeAttribute('src'); try { audio.load(); } catch (e) { /* bỏ qua */ }
      root.remove();
      if (active === api) active = null;
    },
  };
  active = api;
  return api;
}
