/*
 * ===============================================================
 *   DỮ LIỆU MẪU – CẦN THAY THẾ
 *   File này chỉ để thử giao diện. Khi giáo viên gửi nội dung thật,
 *   thay toàn bộ câu hỏi bên dưới và đặt isSample: false.
 * ===============================================================
 *
 * QUAN TRỌNG: File này được gửi công khai đến trình duyệt học sinh,
 * vì vậy KHÔNG ghi đáp án ở đây. Đáp án nhập vào sheet DAP_AN
 * trong Google Spreadsheet (xem docs/HUONG-DAN-GIAO-VIEN.md).
 *
 * Mã câu (id) phải cố định và khớp với cột "Mã câu" trong sheet DAP_AN:
 *   Phần A: A01 ... A50   Phần B: B01 ... B50   Phần C: C01 ... C20
 */
window.TOPIC_DATA = window.TOPIC_DATA || {};
window.TOPIC_DATA["grammar-01"] = {
  id: "grammar-01",
  isSample: true,

  // Hướng dẫn riêng cho từng phần (không bắt buộc)
  instructions: {
    A: "Chọn một đáp án đúng nhất A, B, C hoặc D.",
    B: "Điền đáp án vào ô trống.",
    C: "Dịch các câu sau sang tiếng Anh."
  },

  // Phần A – Trắc nghiệm (tối đa 50 câu)
  partA: [
    { id: "A01", question: "[DỮ LIỆU MẪU] She ___ to school every day.", options: { A: "go", B: "goes", C: "going", D: "gone" } },
    { id: "A02", question: "[DỮ LIỆU MẪU] They ___ football on Sundays.", options: { A: "plays", B: "playing", C: "play", D: "is play" } },
    { id: "A03", question: "[DỮ LIỆU MẪU] My mother ___ coffee.", options: { A: "don't like", B: "doesn't like", C: "not like", D: "isn't like" } },
    { id: "A04", question: "[DỮ LIỆU MẪU] ___ he live in Hanoi?", options: { A: "Do", B: "Is", C: "Does", D: "Are" } },
    { id: "A05", question: "[DỮ LIỆU MẪU] The sun ___ in the east.", options: { A: "rise", B: "rises", C: "rising", D: "rose" } }
  ],

  // Phần B – Tự điền (tối đa 50 câu)
  partB: [
    { id: "B01", question: "[DỮ LIỆU MẪU] He ___ (watch) TV every evening." },
    { id: "B02", question: "[DỮ LIỆU MẪU] We ___ (not / have) class on Saturday." },
    { id: "B03", question: "[DỮ LIỆU MẪU] ___ your sister work in a bank? (Do/Does)" },
    { id: "B04", question: "[DỮ LIỆU MẪU] Water ___ (boil) at 100 degrees Celsius." },
    { id: "B05", question: "[DỮ LIỆU MẪU] I usually ___ (get) up at 6 a.m." }
  ],

  // Phần C – Dịch Việt – Anh (tối đa 20 câu). Giáo viên chấm thủ công.
  partC: [
    { id: "C01", question: "[DỮ LIỆU MẪU] Tôi đi học mỗi ngày." },
    { id: "C02", question: "[DỮ LIỆU MẪU] Anh ấy không thích trà." },
    { id: "C03", question: "[DỮ LIỆU MẪU] Bạn có sống ở Hà Nội không?" }
  ]
};
