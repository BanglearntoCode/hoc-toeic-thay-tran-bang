// Khối điểm nổi bật của trang kết quả Full Test (dùng chung Listening / Reading Full Test).
import { el } from '../ui.js';
import { BAND_NOTE } from './band-score.mjs';
import { bestAndWeakest } from './stats.mjs';

const fmt1 = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');

/**
 * o: { skillLabel:'LISTENING', rawScore, maxScore, bandLabel, parts:[{part,label,correct,max}], counts:{correct,wrong,blank} }
 */
export function renderScoreHero(o) {
  const acc = (100 * o.rawScore) / o.maxScore;
  const bw = bestAndWeakest(o.parts);
  return el('section', { class: 'fs-hero', 'aria-labelledby': 'fs-hero-h' },
    el('div', { class: 'fs-hero-score' },
      el('p', { class: 'fs-raw', id: 'fs-hero-h' }, el('strong', {}, String(o.rawScore)), el('span', {}, '/' + o.maxScore)),
      el('p', { class: 'fs-band-cap' }, `ESTIMATED IELTS ${o.skillLabel} BAND`),
      el('p', { class: 'fs-band', 'data-band': o.bandLabel }, o.bandLabel),
      el('p', { class: 'fs-acc' }, 'Độ chính xác: ', el('strong', {}, fmt1(acc) + '%')),
      el('p', { class: 'fs-note' }, BAND_NOTE)),
    el('div', { class: 'fs-hero-parts' },
      el('ul', { class: 'fs-parts' }, o.parts.map((p) => {
        const pc = p.max ? (100 * p.correct) / p.max : 0;
        return el('li', { class: 'fs-part' + (bw.best === p ? ' is-best' : '') + (bw.weakest === p ? ' is-weak' : '') },
          el('div', { class: 'fs-part-row' }, el('span', { class: 'fs-part-lb' }, p.label), el('span', { class: 'fs-part-v' }, `${p.correct}/${p.max} – ${Math.round(pc)}%`)),
          el('div', { class: 'fs-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': p.max, 'aria-valuenow': p.correct, 'aria-label': p.label },
            el('span', { style: `width:${pc}%` })));
      })),
      el('ul', { class: 'fs-counts' },
        el('li', { class: 'is-correct' }, el('strong', {}, String(o.counts.correct)), ' câu đúng'),
        el('li', { class: 'is-wrong' }, el('strong', {}, String(o.counts.wrong)), ' câu sai'),
        el('li', { class: 'is-blank' }, el('strong', {}, String(o.counts.blank)), ' câu bỏ trống')),
      el('ul', { class: 'fs-bw' },
        bw.best ? el('li', {}, 'Tốt nhất: ', el('strong', {}, bw.best.label), ` (${bw.best.correct}/${bw.best.max})`) : null,
        bw.weakest ? el('li', {}, 'Cần cải thiện nhất: ', el('strong', {}, bw.weakest.label), ` (${bw.weakest.correct}/${bw.weakest.max})`)
          : el('li', {}, 'Các phần có kết quả bằng nhau.'))));
}
