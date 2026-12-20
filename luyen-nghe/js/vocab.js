// Học từ trước theo chủ đề: thẻ lật + quiz Anh–Việt / Việt–Anh từ topic.vocabulary.
// Kho từ dùng chung cho mọi bài của cùng chủ đề. Không cộng điểm vào bài nghe. Không hiển thị IPA.
import * as S from './store.js?v=20261220a';
import { el, icon, toast } from './dom.js?v=20261220a';

const voices = () => (typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : []);
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
export function speak(word) {
  if (!canSpeak()) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = 'en-US'; u.rate = 0.9;
    const v = voices().find((x) => /^en-US/i.test(x.lang)) || voices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) { /* bỏ qua */ }
}
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/**
 * @param {object} ctx { topic, unit, version, profile, onDone(), doneLabel }
 */
export function renderVocab(ctx) {
  const { topic, version, profile } = ctx;
  const words = (topic.vocabulary || []).filter((w) => w && w.word);
  const sid = profile ? profile.id : 'guest';
  let st = S.vocabState(version, sid, topic.id);
  const save = () => S.saveVocab(version, sid, topic.id, st);
  const isHard = (w) => st.hard.includes(w.word);
  const toggleHard = (w) => {
    st.hard = isHard(w) ? st.hard.filter((x) => x !== w.word) : [...st.hard, w.word];
    save();
  };

  const box = el('div', { class: 'ln-vocab' });
  const head = el('div', { class: 'ln-card ln-vocab-head' },
    el('p', { class: 'ln-eyebrow' }, 'Học từ trước · ', ctx.unit ? 'Unit ' + String(ctx.unit.number).padStart(2, '0') : ''),
    el('h1', { class: 'ln-h1' }, topic.title, ' ', el('span', { class: 'ln-muted ln-h1-sub' }, '· ', topic.titleVi || '')),
    el('p', { class: 'ln-muted' }, 'Từ dùng chung cho các bài của chủ đề này. Phần này chỉ để làm quen từ, không tính điểm vào bài nghe.'),
    canSpeak() ? null : el('p', { class: 'ln-muted ln-small' }, 'Trình duyệt này không hỗ trợ đọc từ thành tiếng.'));
  const tabs = el('div', { class: 'ln-tabs', role: 'tablist', 'aria-label': 'Cách học từ' });
  const panel = el('div', { class: 'ln-card ln-vocab-panel' });
  const foot = el('div', { class: 'ln-actions' },
    el('button', { type: 'button', class: 'btn', onclick: () => { st.skipped = false; save(); ctx.onDone(); } }, ctx.doneLabel || 'Vào bài nghe', ' ', icon('arrow')),
    el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => { st.skipped = true; save(); ctx.onDone(); } }, 'Bỏ qua phần từ vựng'));
  box.append(head, tabs, panel, foot);

  if (!words.length) { panel.append(el('p', {}, 'Chủ đề này chưa có danh sách từ.')); return box; }

  const modes = [['cards', 'Thẻ lật'], ['en-vi', 'Quiz Anh → Việt'], ['vi-en', 'Quiz Việt → Anh'], ['hard', 'Từ khó']];
  let mode = 'cards';
  const tabBtns = modes.map(([k, label]) => el('button', { type: 'button', role: 'tab', class: 'ln-tab', 'aria-selected': String(k === mode), onclick: () => { mode = k; draw(); } }, label));
  tabs.append(...tabBtns);

  function speakBtn(w) {
    return canSpeak() ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm ln-speak', 'aria-label': 'Nghe phát âm ' + w.word, onclick: (e) => { e.stopPropagation(); speak(w.word); } }, icon('speaker')) : null;
  }
  function hardBtn(w, after) {
    const b = el('button', { type: 'button', class: 'btn btn-ghost btn-sm ln-hard', 'aria-pressed': String(isHard(w)) }, icon('star'), isHard(w) ? ' Bỏ đánh dấu từ khó' : ' Lưu từ khó');
    b.addEventListener('click', (e) => { e.stopPropagation(); toggleHard(w); toast(isHard(w) ? 'Đã lưu vào Từ khó' : 'Đã bỏ khỏi Từ khó'); after ? after() : draw(); });
    return b;
  }

  function drawCards(list) {
    let i = 0, flipped = false;
    const wrap = el('div', { class: 'ln-flash-wrap' });
    const render = () => {
      const w = list[i];
      const card = el('button', { type: 'button', class: 'ln-flash' + (flipped ? ' is-flipped' : ''), 'aria-label': flipped ? `Nghĩa: ${w.meaningVi}. Bấm để xem lại từ.` : `Từ: ${w.word}. Bấm để lật xem nghĩa.`,
        onclick: () => { flipped = !flipped; render(); } },
        el('span', { class: 'ln-flash-face' }, flipped ? w.meaningVi : w.word),
        el('span', { class: 'ln-flash-hint' }, flipped ? 'Nghĩa tiếng Việt' : 'Bấm để lật'));
      wrap.replaceChildren(
        el('p', { class: 'ln-muted ln-small' }, `Thẻ ${i + 1}/${list.length}`),
        card,
        el('div', { class: 'ln-actions ln-actions-center' },
          el('button', { type: 'button', class: 'btn btn-ghost btn-sm', disabled: i === 0, onclick: () => { i--; flipped = false; render(); } }, icon('back'), ' Trước'),
          speakBtn(w), hardBtn(w, render),
          el('button', { type: 'button', class: 'btn btn-ghost btn-sm', disabled: i >= list.length - 1, onclick: () => { i++; flipped = false; render(); } }, 'Tiếp ', icon('arrow'))));
    };
    render();
    return wrap;
  }

  function drawQuiz(dir) {
    const qs = shuffle(words);
    let i = 0, right = 0;
    const wrap = el('div', { class: 'ln-quiz' });
    const render = () => {
      if (i >= qs.length) {
        wrap.replaceChildren(el('p', { class: 'ln-quiz-done' }, `Em đúng ${right}/${qs.length} từ.`),
          el('p', { class: 'ln-muted ln-small' }, 'Kết quả này chỉ để tự luyện, không cộng vào điểm bài nghe.'),
          el('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: () => { i = 0; right = 0; render(); } }, 'Làm lại quiz'));
        return;
      }
      const w = qs[i];
      const ask = dir === 'en-vi' ? w.word : w.meaningVi;
      const key = (x) => (dir === 'en-vi' ? x.meaningVi : x.word);
      const opts = shuffle([w, ...shuffle(words.filter((x) => x !== w)).slice(0, 3)]);
      const fb = el('p', { class: 'ln-quiz-fb', role: 'status' });
      const name = 'ln-q-' + i;
      const optEls = opts.map((o, k) => el('label', { class: 'ln-opt' }, el('input', { type: 'radio', name, value: key(o), id: name + '-' + k }), el('span', {}, key(o))));
      const fs = el('fieldset', { class: 'ln-quiz-q' }, el('legend', {}, `Câu ${i + 1}/${qs.length}: `, el('strong', { lang: dir === 'en-vi' ? 'en' : 'vi' }, ask), dir === 'en-vi' ? speakBtn(w) : null), optEls);
      const next = el('button', { type: 'button', class: 'btn btn-sm', hidden: true, onclick: () => { i++; render(); } }, 'Câu tiếp ', icon('arrow'));
      fs.addEventListener('change', (e) => {
        const ok = e.target.value === key(w);
        if (ok) right++;
        fs.querySelectorAll('input').forEach((x) => { x.disabled = true; });
        fb.textContent = ok ? 'Đúng rồi!' : `Chưa đúng. Đáp án: ${key(w)}`;
        fb.className = 'ln-quiz-fb ' + (ok ? 'is-ok' : 'is-bad');
        if (!ok && !isHard(w)) { st.hard = [...st.hard, w.word]; save(); fb.append(' · đã lưu vào Từ khó'); }
        next.hidden = false; next.focus();
      });
      wrap.replaceChildren(fs, fb, el('div', { class: 'ln-actions' }, next, el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { i++; render(); } }, 'Bỏ qua câu này')));
    };
    render();
    return wrap;
  }

  function draw() {
    tabBtns.forEach((b, k) => b.setAttribute('aria-selected', String(modes[k][0] === mode)));
    if (mode === 'cards') panel.replaceChildren(drawCards(words));
    else if (mode === 'hard') {
      const hard = words.filter(isHard);
      panel.replaceChildren(hard.length ? el('div', {}, el('p', { class: 'ln-muted ln-small' }, `${hard.length} từ khó đã lưu`), drawCards(hard))
        : el('p', { class: 'ln-muted' }, 'Chưa có từ khó. Bấm "Lưu từ khó" trên thẻ hoặc trả lời sai trong quiz để lưu.'));
    } else panel.replaceChildren(drawQuiz(mode));
  }
  draw();
  return box;
}
