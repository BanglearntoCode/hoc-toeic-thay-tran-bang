// Khung chữa bài IELTS Listening: trái = câu hỏi + đáp án, phải = nghe lại + lời thoại, dưới = bộ lọc + số câu.
// Dùng chung cho Section 1–4 (10 câu) và Full Test (40 câu). Style: css/review-workspace.css (tiền tố .rw-).
// Chỉ đọc lượt đã nộp: không ghi localStorage, không đổi điểm, không gửi Google Sheets.
import { el } from '../../../js/ui.js';
import { renderTest } from '../question-renderer.js?v=20261222h';
import { fmtTime, svgIcon } from '../audio-player.js';
import { gradeAttempt, questionStates } from '../scoring.js';
import { prefs as readPrefs, setPref } from '../progress-storage.js';
import { STATUS, FILTERS, filterUnits, filterTotal, matchCount, positionLabel, neighbour, optionText, isChoice, excerptOf } from './review-model.js?v=20261222c';
import { createReviewAudio } from './review-audio.js?v=20261222c';

const RATES = [0.5, 0.75, 1, 1.25];
const SKIP = 3;
const pressed = (b, on) => b.setAttribute('aria-pressed', String(!!on));
const two = (n) => String(n).padStart(2, '0');

/**
 * @param {object} o
 *   units, parts, responses, scored
 *   ann                 highlight và ghi chú của học sinh (chỉ xem)
 *   start: { number, filter, trying, play }
 *   onShow(number)      câu đang chữa đổi (để cập nhật địa chỉ trang)
 * @returns {{ el, bottom, start(), show(number, {play}), destroy() }}  start() gọi sau khi el và bottom đã nằm trong trang
 */
