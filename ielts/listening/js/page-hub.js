// Trang IELTS Listening: 4 thẻ Section đọc từ ielts/data/index.json (skills[listening].sections).
import { el } from '../../js/ui.js';
import { profileBar } from '../../js/profile.js';
import { loadRegistry, loadSection, summarizeSection, DataError } from './data-loader.js';
import { currentLearner, sectionStats } from './progress-storage.js';
import { guard, sectionHref, practiceHref, fmtPct, progressBar, testLabel } from './common.js';
import { svgIcon } from './audio-player.js';
import { aggregateFullTests } from './full/full-aggregate.mjs';

const root = document.getElementById('il-root');

async function hub() {
  const { skill, sections } = await loadRegistry();
  if (skill.status !== 'available') throw new DataError('IELTS Listening chưa mở.');
  // Chỉ tải index.json (nhẹ) của các Section đang mở; không tải đề, đáp án hay audio.
  const loaded = new Map();
  await Promise.all(sections.filter((s) => s.status === 'available').map(async (s) => {
    try { loaded.set(s.id, await loadSection(s.id)); } catch (e) { loaded.set(s.id, { error: e.message || 'Không tải được dữ liệu.' }); }
  }));

  const render = () => {
    const learner = currentLearner();
    root.replaceChildren(
      profileBar(render),
      fullTestCard(skill, sections, loaded),
      el('ul', { class: 'il-sections', 'aria-label': 'Các Section của IELTS Listening' }, sections.map((s) => card(s, loaded.get(s.id), learner))));
  };
  render();
}

/** Thẻ IELTS LISTENING FULL TEST (nổi bật, đặt trên 4 thẻ Section). Số đề tính từ chính index.json của 4 Section. */
function fullTestCard(skill, sections, loaded) {
  const cfg = skill.fullTest;
  if (!cfg) return null;
  const lists = sections.filter((s) => loaded.get(s.id) && loaded.get(s.id).tests).map((s) => ({ section: Number(s.number), tests: loaded.get(s.id).tests }));
  const ready = lists.length ? aggregateFullTests(lists).tests.filter((t) => t.status === 'ready').length : 0;
  const open = cfg.status === 'available' && ready > 0;
  return el('section', { class: 'il-full' + (open ? ' is-open' : ' is-soon'), 'aria-labelledby': 'il-full-h' },
    el('div', { class: 'il-full-main' },
      el('p', { class: 'il-full-kicker' }, el('span', { class: 'il-full-no', 'aria-hidden': 'true' }, '4'), 'SECTIONS · 40 QUESTIONS', open ? el('span', { class: 'ie-badge is-open' }, 'Mới') : el('span', { class: 'ie-badge is-soon' }, 'Đang cập nhật')),
      el('h2', { id: 'il-full-h', class: 'il-full-title' }, 'IELTS LISTENING FULL TEST'),
      el('ul', { class: 'il-full-facts' },
        el('li', {}, 'Luyện thi trọn bộ 4 Section.'),
        el('li', {}, '40 câu hỏi mỗi đề.'),
        el('li', {}, `${ready || 20} đề Cambridge.`),
        el('li', {}, 'Chấm điểm và ước tính IELTS Band Score.'),
        el('li', {}, 'Xem lại và chữa bài.'))),
    el('div', { class: 'il-full-cta' },
      open ? el('a', { class: 'btn il-full-btn', href: /^[a-z0-9-]{1,40}\.html$/.test(cfg.page || '') ? cfg.page : 'full-test.html' }, 'Vào luyện đề', svgIcon('play', 'il-ico il-ico-r'))
        : el('span', { class: 'ie-muted' }, 'Thầy sẽ mở khi dữ liệu sẵn sàng.'),
      el('p', { class: 'il-full-modes' }, 'Practice · Mock Test')));
}

function card(s, data, learner) {
  const head = [
    el('p', { class: 'il-sec-kicker' }, el('span', { class: 'il-sec-no' }, String(s.number || '')), (s.title || '').toUpperCase()),
    el('h2', { class: 'il-sec-title', lang: 'en' }, s.subtitle || ''),
    el('p', { class: 'il-sec-desc' }, s.description || ''),
  ];
  if (s.status !== 'available' || !data) {
    return el('li', { class: 'il-sec is-soon', 'aria-disabled': 'true' },
      el('span', { class: 'ie-badge is-soon il-sec-badge' }, 'Coming Soon'), head,
      el('p', { class: 'il-sec-note' }, 'Đang biên soạn. Thầy sẽ mở khi dữ liệu sẵn sàng.'));
  }
  if (data.error) {
    return el('li', { class: 'il-sec' }, el('span', { class: 'ie-badge is-wrong il-sec-badge' }, 'Lỗi tải dữ liệu'), head,
      el('p', { class: 'il-sec-note', role: 'alert' }, data.error),
      el('button', { type: 'button', class: 'btn btn-sm', onclick: () => location.reload() }, 'Thử lại'));
  }
  const sum = summarizeSection(data.tests);
  const per = Math.round(sum.questions / Math.max(1, sum.tests));
  const st = sectionStats(learner, data.tests);
  return el('li', { class: 'il-sec is-open' },
    el('span', { class: 'ie-badge is-open il-sec-badge' }, 'Đang mở'), head,
    el('ul', { class: 'il-sec-facts' },
      el('li', {}, `${sum.tests} bài luyện tập`),
      el('li', {}, `${sum.questions} câu hỏi`),
      el('li', {}, `${per} câu mỗi bài`),
      el('li', {}, `${sum.books} bộ Cambridge`)),
    st.anyActivity ? el('div', { class: 'il-sec-progress' },
      el('div', { class: 'il-sec-progress-row' },
        el('span', {}, 'Đã hoàn thành ', el('strong', {}, `${st.completed}/${st.total}`), ' bài'),
        el('span', {}, el('strong', {}, fmtPct((100 * st.completed) / st.total)))),
      progressBar(st.completed, st.total, 'Tỷ lệ hoàn thành Section'),
      el('p', { class: 'il-sec-avg' }, 'Điểm trung bình (lần gần nhất mỗi bài): ',
        el('strong', {}, st.avgCorrect == null ? 'chưa có' : `${(Math.round(st.avgCorrect * 10) / 10).toString().replace('.', ',')}/${per} · ${fmtPct(st.avgPct)}`))) : null,
    el('div', { class: 'il-sec-actions' },
      el('a', { class: 'btn', href: sectionHref(s.id) }, 'Bắt đầu luyện tập', svgIcon('play', 'il-ico il-ico-r')),
      st.resume ? el('a', { class: 'btn btn-outline', href: practiceHref(s.id, st.resume.t.id) }, 'Tiếp tục bài đang làm',
        el('span', { class: 'il-sec-resume' }, ' (' + testLabel(st.resume.t).replace(/ · Section \d+$/, '') + ')')) : null));
}

guard(root, hub);
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
