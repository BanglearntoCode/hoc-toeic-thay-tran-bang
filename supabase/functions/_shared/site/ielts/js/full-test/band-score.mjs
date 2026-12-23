// Quy đổi IELTS Band Score từ TỔNG SỐ CÂU ĐÚNG trên 40 (dùng chung cho Listening Full Test và Reading Full Test sau này).
// Bảng do giáo viên của khóa quy định – KHÔNG dùng bảng khác, KHÔNG tính theo phần trăm, KHÔNG lấy trung bình band từng Section.
//   39–40 = 9.0 · 37–38 = 8.5 · 35–36 = 8.0 · 33–34 = 7.5 · 30–32 = 7.0 · 27–29 = 6.5 · 23–26 = 6.0
//   20–22 = 5.5 · 16–19 = 5.0 · 13–15 = 4.5 · 10–12 = 4.0 · 7–9 = 3.5 · 5–6 = 3.0 · 3–4 = 2.5 · 0–2 = Below 2.5
// Module thuần (không DOM), chạy được trên trình duyệt và Node (kiểm thử: node --test tools/test_ielts_full_test.mjs).

export const IELTS_RAW_MAX = 40;

export const IELTS_BAND_THRESHOLDS = Object.freeze([
  Object.freeze([39, 9.0]),
  Object.freeze([37, 8.5]),
  Object.freeze([35, 8.0]),
  Object.freeze([33, 7.5]),
  Object.freeze([30, 7.0]),
  Object.freeze([27, 6.5]),
  Object.freeze([23, 6.0]),
  Object.freeze([20, 5.5]),
  Object.freeze([16, 5.0]),
  Object.freeze([13, 4.5]),
  Object.freeze([10, 4.0]),
  Object.freeze([7, 3.5]),
  Object.freeze([5, 3.0]),
  Object.freeze([3, 2.5]),
]);

export const BELOW_LABEL = 'Below 2.5';
export const BAND_NOTE = 'Band Score được quy đổi theo bảng tham khảo của khóa học.';

/**
 * Band từ số câu đúng (số nguyên 0–40). 0–2 → null (hiển thị "Below 2.5").
 * Giá trị không hợp lệ (thiếu, chưa chấm, số lẻ, ngoài 0–40) → RangeError: KHÔNG coi là Below 2.5.
 */
export function getIELTSBand(correctCount) {
  if (!Number.isInteger(correctCount) || correctCount < 0 || correctCount > IELTS_RAW_MAX) {
    throw new RangeError('Invalid IELTS raw score');
  }
  for (const [minimum, band] of IELTS_BAND_THRESHOLDS) {
    if (correctCount >= minimum) return band;
  }
  return null;
}

/** Hiển thị band với một chữ số thập phân: 7 → "7.0". null → "Below 2.5". */
export function formatBand(band) {
  if (band === null) return BELOW_LABEL;
  if (typeof band !== 'number' || !Number.isFinite(band)) throw new RangeError('Invalid IELTS band');
  return band.toFixed(1);
}

/**
 * Kết quả quy đổi đầy đủ để LƯU RIÊNG: { rawScore, maxScore, bandScore, bandLabel }.
 * bandScore là số (vd 7) hoặc null khi Below 2.5; bandLabel luôn là chuỗi hiển thị ("7.0" / "Below 2.5").
 */
export function bandResult(rawScore) {
  const bandScore = getIELTSBand(rawScore);
  return { rawScore, maxScore: IELTS_RAW_MAX, bandScore, bandLabel: formatBand(bandScore) };
}

/** Khoảng điểm thô của một band (để hiển thị bảng quy đổi). */
export function bandTable() {
  const rows = [];
  let upper = IELTS_RAW_MAX;
  for (const [minimum, band] of IELTS_BAND_THRESHOLDS) { rows.push({ min: minimum, max: upper, band, label: formatBand(band) }); upper = minimum - 1; }
  rows.push({ min: 0, max: upper, band: null, label: BELOW_LABEL });
  return rows;
}
