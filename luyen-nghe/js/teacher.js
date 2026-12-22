// Trang xem trước cho giáo viên: chọn bài + chọn track nguồn bất kỳ để đối chiếu. Chỉ đọc, không sửa mapping.
import { loadManifest, loadCourse, loadLesson, levelOpen, resolveAsset } from './data.js?v=20261220u';
import { el, mmss, pageThumb, errorCard } from './dom.js?v=20261222r';

const host = document.getElementById('ln-teacher');
let segStop = null;

async function start() {
  host.replaceChildren(el('p', { class: 'ln-loading' }, 'Đang tải…'));
  try {
    const manifest = await loadManifest();
    const levels = manifest.levels.filter(levelOpen);
    if (!levels.length) { host.replaceChildren(el('p', { class: 'ln-card' }, 'Chưa có cấp độ nào có dữ liệu.')); return; }
    const levelSel = el('select', { class: 'ln-input', id: 't-level' }, levels.map((l) => el('option', { value: l.id }, l.title + ' (' + l.status + ')')));
    const body = el('div');
    host.replaceChildren(el('div', { class: 'ln-card' }, el('label', { for: 't-level', class: 'ln-label' }, 'Cấp độ'), levelSel), body);
    const showLevel = async () => {
      const level = levels.find((l) => l.id === levelSel.value);
      body.replaceChildren(el('p', { class: 'ln-loading' }, 'Đang tải course…'));
      try { renderLevel(body, await loadCourse(level)); } catch (e) { body.replaceChildren(errorCard('Không tải được course', e.message, showLevel)); }
    };
    levelSel.addEventListener('change', showLevel);
    showLevel();
  } catch (e) { host.replaceChildren(errorCard('Không tải được manifest', e.message, start)); }
}

