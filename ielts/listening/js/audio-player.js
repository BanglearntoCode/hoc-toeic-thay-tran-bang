// Trình phát audio cho IELTS Listening: một <audio preload="metadata"> duy nhất trên trang.
// Không tự phát; không reset khi giao diện đề cập nhật (player nằm ngoài vùng đề và không bị vẽ lại).
import { el } from '../../js/ui.js';
import { LISTENING_CONFIG as CFG } from './config.js';
import { prefs, setPref } from './progress-storage.js';

const SVG = {
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  back5: 'M11 7L6 12l5 5M18 7l-5 5 5 5',
  fwd5: 'M13 7l5 5-5 5M6 7l5 5-5 5',
  restart: 'M4 4v6h6M4.6 15a8 8 0 1 0 1.9-8.3L4 10',
  vol: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6',
  retry: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
};
export function svgIcon(name, cls = 'il-ico') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', SVG[name] || ''); s.append(p);
  return s;
}
export const fmtTime = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0');
};
const rateLabel = (r) => (Number.isInteger(r) ? r.toFixed(1) : String(r)) + 'x';

let active = null;   // chỉ một player hoạt động trên trang

/**
 * @param {object} o
 *  src (URL), durationHint (giây, từ index.json), startTime, rate, title
 *  onPlay(), onPause(state), onProgress(state) (gọi ~5 giây/lần khi đang phát), onRateChange(state)
 */
