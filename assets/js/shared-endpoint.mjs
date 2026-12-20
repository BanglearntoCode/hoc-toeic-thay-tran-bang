// URL Web App /exec DÙNG CHUNG (chỉ đọc) cho các module ES (IELTS Reading, IELTS Listening, Luyện nghe A1–B2).
// Nguồn duy nhất: SITE_CONFIG.APPS_SCRIPT_URL trong assets/js/config.js (cùng Web App với ngữ pháp/TOEIC).
// - Không sao chép, không sửa, không suy đoán URL. URL trống/sai dạng → trả '' (tắt gửi).
// - Không giả định trang đã nạp config.js: nếu chưa có SITE_CONFIG thì nạp config.js một lần (script thường, chỉ đọc).
const EXEC_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
// Cùng phiên bản với thẻ <script src="assets/js/config.js?v=..."> ở các trang cũ.
const CONFIG_URL = new URL('./config.js?v=20261216d', import.meta.url).href;
const LOAD_TIMEOUT_MS = 8000;

/** Đọc ngay (không nạp thêm). */
export function sharedEndpointNow() {
  const c = globalThis.SITE_CONFIG;
  const u = c && typeof c.APPS_SCRIPT_URL === 'string' ? c.APPS_SCRIPT_URL.trim() : '';
  return EXEC_RE.test(u) ? u : '';
}

let loading = null;
/** Promise<string>: URL /exec hợp lệ hoặc '' nếu chưa cấu hình / không nạp được. */
export function loadSharedEndpoint() {
  if (globalThis.SITE_CONFIG || typeof document === 'undefined') return Promise.resolve(sharedEndpointNow());
  if (!loading) {
    loading = new Promise((resolve) => {
      const done = () => { clearTimeout(t); resolve(sharedEndpointNow()); };
      const s = document.createElement('script');
      s.src = CONFIG_URL;
      s.async = true;
      s.onload = done;
      s.onerror = () => { loading = null; done(); };
      const t = setTimeout(done, LOAD_TIMEOUT_MS);
      (document.head || document.documentElement).append(s);
    });
  }
  return loading;
}