export function createWorkspace(o) {
  const { units, parts, responses, ann } = o;
  const unitOf = new Map(units.flatMap((u) => u.nums.map((n) => [n, u])));
  const multi = parts.length > 1;
  const filters = FILTERS.filter((f) => o.scored || ['all', 'flag'].includes(f.id));
  let filter = FILTERS.find((f) => f.id === (o.start.filter || 'all')) || FILTERS[0];
  let cur = null, num = null;                  // num: số câu đang nghe trong nhóm (nhóm hai câu có hai mốc riêng)
  let trying = !!o.start.trying;
  const tries = {}, tryResult = new Map(), revealed = new Set();   // lượt thử: chỉ trong bộ nhớ trang
  const hidden = (u = cur) => trying && !revealed.has(u);

  // ================= Audio =================
  const saved = readPrefs();
  const au = createReviewAudio({ volume: saved.volume, muted: saved.muted, onChange: paintAudio, onTime: paintTime, onLine: paintLine });
  const ab = (cls, onclick, content, label) => el('button', { type: 'button', class: 'rw-ab ' + cls, onclick, 'aria-label': label || null, title: label || null }, content);
  const replayBtn = ab('rw-replay', () => (au.clip && au.playing ? au.pause() : au.playCue(num)));
  const loopBtn = ab('rw-loop', () => { au.setLoop(!au.loop); if (au.loop && !au.clip) au.playCue(num); }, 'Lặp đoạn');
  const freeBtn = ab('rw-free', () => (!au.clip && au.playing ? au.pause() : au.playFree()));
  const speed = el('select', { class: 'rw-speed', 'aria-label': 'Tốc độ phát', title: 'Tốc độ phát', onchange: () => au.setRate(Number(speed.value)) },
    RATES.map((r) => el('option', { value: String(r), selected: r === 1 }, r + 'x')));
  const seek = el('input', { type: 'range', class: 'rw-seek', min: 0, max: 1, step: 0.1, value: 0, 'aria-label': 'Vị trí audio trong Section' });
  const curT = el('span', { class: 'rw-t' }, '00:00'), totT = el('span', { class: 'rw-t is-total' }, '00:00');
  const muteBtn = ab('rw-mute', () => { au.audio.muted = !au.audio.muted; setPref('muted', au.audio.muted); paintVol(); });
  const vol = el('input', { type: 'range', class: 'rw-vol', min: 0, max: 1, step: 0.05, value: au.audio.volume, 'aria-label': 'Âm lượng',
    oninput: () => { au.audio.volume = Number(vol.value); if (au.audio.volume > 0) au.audio.muted = false; setPref('volume', au.audio.volume); paintVol(); } });
  let dragging = false;
  seek.addEventListener('input', () => { dragging = true; curT.textContent = fmtTime(Number(seek.value)); });
  seek.addEventListener('change', () => { dragging = false; au.seek(Number(seek.value)); });
  const clipBox = el('div', { class: 'rw-clips', role: 'group', 'aria-label': 'Đoạn nghe của nhóm câu' });
  const audioErr = el('p', { class: 'rw-aerr', role: 'alert', hidden: true });
  const audioBox = el('section', { class: 'rw-audio', 'aria-label': 'Nghe lại' },
    el('div', { class: 'rw-arow' }, replayBtn, loopBtn, ab('rw-back3', () => au.skip(-SKIP), '−3s', 'Lùi 3 giây'), ab('rw-fwd3', () => au.skip(SKIP), '+3s', 'Tiến 3 giây'), speed, clipBox),
    el('div', { class: 'rw-arow rw-track' }, freeBtn, curT, seek, totT, muteBtn, vol), audioErr);

  function paintAudio() {
    if (!cur) return;
    const has = !!au.cue(num), clipOn = !!au.clip && au.playing, freeOn = !au.clip && au.playing;
    replayBtn.disabled = !has;
    replayBtn.replaceChildren(svgIcon(clipOn ? 'pause' : 'play'), clipOn ? 'Dừng' : au.lesson.state === 'loading' ? 'Đang tải…' : 'Nghe lại câu ' + num);
    loopBtn.disabled = !has;
    pressed(loopBtn, au.loop);
    freeBtn.replaceChildren(svgIcon(freeOn ? 'pause' : 'play'), freeOn ? 'Dừng' : 'Nghe tự do');
    freeBtn.title = multi ? `Nghe audio Section ${cur.part.section}, không giới hạn đoạn` : 'Nghe cả Section, không giới hạn đoạn';
    seek.max = String(Math.max(1, au.duration));
    totT.textContent = fmtTime(au.duration);
    clipBox.hidden = cur.nums.length < 2 || (au.lesson.state !== 'loading' && !cur.nums.some((n) => au.cue(n)));   // đang tải vẫn giữ chỗ để khung đề không nhảy
    clipBox.replaceChildren(...(clipBox.hidden ? [] : cur.nums.map((n) => {
      const c = au.cue(n), b = el('button', { type: 'button', class: 'rw-clip', disabled: !c, onclick: () => { num = n; au.playCue(n); paintAudio(); scrollToCue(); } }, `Đoạn ${n}`, c ? el('small', {}, fmtTime(c.startMs / 1000)) : null);
      pressed(b, n === num);
      return b;
    })));
    audioErr.hidden = !au.error;
    audioErr.replaceChildren(au.error, ' ', el('button', { type: 'button', class: 'rw-link', onclick: () => au.retry() }, 'Tải lại audio'));
    if (scriptKey !== keyOfScript()) { renderScript(); scrollToCue(); }   // lời thoại vừa tải xong hoặc đổi trạng thái
    paintTime(au.audio.currentTime);
  }
  function paintTime(t) {
    if (dragging) return;
    curT.textContent = fmtTime(t);
    seek.value = String(t);
    seek.setAttribute('aria-valuetext', `${fmtTime(t)} trên ${fmtTime(au.duration)}`);
  }
  function paintVol() {
    const off = au.audio.muted || au.audio.volume === 0;
    muteBtn.replaceChildren(svgIcon(off ? 'mute' : 'vol'));
    muteBtn.setAttribute('aria-label', off ? 'Bật âm thanh' : 'Tắt tiếng');
    pressed(muteBtn, off);
  }

  // ================= Lời thoại =================
  let whole = false, follow = true, paused = false, playId = null, pickId = null, scriptKey = null;
  let lineNodes = new Map();
  const wholeBtn = el('button', { type: 'button', class: 'rw-toggle', onclick: () => { whole = !whole; renderScript(); scrollToCue(); } });
  const followIn = el('input', { type: 'checkbox', checked: true, onchange: () => { follow = followIn.checked; paused = false; paintBack(); followNow(); } });
  const followBox = el('label', { class: 'rw-check' }, followIn, el('span', {}, 'Tự cuộn'));
  const scriptNote = el('p', { class: 'rw-snote' });
  const lines = el('div', { class: 'rw-lines', tabindex: 0, role: 'region', 'aria-label': 'Lời thoại' });
  const backBtn = el('button', { type: 'button', class: 'rw-back', hidden: true, onclick: () => { paused = false; if (!whole && isOut(playId)) { whole = true; renderScript(); } scrollToLine(playId, true); paintBack(); } }, 'Về đoạn đang nghe');
  const script = el('section', { class: 'rw-script', 'aria-label': 'Transcript' },
    el('div', { class: 'rw-shead' }, el('h2', {}, 'Transcript'), followBox, wholeBtn), scriptNote, lines, backBtn);
  const keyOfScript = () => [cur.key, au.lesson.state, hidden(), whole].join('|');
  const isOut = (id) => { const n = lineNodes.get(id); return !!n && n.classList.contains('is-out'); };
  const curCues = () => cur.nums.map((n) => au.cue(n)).filter(Boolean);

  function renderScript() {
    scriptKey = keyOfScript();
    const L = au.lesson, cues = curCues(), hide = hidden();
    lineNodes = new Map(); pickId = null;
    const usable = !hide && L.segments.length > 0;
    wholeBtn.hidden = !usable || !cues.length;
    wholeBtn.textContent = whole ? 'Chỉ đoạn của câu này' : 'Xem toàn bộ transcript';
    followBox.hidden = !usable || !au.lesson.cues.size;
    scriptNote.hidden = true;
    if (!usable) {
      const msg = hide ? 'Transcript đang tạm ẩn. Em nghe lại rồi thử trả lời nhé.'
        : L.state === 'loading' ? 'Đang tải transcript…'
          : L.state === 'none' ? 'Bài này chưa có transcript. Em vẫn nghe lại được cả Section bằng nút Nghe tự do.'
            : `${L.message} Kết quả bài làm không bị ảnh hưởng.`;
      lines.replaceChildren(el('p', { class: 'rw-empty' }, msg), L.state === 'error' && !hide ? el('button', { type: 'button', class: 'btn btn-sm btn-outline', onclick: () => au.retry() }, 'Thử tải lại') : '');
      paintBack();
      return;
    }
    const note = L.state === 'readonly' ? `${L.message} Transcript chỉ để đọc.`
      : cues.length < cur.nums.length ? (cues.length ? 'Một câu trong nhóm chưa có mốc nghe riêng.' : 'Câu này chưa có mốc nghe riêng. Em nghe cả Section bằng nút Nghe tự do.')
        : cues.some((c) => c.flag === 'no_marker') ? 'Mốc nghe ước lượng, chưa được nghe kiểm tra. Nếu lệch, em nghe thêm vài dòng trước và sau.'
          : L.data.status === 'pending_listening_review' ? 'Mốc nghe tham khảo, chưa được nghe kiểm tra.' : '';
    scriptNote.hidden = !note; scriptNote.textContent = note;
    const shown = cues.length ? excerptOf(L.segments, cues) : null;     // không có mốc: hiện cả bài, không đoán dẫn chứng
    const inCue = new Set(cues.flatMap((c) => c.segmentIds));
    const proof = new Map(cues.filter((c) => c.anchorId).map((c) => [c.anchorId, c.number]));
    if ([...L.cues.values()].some((c) => c.anchorId)) proofLayer.hidden = false;
    const nodes = [];
    let speaker = null, prev = -1;
    L.segments.forEach((s, i) => {
      const out = !whole && shown && !shown.has(i);
      if (!out && prev >= 0 && i > prev + 1) nodes.push(el('p', { class: 'rw-cut', 'aria-hidden': 'true' }, '···'));
      const newTurn = s.speaker && (s.speaker !== speaker || (!out && i > prev + 1));
      const body = [el('span', { class: 'rw-time' }, fmtTime(s.startMs / 1000)),
        el('span', { class: 'rw-text' }, newTurn ? el('b', { class: 'rw-spk' }, s.speaker) : null, el('span', { lang: 'en' }, s.text),
          proof.has(s.id) ? el('em', { class: 'rw-proof' }, `Dẫn chứng câu ${proof.get(s.id)}`) : null)];
      const cls = 'rw-line' + (out ? ' is-out' : '') + (inCue.has(s.id) ? ' is-cue' : '') + (proof.has(s.id) ? ' is-proof' : '');
      const n = L.state === 'ready'
        ? el('button', { type: 'button', class: cls, 'data-seg': s.id, title: 'Nghe từ dòng này', onclick: () => pick(s.id) }, body)
        : el('div', { class: cls, 'data-seg': s.id }, body);
      lineNodes.set(s.id, n);
      nodes.push(n);
      if (!out) { speaker = s.speaker; prev = i; }
    });
    lines.replaceChildren(...nodes);
    const p = playId; playId = null; paintLine(p);
  }
  function pick(id) {
    if (pickId) lineNodes.get(pickId)?.classList.remove('is-picked');
    pickId = id; paused = false;
    lineNodes.get(id).classList.add('is-picked');
    au.playLine(id);
  }
  /** Chỉ cuộn bên trong khung lời thoại, không bao giờ cuộn cả trang. */
  function scrollToLine(id, force) {
    const n = lineNodes.get(id);
    if (!n || !lines.clientHeight || !n.offsetHeight) return;
    const a = lines.getBoundingClientRect(), b = n.getBoundingClientRect();
    if (!force && b.top >= a.top && b.bottom <= a.top + a.height * 0.75) return;
    lines.scrollTop += b.top - a.top - a.height * 0.3;
  }
  function scrollToCue() {
    const c = au.cue(num) || curCues()[0];
    if (!c) { lines.scrollTop = 0; return; }
    const first = c.segmentIds[0], main = c.anchorId || first;
    scrollToLine(main, true);
  }
  function followNow() { if (follow && !paused && au.playing) scrollToLine(playId, false); }
  function paintLine(id) {
    if (id !== playId) {
      const old = lineNodes.get(playId), now = lineNodes.get(id);
      if (old) { old.classList.remove('is-playing'); old.removeAttribute('aria-current'); }
      playId = id;
      if (now) { now.classList.add('is-playing'); now.setAttribute('aria-current', 'true'); }
      followNow();
    }
    paintBack();
  }
  function paintBack() { backBtn.hidden = !playId || !au.playing || !lineNodes.has(playId) || !(isOut(playId) || !follow || paused); }
  const userScroll = () => { if (!paused && au.playing) { paused = true; paintBack(); } };
  lines.addEventListener('wheel', userScroll, { passive: true });
  lines.addEventListener('touchmove', userScroll, { passive: true });
  lines.addEventListener('pointerdown', (e) => { if (e.target === lines) userScroll(); });   // kéo thanh cuộn
  lines.addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) userScroll(); });

  // ================= Câu hỏi và đáp án =================
  const title = el('h2', { class: 'rw-num', tabindex: -1 });
  const badge = el('span', { class: 'rw-badge' });
  const flag = el('span', { class: 'rw-flag', title: 'Em đã đánh dấu câu này khi làm bài' }, '⚑ Đánh dấu');
  const place = el('span', { class: 'rw-place', 'aria-live': 'polite' });
  const prevBtn = el('button', { type: 'button', class: 'btn btn-outline rw-step', 'aria-label': 'Câu trước', title: 'Câu trước (phím ←)', onclick: () => step(-1) }, '←');
  const nextBtn = el('button', { type: 'button', class: 'btn btn-outline rw-step', 'aria-label': 'Câu sau', title: 'Câu sau (phím →)', onclick: () => step(1) }, '→');
  const qhead = el('div', { class: 'rw-qhead' }, title, badge, flag, el('div', { class: 'rw-steps' }, prevBtn, place, nextBtn));
  const verdict = el('div', { class: 'rw-verdict', 'aria-live': 'polite' });
  const tryIn = el('input', { type: 'checkbox', class: 'rw-try', checked: trying, onchange: () => { trying = tryIn.checked; revealed.clear(); render(); } });
  const tools = el('div', { class: 'rw-tools' },
    el('label', { class: 'rw-check' }, tryIn, el('span', {}, 'Nghe lại trước khi xem đáp án')),
    el('button', { type: 'button', class: 'rw-toggle rw-open-full', onclick: openFull }, 'Xem toàn bộ đề'));
  const layers = ann.layers({ evidence: true }), proofLayer = layers.querySelector('.an-off-ev');
  proofLayer.hidden = true;        // chỉ hiện khi bài có mốc dẫn chứng
  const paper = el('div', { class: 'rw-paper il-paper', tabindex: 0, role: 'region', 'aria-label': 'Câu hỏi trong đề' });
  const revealBtn = el('button', { type: 'button', class: 'btn rw-reveal', onclick: reveal }, 'Xem đáp án và transcript');
  const revealBar = el('div', { class: 'rw-reveal-bar' }, revealBtn, el('span', {}, 'Lượt thử không đổi điểm đã nộp.'));

  /** Ký hiệu kèm nội dung phương án, vd "B – bữa trưa"; câu điền từ thì giữ nguyên chữ. */
  const answerNode = (u, v) => { const t = isChoice(u) ? optionText(u, v) : ''; return [el('strong', { lang: 'en' }, v), t ? el('span', { class: 'rw-opt-t', lang: 'en' }, t) : null]; };
  const row = (label, cls, ...content) => el('div', { class: 'rw-v ' + cls }, el('span', { class: 'rw-v-l' }, label), el('span', { class: 'rw-v-c' }, content));
  function setPicks(u, ids) {
    return ids.length ? ids.map((id) => el('span', { class: 'rw-pick ' + (u.keys.includes(id) ? 'is-correct' : 'is-wrong') }, u.keys.includes(id) ? '✓ ' : '✗ ', answerNode(u, id))) : el('em', {}, '(bỏ trống)');
  }
  function renderVerdict() {
    const u = cur, hide = hidden(), st = STATUS[u.status];
    title.replaceChildren(multi || u.part.section ? `Section ${u.part.section} · ` : '', el('b', {}, 'Câu ' + u.label));
    badge.hidden = hide;
    badge.className = 'rw-badge is-' + u.status;
    badge.replaceChildren(...(u.kind === 'set' && u.got != null ? [`${st.mark} ${u.got}/${u.nums.length}`, el('span', { class: 'rw-unit' }, ' điểm')] : [`${st.mark} ${st.label}`]));
    flag.hidden = !u.flagged;
    if (hide) { verdict.replaceChildren(el('p', { class: 'rw-hint' }, 'Đáp án đang tạm ẩn. Em nghe lại rồi thử trả lời ngay trong đề bên dưới.')); return; }
    const t = tryResult.get(u), out = [];
    if (u.kind === 'set') {
      const missing = u.keys.filter((k) => !u.mine.includes(k));
      out.push(row('Em chọn', 'is-mine', setPicks(u, u.mine)));
      if (t) out.push(row('Thử lại', 'is-try', setPicks(u, t.value), ` ${t.got}/${u.nums.length}`));
      out.push(row('Bộ đáp án đúng', 'is-key', u.keys.map((k) => el('span', { class: 'rw-pick is-correct' }, '✓ ', answerNode(u, k))), el('small', {}, 'không phân biệt thứ tự')));
      if (missing.length && u.mine.length) out.push(row('Còn thiếu', 'is-miss', missing.join(', ')));
    } else {
      const bad = u.status === 'wrong' ? '✗ ' : u.status === 'correct' ? '✓ ' : '';
      out.push(row(isChoice(u) ? 'Em chọn' : 'Em điền', 'is-mine is-' + u.status, u.mine ? [bad, answerNode(u, u.mine)] : el('em', {}, '– bỏ trống')));
      if (t) out.push(row('Thử lại', 'is-try is-' + (t.got ? 'correct' : 'wrong'), t.got ? '✓ ' : '✗ ', answerNode(u, t.value)));
      const [main, ...more] = u.keys;
      out.push(row('Đáp án đúng', 'is-key', main ? ['✓ ', answerNode(u, main)] : 'chưa có'));
      if (more.length) out.push(row('Cũng chấp nhận', 'is-more', more.map((k, i) => [i ? ' / ' : '', el('strong', { lang: 'en' }, k)])));
    }
    verdict.replaceChildren(...out);
  }

  const review = (u) => ({
    stateOf: (n) => { const x = unitOf.get(n); return x && x.states[x.nums.indexOf(n)]; },
    keyOf: (n) => (unitOf.get(n) || u).keys,
    groupOf: (gid) => ((u.part.result && u.part.result.groupResults) || []).find((r) => r.groupId === gid) || null,
  });
  let view = null, viewKey = '';
  function renderPaper() {
    const u = cur, hide = hidden();
    const key = u.part.section + u.group.id + (hide ? 'try' + u.key : '');
    if (key !== viewKey) {
      viewKey = key;
      const q = { ...u.part.questions, groups: [u.group] }, baseUrl = u.part.meta.questionsUrl;
      if (hide) {
        // Vẽ lại bằng ô nhập của màn làm bài; chỉ câu đang chữa nhập được, câu khác giữ đáp án đã nộp để đọc ngữ cảnh.
        view = renderTest(q, { mode: 'practice', baseUrl, responses: { ...responses, [u.key]: tries[u.key] ?? (u.kind === 'set' ? [] : '') }, onInput: (k, v) => { if (k === u.key) tries[k] = v; } });
        for (const i of view.el.querySelectorAll('input, select, .il-clear')) if (!u.nums.some((n) => (view.gaps.get(n) || view.el).contains(i))) i.disabled = true;
      } else view = renderTest(q, { mode: 'review', baseUrl, responses, review: review(u) });
      for (const img of view.el.querySelectorAll('img')) { img.loading = 'eager'; img.addEventListener('load', () => centre(paper, view, cur), { once: true }); }
      ann.addRoot(view.el, { part: u.part.section, temp: true });
      paper.replaceChildren(view.el);
      paper.scrollTop = 0;
    }
    // Trắc nghiệm: mỗi câu độc lập nên chỉ hiện câu đang chữa. Các dạng khác giữ cả nhóm để còn ngữ cảnh.
    paper.classList.toggle('is-solo', u.kind === 'single' && u.question.inputType === 'radio');
    mark(view, u);
    revealBar.hidden = !hide;
    centre(paper, view, u);
  }
  /** Câu trong đề đang chữa: ô trả lời, dòng / ô bảng / bước chứa nó. */
  function rowOf(v, u) {
    const g = v.gaps.get(u.nums[0]);
    return { gap: g, row: g.closest('.il-choice, .il-qrow, .il-b-bullet, .il-b-para, .il-flow-step, td, th, .il-b-heading') || g };
  }
  function mark(v, u) {
    for (const n of v.el.querySelectorAll('.rw-cur, .rw-cur-gap')) n.classList.remove('rw-cur', 'rw-cur-gap');
    const { gap, row: r } = rowOf(v, u);
    gap.classList.add('rw-cur-gap'); r.classList.add('rw-cur');
  }
  /** Đưa câu vào giữa khung; tiêu đề gần nhất phía trên còn vừa thì hiện luôn cả tiêu đề. */
  function centre(box, v, u) {
    if (!v || !box.clientHeight) return;
    const { gap, row: r } = rowOf(v, u), b = box.getBoundingClientRect(), H = box.clientHeight;
    const y = (n) => n.getBoundingClientRect().top - b.top + box.scrollTop;
    const target = r.getBoundingClientRect().height > H * 0.8 ? gap : r;
    const top = y(target), bottom = top + target.getBoundingClientRect().height;
    const heads = [...v.el.querySelectorAll('.il-group-head, .il-b-heading, thead')].map(y).filter((t) => t <= top && bottom - t < H - 24);
    const to = heads.length ? Math.min(...heads) - 8 : top - Math.max(8, (H - (bottom - top)) / 2);   // khối cao hơn khung: ưu tiên phần đầu
    box.scrollTop = Math.max(0, to);
    const wrap = gap.closest('.il-table-wrap');       // bảng rộng trên điện thoại: kéo ngang tới ô đang chữa
    if (wrap && wrap.scrollWidth > wrap.clientWidth) wrap.scrollLeft += gap.getBoundingClientRect().left - wrap.getBoundingClientRect().left - 24;
  }
  paper.addEventListener('click', (e) => {
    if (hidden()) return;
    const g = e.target.closest('.il-rgap'), u = g && unitOf.get(Number(g.dataset.q));
    if (u && u !== cur) show(u);
  });

  async function reveal() {
    const u = cur, v = tries[u.key];
    revealed.add(u);
    if (Array.isArray(v) ? v.length : String(v || '').trim()) {
      // Chấm câu thử bằng chính bộ chấm của database, trên bản sao câu trả lời. Không lưu, không gửi.
      try {
        const { result } = await gradeAttempt({ meta: u.part.meta, questions: u.part.questions, scorerUrl: u.part.scorerUrl, responses: { ...responses, [u.key]: v } });
        const st = questionStates(u.part.questions, result);
        tryResult.set(u, { value: Array.isArray(v) ? v.slice().sort() : v.trim(), got: u.nums.filter((n) => st.get(n) === 'correct').length });
      } catch (e) { tryResult.delete(u); }
    }
    if (cur !== u) return;
    render();
    title.focus({ preventScroll: true });
  }

  // ---------- Toàn bộ đề ----------
  function openFull() {
    const u = cur, hide = hidden(), views = [];
    const body = el('div', { class: 'rw-full-body', tabindex: 0 }, parts.map((p) => {
      const v = renderTest(p.questions, hide ? { mode: 'practice', baseUrl: p.meta.questionsUrl, responses: { ...responses, [u.key]: undefined } }
        : { mode: 'review', baseUrl: p.meta.questionsUrl, responses, review: review(unitOf.get(p.questions.groups[0].questionNumbers[0])) });
      views.push(v);
      ann.addRoot(v.el, { part: p.section, temp: true });
      if (p === u.part) mark(v, u);
      for (const n of v.el.querySelectorAll('[id]')) n.removeAttribute('id');       // đề đang hiện hai lần, tránh trùng id
      if (hide) for (const n of v.el.querySelectorAll('input, select, .il-clear')) n.disabled = true;
      return el('section', { class: 'il-paper' }, multi ? el('h3', { class: 'rw-full-sec' }, `Section ${p.section}`) : null, v.el);
    }));
    const dlg = el('dialog', { class: 'rw-dialog rw-full', 'aria-label': 'Toàn bộ đề' },
      el('div', { class: 'rw-dialog-head' }, el('h2', {}, multi ? 'Toàn bộ đề' : `Toàn bộ đề Section ${u.part.section}`), el('button', { type: 'button', class: 'btn btn-sm', onclick: () => dlg.close() }, 'Đóng, về câu ' + u.label)), body);
    dlg.addEventListener('close', () => { dlg.remove(); tools.querySelector('.rw-open-full').focus({ preventScroll: true }); });
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    root.append(dlg);
    dlg.showModal();
    const v = views[parts.indexOf(u.part)], go = () => centre(body, v, u);
    let moved = false;
    for (const ev of ['wheel', 'touchmove', 'keydown', 'pointerdown']) body.addEventListener(ev, () => { moved = true; }, { passive: true });
    for (const img of body.querySelectorAll('img')) { img.loading = 'eager'; img.addEventListener('load', () => { if (!moved) go(); }); }
    go();
    body.focus({ preventScroll: true });
  }

  // ================= Thanh dưới: bộ lọc và số câu =================
  const filterBtns = filters.map((f) => el('button', { type: 'button', class: 'rw-filter', 'data-filter': f.id, disabled: f.id !== 'all' && !filterTotal(units, f), onclick: () => setFilter(f) }, f.label, el('b', {}, String(filterTotal(units, f)))));
  const isWrong = FILTERS.find((f) => f.id === 'wrong');
  const nextWrong = filterTotal(units, isWrong) ? el('button', { type: 'button', class: 'btn btn-sm rw-next-wrong', onclick: () => show(neighbour(units, isWrong, cur, 1) || filterUnits(units, isWrong)[0]) }, 'Câu sai tiếp theo →') : null;
  const listBtn = el('button', { type: 'button', class: 'btn btn-sm btn-outline rw-list-btn', 'aria-expanded': 'false', onclick: () => openList(!nav.classList.contains('is-open')) }, 'Chọn câu ▾');
  const numBtns = new Map();
  const groups = el('div', { class: 'rw-groups' + (multi ? ' is-multi' : '') }, parts.map((p) => el('div', { class: 'rw-group', 'data-s': p.section },
    multi ? el('p', { class: 'rw-group-h' }, el('b', {}, 'S' + p.section), p.result ? el('span', {}, `${p.result.correctCount}/${p.result.maxScore}`) : null) : null,
    el('div', { class: 'rw-nums' }, units.filter((u) => u.part === p).map((u) => {
      const b = el('button', { type: 'button', class: 'rw-n', 'data-q': u.nums[0], style: u.nums.length > 1 ? `flex-grow:${u.nums.length};grid-column:span ${u.nums.length}` : null, onclick: () => { openList(false); show(u); } }, u.label);
      numBtns.set(u, b);
      return b;
    })))));
  const nav = el('nav', { class: 'rw-nav', 'aria-label': 'Danh sách câu' },
    el('div', { class: 'rw-nav-top' }, listBtn, el('div', { class: 'rw-filters', role: 'group', 'aria-label': 'Lọc câu' }, filterBtns), nextWrong), groups);
  function openList(on) { nav.classList.toggle('is-open', on); listBtn.setAttribute('aria-expanded', String(on)); }
  function setFilter(f) {
    filter = f;
    if (matchCount(cur, f)) { renderNav(); return; }
    show(filterUnits(units, f)[0]);
  }
  function renderNav() {
    for (const [u, b] of numBtns) {
      const st = hidden(u) ? 'none' : u.status, on = u === cur;
      b.className = `rw-n is-${st}` + (on ? ' is-current' : '') + (u.flagged ? ' is-flagged' : '');
      b.hidden = !matchCount(u, filter);
      b.setAttribute('aria-label', `Câu ${u.label}${st === 'none' ? '' : ', ' + STATUS[st].label}${u.flagged ? ', đã đánh dấu' : ''}${on ? ', đang xem' : ''}`);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
    for (const g of groups.children) { g.hidden = !g.querySelector('.rw-n:not([hidden])'); g.classList.toggle('is-current', Number(g.dataset.s) === cur.part.section); }
    filterBtns.forEach((b, i) => pressed(b, filters[i] === filter));
    place.textContent = positionLabel(units, filter, cur);
    prevBtn.disabled = !neighbour(units, filter, cur, -1);
    nextBtn.disabled = !neighbour(units, filter, cur, 1);
  }
  function step(d) { const u = neighbour(units, filter, cur, d); if (u) show(u); }

  // ================= Tab trên điện thoại =================
  const tabBtns = [['q', 'Câu hỏi'], ['t', 'Transcript']].map(([k, t]) => el('button', { type: 'button', class: 'rw-tab', 'data-pane': k, onclick: () => setPane(k) }, t));
  const tabs = el('div', { class: 'rw-tabs', role: 'group', 'aria-label': 'Phần đang xem' }, tabBtns);
  function setPane(k) {
    root.dataset.pane = k;
    tabBtns.forEach((b) => pressed(b, b.dataset.pane === k));
    if (k === 't') scrollToCue(); else centre(paper, view, cur);     // chỉ đổi lớp CSS: audio và câu đang chữa giữ nguyên
  }

  // ================= Lắp ghép =================
  const root = el('div', { class: 'rw', 'data-pane': 'q' },
    el('div', { class: 'rw-left' }, qhead, verdict, el('div', { class: 'rw-qpane' }, tools, layers, paper, revealBar)),
    el('div', { class: 'rw-right' }, audioBox, tabs, script), au.audio);

  function render() {
    renderVerdict(); renderNav(); renderScript(); paintAudio();
    renderPaper();       // sau cùng: khung đề đã có chiều cao thật thì mới canh câu vào giữa
    scrollToCue();
  }
  function show(target, { play = false } = {}) {
    const u = typeof target === 'object' ? target : unitOf.get(target);
    if (!u) return;
    if (u !== cur) { ann.settle(); au.release(); whole = false; paused = false; }
    cur = u;
    num = typeof target === 'number' ? target : u.nums[0];
    if (!matchCount(u, filter)) filter = FILTERS[0];
    au.open(u.part);
    render();
    if (play) au.playCue(num);
    o.onShow(num);
  }
  const onKey = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || !root.isConnected) return;
    if (e.target.closest && e.target.closest('input, select, textarea, .ls-settings')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  };
  document.addEventListener('keydown', onKey);
  const onHide = () => au.pause();
  window.addEventListener('pagehide', onHide);

  return {
    el: root, bottom: nav, get section() { return cur ? cur.part.section : parts[0].section; },
    start() {
      setPane('q');
      const first = filterUnits(units, filter)[0] || units[0];
      show(o.start.number && unitOf.has(o.start.number) ? o.start.number : first, { play: o.start.play });
      paintVol();
    },
    show,
    destroy() { document.removeEventListener('keydown', onKey); window.removeEventListener('pagehide', onHide); au.destroy(); },
  };
}