export function createAudioPlayer(o) {
  if (active) active.destroy();
  const store = prefs();
  const rates = CFG.AUDIO_RATES;
  const audio = el('audio', { preload: 'metadata', class: 'il-audio-el' });
  let pendingSeek = Math.max(0, Number(o.startTime) || 0);
  let rate = rates.includes(Number(o.rate)) ? Number(o.rate) : 1;
  let destroyed = false, lastProgress = 0, dragging = false;

  const playBtn = el('button', { type: 'button', class: 'il-ab il-ab-play', 'aria-label': 'Phát audio' }, svgIcon('play'));
  const backBtn = el('button', { type: 'button', class: 'il-ab', 'aria-label': `Tua lại ${CFG.AUDIO_SEEK_STEP} giây`, title: `Tua lại ${CFG.AUDIO_SEEK_STEP} giây` }, svgIcon('back5'), el('span', { class: 'il-ab-n', 'aria-hidden': 'true' }, String(CFG.AUDIO_SEEK_STEP)));
  const fwdBtn = el('button', { type: 'button', class: 'il-ab', 'aria-label': `Tua tới ${CFG.AUDIO_SEEK_STEP} giây`, title: `Tua tới ${CFG.AUDIO_SEEK_STEP} giây` }, svgIcon('fwd5'), el('span', { class: 'il-ab-n', 'aria-hidden': 'true' }, String(CFG.AUDIO_SEEK_STEP)));
  const restartBtn = el('button', { type: 'button', class: 'il-ab', 'aria-label': 'Phát lại từ đầu', title: 'Phát lại từ đầu' }, svgIcon('restart'));
  const seek = el('input', { type: 'range', class: 'il-seek', min: 0, max: Math.max(1, Math.round(o.durationHint || 0)), step: 0.1, value: 0, 'aria-label': 'Vị trí audio' });
  const cur = el('span', { class: 'il-time-cur' }, fmtTime(pendingSeek));
  const tot = el('span', { class: 'il-time-tot' }, fmtTime(o.durationHint || 0));
  const muteBtn = el('button', { type: 'button', class: 'il-ab il-ab-sm', 'aria-label': 'Tắt tiếng', 'aria-pressed': 'false', title: 'Bật/tắt âm thanh' }, svgIcon('vol'));
  const vol = el('input', { type: 'range', class: 'il-vol', min: 0, max: 1, step: 0.05, value: Number.isFinite(store.volume) ? store.volume : 1, 'aria-label': 'Âm lượng' });
  const speed = el('select', { class: 'il-speed', 'aria-label': 'Tốc độ phát', title: 'Tốc độ phát' },
    rates.map((r) => el('option', { value: String(r), selected: r === rate }, rateLabel(r))));
  const status = el('p', { class: 'il-audio-status', role: 'status', 'aria-live': 'polite' });
  const retryBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline il-audio-retry', hidden: true }, svgIcon('retry'), 'Thử tải lại audio');

  const root = el('section', { class: 'il-player', 'aria-label': 'Trình phát audio' + (o.title ? ': ' + o.title : '') },
    el('div', { class: 'il-player-main' },
      el('div', { class: 'il-player-btns' }, restartBtn, backBtn, playBtn, fwdBtn),
      el('div', { class: 'il-player-track' }, seek, el('div', { class: 'il-player-times' }, cur, el('span', { 'aria-hidden': 'true' }, ' / '), tot)),
      el('div', { class: 'il-player-side' }, muteBtn, vol, speed)),
    el('div', { class: 'il-player-msg' }, status, retryBtn), audio);

  const state = () => ({ time: audio.currentTime || pendingSeek || 0, rate, playing: !audio.paused, duration: audio.duration });
  const setStatus = (msg, isErr) => { status.textContent = msg || ''; status.classList.toggle('is-err', !!isErr); retryBtn.hidden = !isErr; };
  const syncPlay = () => {
    const playing = !audio.paused && !audio.ended;
    playBtn.replaceChildren(svgIcon(playing ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', playing ? 'Tạm dừng audio' : 'Phát audio');
    root.classList.toggle('is-playing', playing);
  };
  const syncTime = () => {
    if (dragging) return;
    const t = audio.currentTime || 0;
    cur.textContent = fmtTime(t);
    seek.value = String(t);
    seek.setAttribute('aria-valuetext', `${fmtTime(t)} trên ${fmtTime(audio.duration || o.durationHint || 0)}`);
  };
  const syncVol = () => {
    muteBtn.replaceChildren(svgIcon(audio.muted || audio.volume === 0 ? 'mute' : 'vol'));
    muteBtn.setAttribute('aria-pressed', audio.muted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', audio.muted ? 'Bật âm thanh' : 'Tắt tiếng');
  };
  const applySeek = () => {
    if (pendingSeek > 0 && audio.readyState >= 1) {
      const d = audio.duration;
      audio.currentTime = Number.isFinite(d) ? Math.min(pendingSeek, Math.max(0, d - 0.5)) : pendingSeek;
      pendingSeek = 0;
      syncTime();
    }
  };
  const seekTo = (t) => {
    const d = Number.isFinite(audio.duration) ? audio.duration : Number(seek.max);
    t = Math.max(0, Math.min(d || 0, t));
    if (audio.readyState >= 1) { audio.currentTime = t; syncTime(); }
    else { pendingSeek = t; cur.textContent = fmtTime(t); seek.value = String(t); }
  };

  audio.volume = Number(vol.value);
  audio.muted = !!store.muted;
  audio.src = String(o.src);
  audio.playbackRate = rate;
  audio.defaultPlaybackRate = rate;
  try { audio.preservesPitch = true; } catch (e) { /* bỏ qua */ }

  audio.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(audio.duration)) { seek.max = String(audio.duration); tot.textContent = fmtTime(audio.duration); }
    audio.playbackRate = rate;
    applySeek();
    setStatus('');
  });
  audio.addEventListener('timeupdate', () => {
    syncTime();
    const t = performance.now();
    if (!audio.paused && t - lastProgress > 5000) { lastProgress = t; o.onProgress && o.onProgress(state()); }
  });
  audio.addEventListener('play', () => { syncPlay(); o.onPlay && o.onPlay(state()); });
  audio.addEventListener('pause', () => { syncPlay(); o.onPause && o.onPause(state()); });
  audio.addEventListener('ended', () => { syncPlay(); setStatus('Audio đã phát hết. Em có thể nghe lại hoặc tiếp tục kiểm tra đáp án.'); o.onPause && o.onPause(state()); });
  audio.addEventListener('waiting', () => setStatus('Đang tải audio…'));
  audio.addEventListener('playing', () => setStatus(''));
  audio.addEventListener('volumechange', syncVol);
  audio.addEventListener('error', () => {
    if (destroyed) return;
    const code = audio.error && audio.error.code;
    const why = code === 4 ? 'Trình duyệt không mở được định dạng audio này hoặc không tìm thấy file.' : code === 2 ? 'Lỗi mạng khi tải audio.' : 'Không tải được audio.';
    setStatus(why + ' Em kiểm tra kết nối rồi bấm "Thử tải lại audio".', true);
    syncPlay();
  });

  playBtn.addEventListener('click', async () => {
    if (!audio.paused && !audio.ended) { audio.pause(); return; }
    if (audio.ended) audio.currentTime = 0;
    try { await audio.play(); }
    catch (e) { if (e && e.name !== 'AbortError') setStatus('Chưa phát được audio. Em bấm Phát lần nữa hoặc "Thử tải lại audio".', true); }
  });
  backBtn.addEventListener('click', () => seekTo((audio.currentTime || pendingSeek) - CFG.AUDIO_SEEK_STEP));
  fwdBtn.addEventListener('click', () => seekTo((audio.currentTime || pendingSeek) + CFG.AUDIO_SEEK_STEP));
  restartBtn.addEventListener('click', () => seekTo(0));
  seek.addEventListener('input', () => { dragging = true; cur.textContent = fmtTime(Number(seek.value)); });
  seek.addEventListener('change', () => { dragging = false; seekTo(Number(seek.value)); });
  muteBtn.addEventListener('click', () => { audio.muted = !audio.muted; setPref('muted', audio.muted); });
  vol.addEventListener('input', () => { audio.volume = Number(vol.value); if (audio.muted && audio.volume > 0) audio.muted = false; setPref('volume', audio.volume); });
  speed.addEventListener('change', () => {
    const r = Number(speed.value);
    if (!rates.includes(r)) return;
    rate = r; audio.playbackRate = r; audio.defaultPlaybackRate = r;
    o.onRateChange && o.onRateChange(state());
  });
  retryBtn.addEventListener('click', () => {
    const t = audio.currentTime || pendingSeek;
    pendingSeek = t; setStatus('Đang tải lại audio…');
    audio.load();
  });
  syncVol(); syncPlay();

  const api = {
    el: root, audio,
    state,
    pause() { if (!audio.paused) audio.pause(); },
    destroy() {
      destroyed = true;
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) { /* bỏ qua */ }
      if (active === api) active = null;
    },
  };
  active = api;
  return api;
}
