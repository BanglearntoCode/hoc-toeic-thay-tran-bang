/*
 * GIÁO VIÊN XEM TỪNG CÂU CỦA MỘT BÀI TOEIC READING HỌC SINH ĐÃ NỘP (App.ToeicStaffView)
 * =====================================================================================
 * Mở từ trang quản lý: toeic-part.html?part=5&bai-nop=<mã bài nộp> (Part 5, 6, 7). Không có ?bai-nop= thì là null, trang chạy như thường.
 * Bài làm và điểm đọc từ Supabase bằng phiên của chính giáo viên: quyền "Xem bài đã nộp" của lớp do máy chủ kiểm tra.
 * Chỉ đọc. Không nộp, không ghi lịch sử, không ghi tiến độ. Module của Part dựng màn hình chữa bài như khi học sinh tự xem.
 *
 *   load() → { exerciseId, version, attempt(paper) }     attempt: lượt làm theo đúng cấu trúc lịch sử của module
 */
(function () {
  "use strict";
  const App = window.App || {};
  const id = new URLSearchParams(location.search).get("bai-nop");
  if (!App.el || id == null) return;
  const { el } = App;
  const BACK = "quan-ly.html#bai-nop";
  const DENIED = "Bài này không có, hoặc bạn chưa được bật quyền \"Xem bài đã nộp\" của lớp.";

  async function one(table, cols, key, value) {
    const r = await window.LMS.sb.from(table).select(cols).eq(key, value).maybeSingle();
    if (r.error) throw new Error("Không đọc được bài nộp từ hệ thống lớp học.");
    return r.data;
  }

  async function load() {
    const LMS = window.LMS;
    if (!LMS || !LMS.on || !LMS.staff) throw new Error("Trang này chỉ dành cho giáo viên và Admin.");
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new Error("Đường dẫn không đúng.");
    const s = await one("submissions", "*", "id", id);
    if (!s) throw new Error(DENIED);
    const [d, student, klass] = await Promise.all([
      one("submission_details", "answers", "submission_id", id),
      one("students", "full_name", "id", s.student_id),
      s.class_id ? one("classes", "name", "id", s.class_id) : null]);
    if (!d || s.source === "legacy_import") throw new Error(d ? "Đây là điểm cũ được nhập vào, không có bài làm từng câu." : DENIED);
    view.name = student ? student.full_name : "Học sinh";
    view.info = "Bài của " + view.name + (klass ? ", lớp " + klass.name : "") + ". Lần làm thứ " + s.attempt_no + (s.late ? ", nộp muộn" : "") + ".";
    document.title = view.name + " – bài đã nộp – Tiếng Anh cùng thầy Trần Bằng";
    return {
      exerciseId: s.exercise_id,
      attempt(paper) {
        const picks = {};
        paper.questions.forEach((q) => { const a = d.answers[q.id]; if (a) picks[q.id] = a; });
        return {
          attemptId: s.id, testId: paper.testId, version: s.exercise_version || paper.version, mode: "full",
          submittedAt: s.submitted_at, elapsedMs: (s.duration_seconds || 0) * 1000,
          order: paper.questions.map((q) => q.id), optOrder: {}, picks, flags: {},   // máy chủ không lưu thứ tự đảo và dấu ⚑
          score: { correct: Number(s.correct), wrong: s.wrong_count, blank: s.blank_count, total: s.total, percent: s.score != null ? Number(s.score) : 100 * s.correct / s.total }
        };
      }
    };
  }

  const view = App.ToeicStaffView = {
    id, load, name: "", info: "", back: BACK,
    guide: "Nhãn A–D theo thứ tự trong đề gốc. Nếu học sinh đã bật đảo câu hoặc đảo phương án thì thứ tự trên máy học sinh có thể khác.",
    backLink: (cls) => el("a", { class: cls || "btn btn-outline", href: BACK }, "Về Bài đã nộp")
  };
})();
