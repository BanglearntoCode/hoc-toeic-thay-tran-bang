// Phát âm bằng speechSynthesis của thiết bị (en-GB, có giọng Anh dự phòng). Chỉ gọi từ thao tác người dùng.
// Không gửi dữ liệu ra dịch vụ ngoài. Không hỗ trợ → giao diện ẩn nút nghe và chế độ "Nghe → đoán từ".
export const speechSupported = () => typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function';

function pickVoice() {
  const vs = window.speechSynthesis.getVoices() || [];
  return vs.find((v) => v.lang === 'en-GB') || vs.find((v) => /^en[-_]GB/i.test(v.lang))
    || vs.find((v) => /^en[-_](IE|AU|NZ)/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
}
export function stop() { if (speechSupported()) { try { window.speechSynthesis.cancel(); } catch (e) { /* bỏ qua */ } } }
export function speak(text) {
  if (!speechSupported() || !text) return false;
  stop(); // dừng giọng cũ
  const u = new SpeechSynthesisUtterance(String(text));
  u.lang = 'en-GB'; u.rate = 0.9;
  const v = pickVoice(); if (v) u.voice = v;
  try { window.speechSynthesis.speak(u); return true; } catch (e) { return false; }
}
