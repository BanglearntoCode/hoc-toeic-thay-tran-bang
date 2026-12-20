/*
 * CẤU HÌNH KHÓA LUYỆN NGHE A1–B2 (độc lập với assets/js/config.js và ielts/js/config.js).
 *
 * MANIFEST_URL  Vị trí manifest.json, tính tương đối với file này nên chạy được cả ở localhost
 *               lẫn GitHub Pages dưới đường dẫn con /hoc-toeic-thay-tran-bang/.
 *
 * GỬI KẾT QUẢ LUYỆN TẬP (mặc định TẮT). Website chấm điểm ngay trên trình duyệt; bộ gửi chỉ ghi lại kết quả.
 *   SYNC_ENABLED   true để gửi vào tab "LISTENING A1-B2" (mọi lớp, mọi trình độ A1–B2) bằng action listening_a1_b2_submit,
 *                  qua CÙNG Web App /exec của website: URL được ĐỌC từ SITE_CONFIG.APPS_SCRIPT_URL trong
 *                  assets/js/config.js (không đặt URL riêng ở đây, không đoán URL mới). URL trống → không gửi.
 *   Quyền GỬI nhật ký luyện tập tách khỏi điều kiện công nhận chính thức: mọi bài đang được phép làm
 *   (practiceEnabled === true và có audio, gồm auto_matched và supplement) đã chấm hợp lệ đều gửi được.
 *   Cột "Loại điểm" chỉ là "Chính thức" khi bài đồng thời officialScoring === true và mappingStatus === "verified";
 *   còn lại ghi "Luyện tập". Không đổi cờ dữ liệu, không mở bài khóa.
 *   Kết quả làm trước khi bật KHÔNG tự gửi. Quay lui: đặt lại false. Hướng dẫn: docs/HUONG-DAN-GOOGLE-SHEETS-IELTS-LUYEN-NGHE.md.
 *
 * Không đặt Spreadsheet ID, mật khẩu hay token ở đây: file này công khai.
 */
export const LN_CONFIG = Object.freeze({
  MANIFEST_URL: new URL('../../data/listening-a1-b2/manifest.json', import.meta.url).href,
  STORAGE_PREFIX: 'listening-a1-b2',
  SYNC_ENABLED: false,
  SYNC_TIMEOUT_MS: 20000,
  SYNC_MAX_TRIES: 5,
  SYNC_BACKOFF_MS: 15000,
  RATES: Object.freeze([0.5, 0.75, 1, 1.25, 1.5]),
  SEEK_STEP: 5,
  REVIEW_BELOW: 8,              // điểm cao nhất (thang 10) dưới mức này → "Cần ôn"
  ASSET_VERSION: '20261220s',   // đổi khi sửa JS/CSS hoặc grade.mjs (chống cache trình duyệt)
  NAME_MAX: 60,
  CLASS_MAX: 40,
});

/** Cờ bật/tắt gửi kết quả của khóa này. Có gửi thật hay không còn phụ thuộc URL dùng chung (sync.js). */
export const syncConfigured = () => LN_CONFIG.SYNC_ENABLED === true;

/**
 * Bài có mở luyện không, nhãn hiển thị (V2).
 * Nguồn quyết định DUY NHẤT: practiceEnabled === true và có audio. Không suy ra từ mappingStatus
 * (V2 dùng auto_matched và supplement; điều kiện khóa provisional/review của V1 không còn dùng).
 */
export function lessonAccess(meta) {
  const s = (meta && meta.mappingStatus) || 'unassigned';
  if (!meta || !meta.audio || meta.practiceEnabled !== true) {
    return { playable: false, status: s, label: !meta || !meta.audio ? 'Chưa có audio' : 'Chưa mở luyện', note: 'Bài này chưa mở luyện nên tạm khóa. Giáo viên sẽ mở khi dữ liệu sẵn sàng.', badges: [] };
  }
  const badges = [];
  if (meta.audioType === 'synthetic') badges.push({ cls: 'is-synthetic', text: 'Giọng máy • Bài bổ sung' });
  else if (meta.audioType === 'edited') badges.push({ cls: 'is-edited', text: 'Bản gốc đã cắt ghép' });
  const synthetic = meta.audioType === 'synthetic';
  return {
    playable: true, status: s, badges, synthetic,
    official: meta.officialScoring === true && s === 'verified',
    note: synthetic
      ? 'Bài bổ sung đọc bằng giọng máy (không phải bản ghi của sách), dựng lại theo nội dung trang sách. Em vẫn luyện và xem điểm bình thường.'
      : meta.audioType === 'edited' ? 'Audio là bản gốc của sách đã được cắt ghép lại (bỏ đoạn lặp, chỉnh ranh giới) cho khớp với bài.' : '',
  };
}

/** Bài bổ sung (giọng máy) — dùng cho bộ lọc "Ẩn bài bổ sung". */
export const isSupplement = (meta) => !!meta && meta.audioType === 'synthetic';
