// Trình xem PDF cho IELTS Reading Passage 2/3: PDF.js đóng gói cục bộ (ielts/vendor/pdfjs, bản legacy 4.10.38),
// worker cùng thư mục, đường dẫn tính từ URL của module này nên chạy được dưới subpath của GitHub Pages.
// Mỗi khung (PdfPane) hiện một tập trang (đánh số từ 1), cuộn hết trang, phóng to/thu nhỏ, nhảy trang, mở PDF gốc.
import { el, icon } from '../ui.js';

const LIB_URL = new URL('../../vendor/pdfjs/pdf.min.mjs', import.meta.url);
const WORKER_URL = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url);

let libP = null;
function loadLib() {
  if (!libP) {
    libP = import(LIB_URL.href).then((lib) => { lib.GlobalWorkerOptions.workerSrc = WORKER_URL.href; return lib; })
      .catch((e) => { libP = null; throw e; });
  }
  return libP;
}

export class PdfLoadError extends Error {}

/** Mở tài liệu PDF. Lỗi mạng / file hỏng → PdfLoadError (giao diện cho thử lại, không chạy giờ). */
export async function openPdf(url) {
  let lib;
  try { lib = await loadLib(); } catch (e) { throw new PdfLoadError('Không tải được bộ hiển thị PDF (mất mạng hoặc trình duyệt quá cũ).'); }
  const task = lib.getDocument({ url: String(url), isEvalSupported: false, disableFontFace: false });
  try {
    const doc = await task.promise;
    const sizes = [];
    for (let i = 1; i <= doc.numPages; i++) { const p = await doc.getPage(i); const v = p.getViewport({ scale: 1 }); sizes.push({ w: v.width, h: v.height }); }
    doc._ieSizes = sizes;
    return doc;
  } catch (e) {
    try { task.destroy(); } catch (x) { /* bỏ qua */ }
    throw new PdfLoadError(e && e.name === 'MissingPDFException' ? 'Không tìm thấy file PDF của đề.' : 'Không tải được file PDF của đề (mất mạng hoặc file lỗi).');
  }
}

const ZOOMS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5];

