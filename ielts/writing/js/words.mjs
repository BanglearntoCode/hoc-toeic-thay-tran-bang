// Đếm từ của bài viết học sinh. Cùng thuật toán với ieltsWritingCountWords_ trong apps-script/IeltsWriting.gs.
// Một "từ" là một cụm ký tự liền nhau (tách bởi khoảng trắng/xuống dòng) có ít nhất một chữ cái hoặc chữ số;
// dấu câu đứng riêng (" - ", "…") không tính. Khoảng trắng thừa không ảnh hưởng.
const WORD_RE = /[\p{L}\p{N}]/u;
export function countWords(text) {
  const s = String(text == null ? '' : text).normalize('NFC').trim();
  if (!s) return 0;
  let n = 0;
  for (const t of s.split(/\s+/)) if (WORD_RE.test(t)) n++;
  return n;
}
