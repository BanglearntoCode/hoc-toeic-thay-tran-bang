// AUDIO ENGINE cho IELTS Listening Full Test: phát tuần tự 4 file audio NGUYÊN BẢN của 4 Section (không ghép vật lý).
// - Mỗi Section một <audio> riêng, tạo khi cần; tải trước Section kế tiếp khi Section hiện tại đã phát được một lúc.
// - Chỉ một nguồn phát tại một thời điểm. Listener gắn một lần cho mỗi phần tử (AbortController), gỡ khi hủy.
// - Không gọi load() trừ khi người học bấm "Thử tải lại"; không đổi currentTime khi giao diện đề cập nhật.
// - Mock Test: tốc độ khóa 1.0x, không tua / nghe lại / tạm dừng chủ động; chỉ chỉnh âm lượng.
//   Khi trình duyệt chặn phát, mất mạng, audio dừng ngoài ý muốn → hiện nút "Tiếp tục nghe" và giữ nguyên vị trí:
//   thời gian thi tính theo VỊ TRÍ AUDIO nên học sinh không mất thời gian oan.
import { el } from '../../../js/ui.js';
import { svgIcon, fmtTime } from '../audio-player.js';

const rateLabel = (r) => (Number.isInteger(r) ? r.toFixed(1) : String(r)) + 'x';

/**
 * @param {object} o
 *  sources: [{ section:1..4, url, duration }]  (duration từ index.json – thời lượng thật)
 *  mode: 'practice' | 'mock'
 *  startSection, startTime, rate, volume, muted
 *  rates: tốc độ cho Practice
 *  seekStep
 *  onSection(section)            Section đang phát thay đổi
 *  onTick({section,time,duration,elapsed,total,playing})   ~4 lần/giây khi đang phát (để vẽ header)
 *  onProgress(state)             khi nên lưu (được gọi thưa, theo throttleMs, và khi dừng/chuyển Section)
 *  onAllEnded()                  audio Section cuối đã phát hết
 *  onVolume({volume,muted}), onRate(rate)
 *  throttleMs
 */
