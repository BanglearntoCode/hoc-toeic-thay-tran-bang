/*
 * CẤU HÌNH KHÓA LUYỆN NGHE A1–B2 (độc lập với assets/js/config.js và ielts/js/config.js).
 *
 * MANIFEST_URL  Vị trí manifest.json, tính tương đối với file này nên chạy được cả ở localhost
 *               lẫn GitHub Pages dưới đường dẫn con /hoc-toeic-thay-tran-bang/.
 *
 * GỬI ĐIỂM (mặc định TẮT). Website chấm điểm ngay trên trình duyệt; bộ gửi điểm chỉ ghi lại kết quả.
 *   SYNC_ENDPOINT  URL Web App Apps Script RIÊNG cho khóa này (https://script.google.com/macros/s/…/exec).
 *                  KHÔNG dùng lại URL của khóa ngữ pháp, TOEIC hay IELTS.
 *   SYNC_ENABLED   true để gửi. Cần cả hai: SYNC_ENABLED = true và SYNC_ENDPOINT hợp lệ.
 *   Chỉ bài có mappingStatus "verified" mới được gửi (bài "provisional" là luyện thử, không vào báo cáo chính thức).
 *   Kết quả làm trước khi bật KHÔNG tự gửi. Hướng dẫn: docs/HUONG-DAN-LUYEN-NGHE-A1-B2.md.
 *
 * Không đặt Spreadsheet ID, mật khẩu hay token ở đây: file này công khai.
 */
export const LN_CONFIG = Object.freeze({
  MANIFEST_URL: new URL('../../data/listening-a1-b2/manifest.json', import.meta.url).href,
  STORAGE_PREFIX: 'listening-a1-b2',
  SYNC_ENDPOINT: '',
  SYNC_ENABLED: false,
  SYNC_TIMEOUT_MS: 20000,
  SYNC_MAX_TRIES: 5,
  SYNC_BACKOFF_MS: 15000,
  RATES: Object.freeze([0.5, 0.75, 1, 1.25, 1.5]),
  SEEK_STEP: 5,
  REVIEW_BELOW: 8,      // điểm cao nhất (thang 10) dưới mức này → "Cần ôn"
  NAME_MAX: 60,
  CLASS_MAX: 40,
});

export const syncConfigured = () =>
  LN_CONFIG.SYNC_ENABLED === true && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(LN_CONFIG.SYNC_ENDPOINT);

/** Trạng thái đối chiếu audio của một bài → có làm được không, nhãn hiển thị. */
export function lessonAccess(meta) {
  const s = meta && meta.mappingStatus;
  if (!meta || !meta.audio) {
    return { playable: false, status: s || 'unassigned', label: 'Chưa có audio', note: 'Bài này chưa gán được tệp audio riêng nên tạm khóa. Giáo viên sẽ mở khi đối chiếu xong.' };
  }
  if (s === 'verified') return { playable: true, status: s, label: '', note: '' };
  if (s === 'provisional') return { playable: true, status: s, label: 'Audio đang đối chiếu', note: 'Audio của bài đang được giáo viên đối chiếu. Em cứ luyện thử, điểm chưa dùng cho báo cáo chính thức.' };
  if (s === 'review') return { playable: false, status: s, label: 'Đang kiểm tra audio', note: 'Audio có thể chưa khớp với đề nên bài tạm khóa, chờ giáo viên nghe kiểm tra.' };
  return { playable: false, status: s || 'unassigned', label: 'Chưa gán audio', note: 'Bài này chưa gán được tệp audio riêng nên tạm khóa.' };
}
