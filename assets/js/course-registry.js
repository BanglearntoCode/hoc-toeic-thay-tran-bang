/*
 * CẤU HÌNH KHÓA HỌC VÀ ĐIỀU HƯỚNG – nguồn DUY NHẤT cho header, mega menu, bảng chọn khóa học, truy cập nhanh,
 * danh mục khóa ở trang chủ, thanh chuyển mục trong khóa, breadcrumb và menu điện thoại (assets/js/shared-navigation.js).
 * ----------------------------------------------------------------------------------------------------------------
 *  - Mọi path tính từ gốc website, KHÔNG có "/" ở đầu. shared-navigation.js tự thêm "../" theo độ sâu của trang nên chạy
 *    được ở localhost, tên miền riêng và thư mục con của GitHub Pages.
 *  - Mục chưa mở: soon: true → hiện nhãn "Sắp ra mắt", không có liên kết. Khi mở khóa chỉ cần xóa soon ở đây.
 *  - Tệp này chỉ khai báo tên và đường dẫn: không đọc đề, đáp án, tiến độ. Trạng thái phải khớp dữ liệu của từng khóa;
 *    chạy "node tools/kiem-tra-dieu-huong.cjs" để đối chiếu.
 */
(function (root, make) {
  "use strict";
  const api = make();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TTBRegistry = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const part = (n, name) => ({ id: "toeic-" + n, label: "Part " + n, name, path: "toeic-part.html?part=" + n });
  const section = (n) => ({ id: "ielts-l-" + n, label: "Section " + n, path: "ielts/listening/section.html?s=section-" + n });
  const passage = (n) => ({ id: "ielts-r-" + n, label: "Passage " + n, path: "ielts/passage.html?p=passage-" + n });

  /*
   * Cây khóa học: nhóm → mục → mục con.
   *  nav: tên ngắn trên header và breadcrumb · label: tên đầy đủ · tab: tên trên thanh chuyển mục (mặc định = label)
   *  tabPath: trang mở khi bấm tab (mặc định = path)
   */
  const GROUPS = [
    {
      id: "nen-tang", nav: "Ngữ pháp", title: "Tiếng Anh nền tảng", icon: "grammar", path: "grammar.html",
      desc: "Ngữ pháp và 12 thì: trắc nghiệm, tự điền, dịch câu.",
      items: [
        { id: "grammar", label: "25 chuyên đề ngữ pháp", short: "25 chuyên đề", path: "grammar.html" },
        { id: "tenses", label: "Luyện tập 12 thì", short: "12 thì", path: "tenses.html" }
      ]
    },
    {
      id: "toeic", nav: "TOEIC", title: "TOEIC", icon: "target", path: "toeic.html",
      desc: "Luyện từng Part, chấm và chữa bài ngay sau khi nộp.",
      items: [
        { id: "toeic-l", label: "Listening", path: "toeic.html#listening", tabPath: "toeic-part.html?part=1",
          items: [part(1, "Mô tả tranh"), part(2, "Hỏi đáp"), part(3, "Đoạn hội thoại"), part(4, "Bài nói ngắn")] },
        { id: "toeic-r", label: "Reading", path: "toeic.html#reading", tabPath: "toeic-part.html?part=5",
          items: [part(5, "Hoàn thành câu"), part(6, "Hoàn thành đoạn văn"), part(7, "Đọc hiểu")] }
      ]
    },
    {
      id: "ielts", nav: "IELTS", title: "IELTS", icon: "academic", path: "ielts/index.html",
      desc: "Luyện từng kỹ năng hoặc làm Full Test có quy đổi Band.",
      items: [
        { id: "ielts-l", label: "Listening", path: "ielts/listening/index.html",
          items: [section(1), section(2), section(3), section(4),
            { id: "ielts-l-full", label: "Full Test", menu: "Full Test Listening", path: "ielts/listening/full-test.html" }] },
        { id: "ielts-r", label: "Reading", path: "ielts/reading.html",
          items: [passage(1), passage(2), passage(3),
            { id: "ielts-r-full", label: "Full Test", menu: "Full Test Reading", path: "ielts/reading-full/index.html" }] },
        { id: "ielts-w", label: "Writing", path: "ielts/writing/index.html", tabPath: "ielts/writing/index.html#task-2",
          items: [{ id: "ielts-w-1", label: "Task 1", soon: true }, { id: "ielts-w-2", label: "Task 2", path: "ielts/writing/index.html#task-2" }] },
        { id: "ielts-v", label: "Vocabulary", path: "ielts/vocab.html",
          items: [
            { id: "ielts-v-bank", label: "Kho từ vựng", path: "ielts/vocab.html" },
            { id: "ielts-v-flash", label: "Flashcard", path: "ielts/vocab.html?mode=flash" },
            { id: "ielts-v-due", label: "Thẻ đến hạn", path: "ielts/vocab.html?mode=flash&status=due" }] }
      ]
    },
    {
      id: "nghe", nav: "Luyện nghe", title: "Luyện nghe theo trình độ", icon: "headphones", path: "luyen-nghe/index.html#/",
      desc: "Học từ trước, nghe audio, làm bài theo từng Unit.",
      items: [
        { id: "nghe-a1", label: "Luyện nghe A1", tab: "A1", path: "luyen-nghe/index.html#/a1" },
        { id: "nghe-a2", label: "Luyện nghe A2", tab: "A2", soon: true },
        { id: "nghe-b1", label: "Luyện nghe B1", tab: "B1", soon: true },
        { id: "nghe-b2", label: "Luyện nghe B2", tab: "B2", soon: true }
      ]
    },
    {
      id: "vao10", nav: "Vào 10", title: "Ôn thi vào 10 Hải Phòng", icon: "note", path: "vao10.html",
      desc: "Luyện theo từng dạng câu hỏi, rồi làm trọn đề 60 phút.",
      items: [
        { id: "vao10-cd", label: "Luyện theo chuyên đề", path: "vao10.html#chuyen-de" },
        { id: "vao10-de", label: "Luyện đề", path: "vao10.html#de" }
      ]
    }
  ];

  /* Sáu đường vào chính: khu "Bắt đầu học" ở trang chủ (title, sub) và bảng chọn khóa học (label). Thứ tự cố định. */
  const ENTRIES = [
    { id: "grammar", icon: "grammar", title: "Ngữ pháp", sub: "25 chuyên đề", label: "25 chuyên đề ngữ pháp", path: "grammar.html" },
    { id: "tenses", icon: "clock", title: "Luyện 12 thì", sub: "12 buổi luyện tập", label: "Luyện tập 12 thì", path: "tenses.html" },
    { id: "toeic", icon: "target", title: "TOEIC", sub: "Listening & Reading", label: "Luyện đề TOEIC", path: "toeic.html" },
    { id: "ielts", icon: "academic", title: "IELTS", sub: "Listening · Reading · Writing", label: "Luyện IELTS", path: "ielts/index.html" },
    { id: "nghe", icon: "headphones", title: "Luyện nghe", sub: "A1 – B2", label: "Luyện nghe A1–B2", path: "luyen-nghe/index.html" },
    { id: "vao10", icon: "note", title: "Ôn thi vào 10", sub: "Chuyên đề · Luyện đề", label: "Ôn thi vào 10 Hải Phòng", path: "vao10.html" }
  ];

  /* Trang dùng chung, không thuộc khóa nào */
  const PAGES = {
    home: { label: "Trang chủ", path: "index.html" },
    study: { label: "Việc học của tôi", path: "viec-hoc.html" },
    notebook: { label: "Sổ tay câu sai", path: "so-tay.html" }
  };

  /* Mục giới thiệu trên trang chủ (id của từng phần trong index.html) */
  const LANDING = {
    about: [
      { label: "Về chúng tôi", hash: "#ve-chung-toi" },
      { label: "Đội ngũ giáo viên", hash: "#giao-vien" },
      { label: "Vì sao lựa chọn khóa học", hash: "#vi-sao" }
    ],
    students: { label: "Phản hồi học viên", nav: "Học viên", hash: "#phan-hoi" },
    contact: { label: "Liên hệ", hash: "#lien-he" }
  };

  const index = new Map();
  (function walk(list, parents) {
    list.forEach((x) => { const trail = parents.concat(x); index.set(x.id, trail); if (x.items) walk(x.items, trail); });
  })(GROUPS, []);

  /** Chuỗi mục từ nhóm tới mục có mã id: [nhóm, mục, mục con]. Không có → []. */
  const trailOf = (id) => index.get(id) || [];

  /**
   * Trang đang mở thuộc mục nào. rel: đường dẫn tính từ gốc website ("ielts/passage.html").
   * → { id (mã mục, "" nếu không thuộc khóa nào), leaf (tên bài ở cuối breadcrumb), list (đây là trang danh sách) }
   */
  function resolve(rel, search, hash) {
    const q = new URLSearchParams(search || ""), h = String(hash || "");
    const at = (id, leaf, list) => ({ id, leaf: leaf || "", list: !!list });
    const num = (v, re) => (re.exec(v || "") || [])[1];
    const file = rel === "" || /\/$/.test(rel) ? rel + "index.html" : rel;
    switch (file) {
      case "grammar.html": return at("grammar", "", true);
      case "tenses.html": return at("tenses", "", true);
      case "topic.html": return at("grammar", "Chuyên đề");
      case "bai-tap.html": {
        const b = num(h, /^#[A-Za-z]+0*(\d+)$/) || num(q.get("buoi"), /^[A-Za-z]+0*(\d+)$/);
        return at(q.get("course") === "tenses" ? "tenses" : "grammar", b ? "Buổi " + b : "Bài tập");
      }
      case "vao10.html": {
        const m = /^#(chuyen-de|de|lam|ket-qua)(\/.+)?$/.exec(h), k = m && m[1];
        if (k === "lam" || k === "ket-qua") return at("vao10", k === "lam" ? "Làm bài" : "Kết quả");
        return at(k === "de" ? "vao10-de" : "vao10-cd", m && m[2] ? (k === "de" ? "Đề thi" : "Dạng bài") : "", !(m && m[2]));
      }
      case "toeic.html": return at("toeic", "", true);
      case "toeic-part.html": {
        const n = num(q.get("part"), /^([1-7])$/), t = num(h, /^#test-(\d{2})/);
        return n ? at("toeic-" + n, t ? "Test " + t : "", !t) : at("toeic", "");
      }
      case "ielts/index.html": return at("ielts", "", true);
      case "ielts/reading.html": return at("ielts-r", "", true);
      case "ielts/passage.html":
      case "ielts/lesson.html": {
        const n = num(q.get("p"), /^passage-([1-3])$/);
        return at(n ? "ielts-r-" + n : "ielts-r", file === "ielts/lesson.html" ? "Bài đọc" : "", file === "ielts/passage.html");
      }
      case "ielts/reading-full/index.html": return at("ielts-r-full", "", true);
      case "ielts/reading-full/exam.html": return at("ielts-r-full", "Làm bài");
      case "ielts/reading-full/result.html": return at("ielts-r-full", "Kết quả");
      case "ielts/listening/index.html": return at("ielts-l", "", true);
      case "ielts/listening/section.html":
      case "ielts/listening/practice.html":
      case "ielts/listening/result.html": {
        const n = num(q.get("s") || "section-1", /^section-([1-4])$/), kind = file.slice(16, -5);
        return at(n ? "ielts-l-" + n : "ielts-l", kind === "result" ? "Kết quả" : kind === "practice" ? "Làm bài" : "", kind === "section");
      }
      case "ielts/listening/full-test.html": return at("ielts-l-full", "", true);
      case "ielts/listening/full-test-exam.html": return at("ielts-l-full", "Làm bài");
      case "ielts/listening/full-test-result.html": return at("ielts-l-full", "Kết quả");
      case "ielts/writing/index.html": {
        const n = num(h, /^#wt2-0*(\d+)/);
        if (n) return at("ielts-w-2", "Bài " + n);
        return h === "" || h === "#" || h === "#task-1" ? at("ielts-w", "", true) : at("ielts-w-2", "", true);
      }
      case "ielts/vocab.html": {
        const mode = q.get("mode") || "";
        if (q.get("l")) return at("ielts-v", { learn: "Học từ", flash: "Flashcard", quiz: "Quiz", review: "Ôn sau đọc", history: "Lịch sử" }[mode] || "Từ vựng của bài");
        return at(mode === "flash" ? (q.get("status") === "due" ? "ielts-v-due" : "ielts-v-flash") : "ielts-v-bank", "", true);
      }
      case "luyen-nghe/index.html": {
        const m = /^#\/(a1|a2|b1|b2)(?:\/(bai|tu-vung)\/[^?]*?(\/ket-qua)?)?(?:\?.*)?$/.exec(h);
        if (!m) return at("nghe", "", true);
        return at("nghe-" + m[1], m[3] ? "Kết quả" : m[2] === "bai" ? "Bài nghe" : m[2] ? "Từ vựng" : "", !m[2]);
      }
      default: return at("");
    }
  }

  return { GROUPS, ENTRIES, PAGES, LANDING, trailOf, resolve };
});