export function createSequencer(o) {
  const mock = o.mode === 'mock';
  const srcs = o.sources.slice().sort((a, b) => a.section - b.section);
  const last = srcs[srcs.length - 1].section;
  const durOf = (s) => { const x = srcs.find((v) => v.section === s); return x ? x.duration : 0; };
  const offsetOf = (s) => srcs.filter((v) => v.section < s).reduce((a, v) => a + v.duration, 0);
  const total = srcs.reduce((a, v) => a + v.duration, 0);
  let rates = mock ? [1] : (o.rates || [0.75, 1, 1.25]);
  let rate = mock ? 1 : (rates.includes(Number(o.rate)) ? Number(o.rate) : 1);
  let volume = Number.isFinite(o.volume) ? Math.max(0, Math.min(1, o.volume)) : 1;
  let muted = !!o.muted;
  let section = srcs.some((v) => v.section === o.startSection) ? o.startSection : srcs[0].section;
  let pendingSeek = Math.max(0, Number(o.startTime) || 0);
  let finished = false, destroyed = false, wantPlay = false, internalPause = false;
  let lastSave = 0, lastTick = 0, dragging = false;
  const players = new Map();   // section → { audio, ac }

  // ---------- Giao diện ----------
  const playBtn = el('button', { type: 'button', class: 'il-ab il-ab-play', 'aria-label': 'Phát audio' }, svgIcon('play'));
  const step = o.seekStep || 5;
  const backBtn = el('button', { type: 'button', class: 'il-ab', 'aria-label': `Tua lại ${step} giây`, title: `Tua lại ${step} giây` }, svgIcon('back5'), el('span', { class: 'il-ab-n', 'aria-hidden': 'true' }, String(step)));
  const fwdBtn = el('button', { type: 'button', class: 'il-ab', 'aria-label': `Tua tới ${step} giây`, title: `Tua tới ${step} giây` }, svgIcon('fwd5'), el('span', { class: 'il-ab-n', 'aria-hidden': 'true' }, String(step)));
  const restartBtn = el('button', { type: 'button', class: 'il-ab', 'aria-label': 'Nghe lại Section này từ đầu', title: 'Nghe lại Section này từ đầu' }, svgIcon('restart'));
  const seek = el('input', { type: 'range', class: 'il-seek', min: 0, max: Math.max(1, Math.round(durOf(section))), step: 0.1, value: 0, 'aria-label': 'Vị trí audio trong Section' });
  const secLb = el('span', { class: 'lf-seq-sec' });
  const cur = el('span', { class: 'il-time-cur' }, '00:00');
  const tot = el('span', { class: 'il-time-tot' }, fmtTime(durOf(section)));
  const muteBtn = el('button', { type: 'button', class: 'il-ab il-ab-sm', 'aria-label': 'Tắt tiếng', 'aria-pressed': 'false', title: 'Bật/tắt âm thanh' }, svgIcon('vol'));
  const vol = el('input', { type: 'range', class: 'il-vol', min: 0, max: 1, step: 0.05, value: volume, 'aria-label': 'Âm lượng' });
  const speed = el('select', { class: 'il-speed', 'aria-label': 'Tốc độ phát', title: 'Tốc độ phát' }, rates.map((r) => el('option', { value: String(r), selected: r === rate }, rateLabel(r))));
  const secBtns = new Map(srcs.map((v) => [v.section, el('button', { type: 'button', class: 'lf-seq-pick', 'data-s': v.section, 'aria-pressed': 'false', title: `Phát audio Section ${v.section}` }, 'S' + v.section)]));
  const secPick = el('div', { class: 'lf-seq-picks', role: 'group', 'aria-label': 'Chọn audio Section' }, el('span', { class: 'lf-seq-picks-lb' }, 'Audio:'), [...secBtns.values()]);
  const status = el('p', { class: 'il-audio-status', role: 'status', 'aria-live': 'polite' });
  const contBtn = el('button', { type: 'button', class: 'btn btn-sm lf-seq-cont', hidden: true }, svgIcon('play'), ' Tiếp tục nghe');
  const retryBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline il-audio-retry', hidden: true }, svgIcon('retry'), 'Thử tải lại audio');
  const lockNote = mock ? el('span', { class: 'lf-seq-lock' }, 'Thi thử: audio phát liên tục, tốc độ 1.0x') : null;

  const root = el('section', { class: 'il-player lf-seq' + (mock ? ' is-mock' : ''), 'aria-label': 'Trình phát audio Full Test' },
    el('div', { class: 'il-player-main' },
      el('div', { class: 'il-player-btns' }, mock ? null : restartBtn, mock ? null : backBtn, mock ? null : playBtn, mock ? null : fwdBtn,
        mock ? el('span', { class: 'lf-seq-live', 'aria-hidden': 'true' }, el('i', {}), 'LIVE') : null),
      el('div', { class: 'il-player-track' }, secLb, seek, el('div', { class: 'il-player-times' }, cur, el('span', { 'aria-hidden': 'true' }, ' / '), tot)),
      el('div', { class: 'il-player-side' }, mock ? lockNote : srcs.length > 1 ? secPick : null, muteBtn, vol, mock ? null : speed)),
    el('div', { class: 'il-player-msg' }, status, contBtn, retryBtn));
  if (mock) { seek.disabled = true; seek.tabIndex = -1; seek.setAttribute('aria-readonly', 'true'); }

  const setStatus = (msg, kind) => {
    status.textContent = msg || '';
    status.classList.toggle('is-err', kind === 'err');
    retryBtn.hidden = kind !== 'err';
  };

  // ---------- Phần tử audio ----------
  function player(s) {
    if (players.has(s)) return players.get(s);
    const v = srcs.find((x) => x.section === s);
    const audio = el('audio', { preload: 'metadata', class: 'il-audio-el', 'data-section': s });
    const ac = new AbortController();
    const on = (ev, fn) => audio.addEventListener(ev, fn, { signal: ac.signal });
    audio.volume = volume; audio.muted = muted;
    audio.playbackRate = rate; audio.defaultPlaybackRate = rate;
    try { audio.preservesPitch = true; } catch (e) { /* bỏ qua */ }
    on('loadedmetadata', () => { if (s === section) { applySeek(); syncTime(); } });
    on('canplay', () => { if (s === section && /Đang tải/.test(status.textContent)) setStatus(''); });
    on('playing', () => { if (s === section) { setStatus(''); contBtn.hidden = true; } syncPlay(); });
    on('play', () => { syncPlay(); });
    on('pause', () => {
      syncPlay();
      if (s !== section || internalPause || audio.ended || finished || destroyed) return;
      save(true);
      // Mock: tạm dừng không do học sinh (tai nghe rút ra, hệ thống, mất mạng…) → giữ vị trí, mời nghe tiếp
      if (mock && wantPlay) { contBtn.hidden = false; setStatus('Audio đang dừng. Bấm "Tiếp tục nghe" để nghe tiếp từ đúng vị trí, thời gian không bị trừ.'); }
    });
    on('timeupdate', () => {
      if (s !== section) return;
      syncTime();
      const now = performance.now();
      if (now - lastTick > 240) { lastTick = now; tick(); }
      if (!audio.paused && now - lastSave > (o.throttleMs || 1500)) save();
      // Tải trước Section kế tiếp khi đã phát được 30 giây
      if (audio.currentTime > 30) preloadNext();
    });
    on('waiting', () => { if (s === section && !audio.paused) setStatus('Đang tải audio… (thời gian làm bài không bị trừ)'); });
    on('stalled', () => { if (s === section && !audio.paused && audio.readyState < 3) setStatus('Mạng chậm, đang chờ audio… (thời gian làm bài không bị trừ)'); });
    on('ratechange', () => { if (mock && audio.playbackRate !== 1) { audio.playbackRate = 1; audio.defaultPlaybackRate = 1; } });
    on('ended', () => { if (s === section) advance(); });
    on('error', () => {
      if (destroyed || s !== section) return;
      const code = audio.error && audio.error.code;
      const why = code === 4 ? 'Không mở được file audio.' : code === 2 ? 'Lỗi mạng khi tải audio.' : 'Không tải được audio.';
      setStatus(`${why} Bài làm và vị trí nghe vẫn được giữ. Em kiểm tra kết nối rồi bấm "Thử tải lại audio".`, 'err');
      contBtn.hidden = true;
      syncPlay();
    });
    audio.src = String(v.url);
    root.append(audio);
    const p = { audio, ac };
    players.set(s, p);
    return p;
  }
  const cur$ = () => player(section).audio;
  function preloadNext() {
    const nx = srcs.find((v) => v.section > section);
    if (!nx) return;
    const p = player(nx.section);
    if (p.audio.preload !== 'auto') p.audio.preload = 'auto';
  }
  function dropOld() {
    for (const [s, p] of players) {
      if (s === section || s === section + 1) continue;
      p.ac.abort();
      try { p.audio.pause(); p.audio.removeAttribute('src'); p.audio.load(); } catch (e) { /* bỏ qua */ }
      p.audio.remove();
      players.delete(s);
    }
  }
  function applySeek() {
    const a = cur$();
    if (pendingSeek > 0 && a.readyState >= 1) {
      const d = a.duration;
      a.currentTime = Number.isFinite(d) ? Math.min(pendingSeek, Math.max(0, d - 0.25)) : pendingSeek;
      pendingSeek = 0;
    }
  }
  const timeNow = () => { const a = players.has(section) ? players.get(section).audio : null; return a && a.readyState >= 1 ? a.currentTime : pendingSeek; };

  // ---------- Hiển thị ----------
  function syncPlay() {
    const a = players.has(section) ? players.get(section).audio : null;
    const playing = !!a && !a.paused && !a.ended;
    playBtn.replaceChildren(svgIcon(playing ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', playing ? 'Tạm dừng audio' : 'Phát audio');
    root.classList.toggle('is-playing', playing);
  }
  function syncTime() {
    if (dragging) return;
    const t = timeNow(), d = durOf(section);
    cur.textContent = fmtTime(t);
    seek.value = String(t);
    seek.setAttribute('aria-valuetext', `${fmtTime(t)} trên ${fmtTime(d)}`);
  }
  function syncSection() {
    secLb.textContent = finished ? 'Đã phát hết' : `Section ${section}`;
    seek.max = String(Math.max(1, durOf(section)));
    tot.textContent = fmtTime(durOf(section));
    for (const [s, b] of secBtns) { b.setAttribute('aria-pressed', String(s === section)); b.classList.toggle('is-on', s === section); }
    syncTime();
  }
  function snapshot() {
    const a = players.has(section) ? players.get(section).audio : null;
    const t = timeNow();
    return { section, time: Math.round(t * 10) / 10, duration: durOf(section), elapsed: finished ? total : offsetOf(section) + t, total, playing: !!a && !a.paused && !a.ended, finished, rate };
  }
  const tick = () => { o.onTick && o.onTick(snapshot()); };
  function save(force) { lastSave = performance.now(); o.onProgress && o.onProgress(snapshot(), !!force); }

  // ---------- Điều khiển ----------
  async function playCurrent() {
    if (destroyed || finished) return false;
    const a = cur$();
    for (const [s, p] of players) if (s !== section && !p.audio.paused) { internalPause = true; p.audio.pause(); internalPause = false; }
    applySeek();
    a.playbackRate = rate;
    wantPlay = true;
    try {
      await a.play();
      contBtn.hidden = true;
      return true;
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
      // Trình duyệt chặn tự phát (chuyển Section, khôi phục sau tải lại…): KHÔNG bỏ qua Section, chờ học sinh bấm.
      contBtn.hidden = false;
      setStatus(e && e.name === 'NotAllowedError'
        ? `Trình duyệt chưa cho tự phát audio Section ${section}. Bấm "Tiếp tục nghe" để nghe tiếp (thời gian không bị trừ).`
        : 'Chưa phát được audio. Bấm "Tiếp tục nghe" hoặc "Thử tải lại audio".');
      syncPlay();
      return false;
    }
  }
  function pauseCurrent() {
    wantPlay = false;
    const a = players.has(section) ? players.get(section).audio : null;
    if (a && !a.paused) a.pause();
  }
  async function advance() {
    save(true);
    if (section >= last) {
      finished = true; wantPlay = false;
      syncSection(); syncPlay(); tick(); save(true);
      setStatus(mock ? '' : 'Đã phát hết 4 Section. Em có thể nghe lại hoặc kiểm tra đáp án rồi nộp bài.');
      o.onAllEnded && o.onAllEnded();
      return;
    }
    const nx = srcs.find((v) => v.section > section).section;
    switchTo(nx, 0);
    await playCurrent();
  }
  function switchTo(s, t) {
    if (s === section) { pendingSeek = Math.max(0, t || 0); applySeek(); syncTime(); return; }
    const old = players.get(section);
    if (old && !old.audio.paused) { internalPause = true; old.audio.pause(); internalPause = false; }
    section = s; finished = false;
    pendingSeek = Math.max(0, t || 0);
    const a = cur$();
    a.preload = 'auto';
    applySeek();
    dropOld();
    syncSection(); syncPlay(); tick();
    o.onSection && o.onSection(section);
    save(true);
  }
  const seekTo = (t) => {
    if (mock) return;
    const a = cur$();
    t = Math.max(0, Math.min(durOf(section), t));
    if (a.readyState >= 1) a.currentTime = t; else pendingSeek = t;
    syncTime(); save(true);
  };

  if (!mock) {
    playBtn.addEventListener('click', () => {
      const a = players.has(section) ? players.get(section).audio : null;
      if (a && !a.paused && !a.ended) { pauseCurrent(); return; }
      if (finished) { finished = false; switchTo(srcs[0].section, 0); syncSection(); }
      playCurrent();
    });
    backBtn.addEventListener('click', () => seekTo(timeNow() - step));
    fwdBtn.addEventListener('click', () => seekTo(timeNow() + step));
    restartBtn.addEventListener('click', () => seekTo(0));
    seek.addEventListener('input', () => { dragging = true; cur.textContent = fmtTime(Number(seek.value)); });
    seek.addEventListener('change', () => { dragging = false; seekTo(Number(seek.value)); });
    speed.addEventListener('change', () => {
      const r = Number(speed.value); if (!rates.includes(r)) return;
      rate = r;
      for (const p of players.values()) { p.audio.playbackRate = r; p.audio.defaultPlaybackRate = r; }
      o.onRate && o.onRate(r); save(true);
    });
    for (const [s, b] of secBtns) b.addEventListener('click', () => {
      const wasPlaying = players.has(section) && !players.get(section).audio.paused;
      switchTo(s, 0);
      if (wasPlaying) playCurrent();
    });
  }
  muteBtn.addEventListener('click', () => { muted = !muted; for (const p of players.values()) p.audio.muted = muted; syncVol(); o.onVolume && o.onVolume({ volume, muted }); });
  vol.addEventListener('input', () => {
    volume = Number(vol.value); if (muted && volume > 0) muted = false;
    for (const p of players.values()) { p.audio.volume = volume; p.audio.muted = muted; }
    syncVol(); o.onVolume && o.onVolume({ volume, muted });
  });
  function syncVol() {
    muteBtn.replaceChildren(svgIcon(muted || volume === 0 ? 'mute' : 'vol'));
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? 'Bật âm thanh' : 'Tắt tiếng');
  }
  contBtn.addEventListener('click', () => { setStatus(''); playCurrent(); });
  retryBtn.addEventListener('click', () => {
    const a = cur$();
    pendingSeek = a.readyState >= 1 ? a.currentTime : pendingSeek;
    setStatus('Đang tải lại audio…');
    const resume = wantPlay;
    a.load();   // chỉ khi học sinh bấm thử lại
    if (resume) a.addEventListener('loadedmetadata', () => { playCurrent(); }, { once: true });
  });

  player(section);
  syncSection(); syncVol(); syncPlay();

  return {
    el: root,
    get section() { return section; },
    /** Phần tử audio của Section đang chọn (để gắn chữa bài / lặp A–B). */
    get audio() { return player(section).audio; },
    get finished() { return finished; },
    get total() { return total; },
    durationOf: durOf,
    offsetOf,
    state: snapshot,
    /** Bắt đầu / tiếp tục phát (cần thao tác của người học lần đầu). */
    play: playCurrent,
    pause() { if (!mock) pauseCurrent(); },
    /** Dừng hẳn (nộp bài / hết giờ) – dùng cho cả Mock. */
    stop() { wantPlay = false; for (const p of players.values()) { internalPause = true; try { p.audio.pause(); } catch (e) { /* bỏ qua */ } internalPause = false; } syncPlay(); },
    /** Practice: chọn Section để nghe (không tự phát nếu đang dừng). */
    select(s, t = 0) { if (!mock) switchTo(s, t); },
    markFinished() { finished = true; wantPlay = false; syncSection(); syncPlay(); },
    destroy() {
      destroyed = true;
      for (const p of players.values()) { p.ac.abort(); try { p.audio.pause(); p.audio.removeAttribute('src'); p.audio.load(); } catch (e) { /* bỏ qua */ } }
      players.clear();
    },
  };
}