function renderLevel(body, course) {
  const entries = course.__index.order.map((id) => course.__index.lessons.get(id));
  const counts = {};
  entries.forEach((x) => { counts[x.meta.mappingStatus] = (counts[x.meta.mappingStatus] || 0) + 1; });
  // Danh sách track nguồn: mọi audio được tham chiếu trong course, theo thứ tự tên tệp
  const tracks = [...new Set(entries.map((x) => x.meta.audio).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const filterSel = el('select', { class: 'ln-input', id: 't-filter' },
    el('option', { value: '' }, `Tất cả (${entries.length})`),
    Object.entries(counts).map(([k, n]) => el('option', { value: k, selected: false }, `${k} (${n})`)));
  const lessonSel = el('select', { class: 'ln-input', id: 't-lesson' });
  const trackSel = el('select', { class: 'ln-input', id: 't-track' }, tracks.map((t) => el('option', { value: t }, t)));
  const audio = el('audio', { controls: true, preload: 'none', class: 'ln-t-audio', style: 'width:100%' });
  const speed = el('select', { class: 'ln-speed', 'aria-label': 'Tốc độ' }, [0.75, 1, 1.25, 1.5].map((r) => el('option', { value: r, selected: r === 1 }, r + 'x')));
  speed.addEventListener('change', () => { audio.playbackRate = Number(speed.value); });
  const detail = el('div');
  const step = (d) => { const i = tracks.indexOf(trackSel.value) + d; if (i >= 0 && i < tracks.length) { trackSel.value = tracks[i]; setTrack(); } };
  const trackInfo = el('p', { class: 'ln-small ln-muted' });
  const setTrack = () => {
    audio.pause(); audio.src = resolveAsset(course, trackSel.value); audio.playbackRate = Number(speed.value);
    const users = entries.filter((x) => x.meta.audio === trackSel.value).map((x) => x.meta.id + ' (' + x.meta.mappingStatus + ')');
    trackInfo.textContent = 'Đang gán cho: ' + (users.join(', ') || 'không bài nào');
  };
  trackSel.addEventListener('change', setTrack);

  const fillLessons = () => {
    const f = filterSel.value;
    lessonSel.replaceChildren(...entries.filter((x) => !f || x.meta.mappingStatus === f).map((x) =>
      el('option', { value: x.meta.id }, `${x.meta.id} · U${x.unit.number} ${x.topic ? x.topic.title : ''} A${x.meta.activity} · ${x.meta.titleVi} [${x.meta.mappingStatus}]`)));
    showLesson();
  };
  async function showLesson() {
    const entry = course.__index.lessons.get(lessonSel.value);
    if (!entry) { detail.replaceChildren(); return; }
    if (entry.meta.audio) { trackSel.value = entry.meta.audio; setTrack(); } else { audio.removeAttribute('src'); trackInfo.textContent = 'Bài chưa có track ứng viên: chọn thử track trong danh sách.'; }
    detail.replaceChildren(el('p', { class: 'ln-loading' }, 'Đang tải bài…'));
    try {
      const l = await loadLesson(course, entry.meta.id);
      const qa = el('table', { class: 'ln-table' }, el('thead', {}, el('tr', {}, ['Phần', 'Mục', 'Dạng', 'Phương án', 'Đáp án chấp nhận'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, l.groups.flatMap((g, gi) => g.questions.map((q) => el('tr', {},
          el('td', {}, gi + 1), el('td', {}, q.number), el('td', {}, g.type), el('td', { style: 'white-space:normal' }, (q.options || []).join(' | ')),
          el('td', { style: 'white-space:normal' }, (l.answers[q.id] || []).join(' | ')))))));
      const pages = (list, title) => list && list.length ? el('div', {}, el('h3', { class: 'ln-h3' }, title),
        el('div', { class: 'ln-pages-grid' }, list.map((p) => pageThumb(resolveAsset(course, p), title + ' ' + p)))) : null;
      detail.replaceChildren(
        el('div', { class: 'ln-card' },
          el('h2', { class: 'ln-h2' }, l.id, ' · ', l.titleVi),
          el('ul', { class: 'ln-meta' }, el('li', {}, 'mappingStatus: ', el('strong', {}, l.mappingStatus)), el('li', {}, 'Audio ứng viên: ', l.audio || '—'),
            el('li', {}, 'Thời lượng ghi: ', mmss(l.durationSec)), el('li', {}, 'normalizer: ', l.normalizer), el('li', {}, 'requiresBookPage: ', String(l.requiresBookPage)),
            el('li', {}, 'audioType: ', el('strong', {}, l.audioType || '—')), el('li', {}, 'practiceEnabled: ', String(l.practiceEnabled)),
            el('li', {}, 'officialScoring: ', String(l.officialScoring)), el('li', {}, 'version: ', l.version || '—')),
          l.reviewNoteVi ? el('p', { class: 'ln-alert ln-alert-info' }, 'reviewNoteVi: ', l.reviewNoteVi) : null,
          l.groups.map((g, gi) => el('div', {}, el('h3', { class: 'ln-h3' }, `Phần ${gi + 1} (${g.type}): `, g.instructionVi), g.template ? el('p', { lang: 'en' }, g.template) : null)),
          el('div', { class: 'ln-table-wrap' }, qa),
          (l.segments || []).length ? el('details', {}, el('summary', {}, `Mốc nghe lại (${l.segments.length} đoạn, ước lượng)`),
            el('div', { class: 'ln-table-wrap' }, el('table', { class: 'ln-table' },
              el('thead', {}, el('tr', {}, ['Đoạn', 'Bắt đầu', 'Kết thúc', 'Câu', 'Nghe'].map((h) => el('th', { scope: 'col' }, h)))),
              el('tbody', {}, l.segments.map((sg) => el('tr', {}, el('td', {}, sg.id), el('td', {}, sg.start.toFixed(1)), el('td', {}, sg.end.toFixed(1)),
                el('td', { style: 'white-space:normal' }, sg.questionIds.map((id) => id.replace(l.id + '-', '')).join(', ')),
                el('td', {}, el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => {
                  if (entry.meta.audio) { trackSel.value = entry.meta.audio; setTrack(); }
                  if (segStop) audio.removeEventListener('timeupdate', segStop);
                  audio.currentTime = sg.start; audio.play().catch(() => {});
                  segStop = () => { if (audio.currentTime >= sg.end) { audio.pause(); audio.removeEventListener('timeupdate', segStop); segStop = null; } };
                  audio.addEventListener('timeupdate', segStop);
                } }, '▶')))))))) : null),
        el('div', { class: 'ln-card' }, pages(l.bookPages, 'Trang đề'), pages(l.transcriptPages, 'Transcript'), pages(l.keyPages, 'Khóa in')));
    } catch (e) { detail.replaceChildren(errorCard('Không tải được bài', e.message, showLesson)); }
  }
  filterSel.addEventListener('change', fillLessons);
  lessonSel.addEventListener('change', showLesson);
  body.replaceChildren(
    el('div', { class: 'ln-card' },
      el('p', { class: 'ln-small' }, 'Thống kê: ', Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(' · '), ` · ${tracks.length} track`),
      el('label', { for: 't-filter', class: 'ln-label' }, 'Lọc theo trạng thái'), filterSel,
      el('label', { for: 't-lesson', class: 'ln-label', style: 'margin-top:10px' }, 'Bài'), lessonSel,
      el('label', { for: 't-track', class: 'ln-label', style: 'margin-top:10px' }, 'Track nguồn để nghe thử'), trackSel,
      el('div', { class: 'ln-actions' }, el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => step(-1) }, '← Track trước'),
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => step(1) }, 'Track sau →'), speed),
      trackInfo, audio),
    detail);
  fillLessons();
}

start();