export class PdfPane {
  /**
   * host: phần tử chứa. opts: { doc, pages:[số trang], label, pdfHref, zoom, scrollTop, onState({zoom, scrollTop}), idPrefix }
   */
  constructor(host, opts) {
    this.host = host; this.o = opts; this.doc = opts.doc; this.pages = opts.pages;
    this.zoom = ZOOMS.includes(opts.zoom) ? opts.zoom : 1;
    this.tasks = new Map(); this.rendered = new Map(); this.off = [];
    this.build();
  }
  build() {
    const o = this.o;
    this.zoomLabel = el('span', { class: 'pr-zoom-val', 'aria-live': 'polite' });
    this.pageBtns = el('span', { class: 'pr-pagebtns', role: 'group', 'aria-label': 'Chuyển trang' }, this.pages.map((n) =>
      el('button', { type: 'button', class: 'pr-pagebtn', 'data-page': n, onclick: () => this.goToPage(n) }, 'Tr. ' + n)));
    this.toolbar = el('div', { class: 'pr-viewer-bar' },
      el('strong', { class: 'pr-viewer-label' }, o.label),
      this.pageBtns,
      el('span', { class: 'pr-zoom', role: 'group', 'aria-label': 'Phóng to, thu nhỏ ' + o.label },
        el('button', { type: 'button', class: 'ie-tool pr-zbtn', 'aria-label': 'Thu nhỏ', title: 'Thu nhỏ', onclick: () => this.step(-1) }, '−'),
        this.zoomLabel,
        el('button', { type: 'button', class: 'ie-tool pr-zbtn', 'aria-label': 'Phóng to', title: 'Phóng to', onclick: () => this.step(1) }, '+'),
        el('button', { type: 'button', class: 'ie-tool pr-zbtn pr-fit', 'aria-label': 'Vừa khung', title: 'Vừa khung', onclick: () => this.setZoom(1) }, icon('expand'))),
      o.pdfHref ? el('a', { class: 'pr-open', href: o.pdfHref, target: '_blank', rel: 'noopener' }, 'Mở PDF', el('span', { class: 'ie-sr' }, ' (tab mới, dự phòng khi trang không hiện)')) : null);
    this.scroller = el('div', { class: 'pr-scroll', tabindex: 0, role: 'region', 'aria-label': o.label + ' (ảnh trang PDF)' });
    this.pageEls = new Map();
    for (const n of this.pages) {
      const s = this.doc._ieSizes[n - 1] || { w: 595, h: 842 };
      const box = el('div', { class: 'pr-page', 'data-page': n, id: (o.idPrefix || 'pr') + '-page-' + n, style: `aspect-ratio:${s.w} / ${s.h}` },
        el('span', { class: 'pr-page-no', 'aria-hidden': 'true' }, 'Trang ' + n),
        el('div', { class: 'pr-page-wait' }, 'Đang vẽ trang ' + n + '…'));
      this.pageEls.set(n, box);
      this.scroller.append(box);
    }
    this.host.replaceChildren(this.toolbar, this.scroller);
    this.applyZoom(false);
    if (this.o.scrollTop) requestAnimationFrame(() => { this.scroller.scrollTop = this.o.scrollTop; });
    const onScroll = () => {
      clearTimeout(this.st);
      this.st = setTimeout(() => { if (this.visible()) this.emit(); this.markCurrent(); }, 200);
    };
    this.scroller.addEventListener('scroll', onScroll, { passive: true });
    this.off.push(() => this.scroller.removeEventListener('scroll', onScroll));
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => { clearTimeout(this.rt); this.rt = setTimeout(() => this.renderAll(), 150); });
      this.ro.observe(this.scroller);
    }
    this.renderAll();
  }
  visible() { return this.scroller.clientWidth > 0; }
  emit() { if (this.o.onState) this.o.onState({ zoom: this.zoom, scrollTop: Math.round(this.scroller.scrollTop) }); }
  applyZoom(emit = true) {
    this.scroller.style.setProperty('--pr-zoom', String(this.zoom));
    this.zoomLabel.textContent = Math.round(this.zoom * 100) + '%';
    if (emit) this.emit();
  }
  step(dir) {
    const i = ZOOMS.indexOf(this.zoom);
    this.setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 3 : i) + dir))]);
  }
  setZoom(z) {
    if (z === this.zoom) return;
    const sc = this.scroller, ratio = sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0;
    this.zoom = z; this.applyZoom();
    requestAnimationFrame(() => { sc.scrollTop = ratio * sc.scrollHeight; this.emit(); });
    this.renderAll();
  }
  markCurrent() {
    const top = this.scroller.scrollTop + 40;
    let cur = this.pages[0];
    for (const n of this.pages) { const b = this.pageEls.get(n); if (b.offsetTop <= top) cur = n; }
    for (const b of this.pageBtns.children) b.setAttribute('aria-current', Number(b.dataset.page) === cur ? 'true' : 'false');
  }
  goToPage(n) {
    const b = this.pageEls.get(n);
    if (!b) return false;
    this.scroller.scrollTop = Math.max(0, b.offsetTop - 4); // .pr-scroll là position:relative
    this.markCurrent(); this.emit();
    return true;
  }
  has(n) { return this.pageEls.has(n); }
  /** Vẽ lại mọi trang theo bề rộng hiện tại × zoom (khung ẩn thì bỏ qua, vẽ khi hiện lại). */
  async renderAll() {
    if (!this.visible() || this.destroyed) return;
    const gen = (this.gen = (this.gen || 0) + 1);
    for (const n of this.pages) {
      if (gen !== this.gen || this.destroyed) return;
      await this.renderPage(n, gen);
    }
    this.markCurrent();
  }
  async renderPage(n, gen) {
    const box = this.pageEls.get(n);
    const cssW = box.clientWidth;
    if (!cssW) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const key = Math.round(cssW * dpr);
    if (this.rendered.get(n) === key) return;
    const prev = this.tasks.get(n); if (prev) { try { prev.cancel(); } catch (e) { /* bỏ qua */ } }
    try {
      const page = await this.doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      let scale = (cssW / base.width) * dpr;
      const maxPx = 16e6; if (base.width * base.height * scale * scale > maxPx) scale = Math.sqrt(maxPx / (base.width * base.height));
      const vp = page.getViewport({ scale });
      const canvas = el('canvas', { class: 'pr-canvas', role: 'img', 'aria-label': `${this.o.label}: ảnh trang ${n} của đề PDF` });
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      const task = page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport: vp });
      this.tasks.set(n, task);
      await task.promise;
      if (gen !== this.gen || this.destroyed) return;
      box.replaceChildren(el('span', { class: 'pr-page-no', 'aria-hidden': 'true' }, 'Trang ' + n), canvas);
      this.rendered.set(n, key);
    } catch (e) {
      if (e && e.name === 'RenderingCancelledException') return;
      box.replaceChildren(el('div', { class: 'pr-page-wait is-error' }, 'Không vẽ được trang ' + n + '. ',
        el('button', { type: 'button', class: 'ie-linkbtn', onclick: () => { this.rendered.delete(n); this.renderPage(n, this.gen); } }, 'Thử lại'),
        this.o.pdfHref ? [' hoặc ', el('a', { href: this.o.pdfHref, target: '_blank', rel: 'noopener' }, 'mở PDF')] : null));
    } finally { this.tasks.delete(n); }
  }
  /** Gọi khi khung vừa hiện lại (đổi tab trên điện thoại). */
  shown(scrollTop) {
    requestAnimationFrame(() => { if (scrollTop != null) this.scroller.scrollTop = scrollTop; this.renderAll(); });
  }
  destroy() {
    this.destroyed = true;
    this.off.forEach((f) => f());
    if (this.ro) this.ro.disconnect();
    for (const t of this.tasks.values()) { try { t.cancel(); } catch (e) { /* bỏ qua */ } }
  }
}
