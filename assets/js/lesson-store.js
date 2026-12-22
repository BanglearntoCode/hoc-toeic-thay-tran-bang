/*
 * DỮ LIỆU TRÊN THIẾT BỊ CỦA KHÓA THEO BUỔI (25 chuyên đề, 12 thì) – window.App.LessonStore
 * ----------------------------------------------------------------------------------------
 * Chỉ đọc/ghi localStorage. Không gửi gì, không chấm lại điểm chính thức.
 *   tb-lesson-profiles-v1                              { v:1, active, list:[{ id, name, className }] }  mã hồ sơ sinh ngẫu nhiên trên máy
 *   tb-lesson-history-v1-<mã khóa>-<buổi>-<mã hồ sơ>    { v:1, attempts:[…] }  cũ nhất trước
 *   tb-lesson-draft-v1-<mã khóa>-<buổi>                bản nháp (lesson.js ghi, ở đây chỉ đọc)
 * Mỗi lượt giữ điểm và kết quả máy chủ trả về theo mã câu, không giữ lại đề (đề đọc từ de_bai.json).
 * DETAIL lượt gần nhất của mỗi buổi giữ chi tiết từng câu, các lượt cũ hơn chỉ còn điểm.
 */
(function () {
  "use strict";
  const PROFILES = "tb-lesson-profiles-v1", HISTORY = "tb-lesson-history-v1-", DRAFT = "tb-lesson-draft-v1-";
  const DETAIL = 3;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const norm = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

  function profiles() { const p = read(PROFILES); return p && p.v === 1 && Array.isArray(p.list) ? p : { v: 1, active: "", list: [] }; }
  /** Hồ sơ đang dùng trên máy này, hoặc null. */
  function active() { const p = profiles(); return p.list.find((x) => x.id === p.active) || null; }
  /** Hồ sơ của học sinh vừa khai họ tên + lớp: dùng lại nếu đã có trên máy, chưa có thì tạo mã mới. */
  function use(student) {
    const p = profiles();
    let me = p.list.find((x) => norm(x.name) === norm(student.name) && x.className === student.className);
    if (!me) { me = { id: "hs-" + window.App.uid().replace(/-/g, "").slice(0, 12), name: student.name, className: student.className }; p.list.push(me); }
    p.active = me.id;
    write(PROFILES, p);
    return me;
  }
  function signOut() { const p = profiles(); p.active = ""; write(PROFILES, p); }

  const historyKey = (courseId, lessonId, pid) => HISTORY + courseId + "-" + lessonId + "-" + pid;
  /** Các lượt đã nộp của một học sinh ở một buổi, cũ nhất trước. */
  function attempts(courseId, lessonId, pid) {
    const h = pid ? read(historyKey(courseId, lessonId, pid)) : null;
    return h && h.v === 1 && Array.isArray(h.attempts) ? h.attempts : [];
  }
  /** Ghi một lượt đã được máy chủ xác nhận. Cùng mã lượt thì thay, không nhân đôi. */
  function addAttempt(pid, view, flagged) {
    const key = historyKey(view.courseId, view.lessonId, pid);
    const list = attempts(view.courseId, view.lessonId, pid).filter((a) => a.attemptId !== view.attemptId);
    list.push({
      attemptId: view.attemptId, attemptCode: view.attemptCode, submissionCode: view.submissionCode, format: view.format, formatLabel: view.formatLabel,
      submittedAt: view.receivedAt || new Date().toISOString(), scores: view.scores, flagged: flagged || [],
      items: view.items.map(({ prompt, options, ...it }) => it)
    });
    list.slice(0, -DETAIL).forEach((a) => { delete a.items; });
    if (write(key, { v: 1, attempts: list })) return true;
    list.slice(0, -1).forEach((a) => { delete a.items; });       // bộ nhớ đầy: chỉ giữ chi tiết lượt vừa nộp
    return write(key, { v: 1, attempts: list });
  }

  /** Tóm tắt bản nháp của một buổi (nháp thuộc về máy, có ghi tên học sinh đã khai), hoặc null. */
  function draft(courseId, lessonId) {
    const d = read(DRAFT + courseId + "-" + lessonId);
    if (!d || d.lessonId !== lessonId || !d.student || !d.drawn || (d.courseId && d.courseId !== courseId)) return null;
    const ids = Object.values(d.drawn).flat();
    return { courseId, lessonId, student: d.student, savedAt: d.savedAt || d.startedAt, total: ids.length, attemptCode: d.attemptCode,
      answered: ids.filter((id) => String((d.answers || {})[id] || "").trim()).length };
  }

  // So đáp án khi TỰ LUYỆN LẠI, dùng đúng khóa máy chủ đã trả cho lượt đã nộp. Quy tắc chuẩn hóa khớp normalizeFill_ trong apps-script/Code.gs.
  const normFill = (s) => String(s || "").normalize("NFC").replace(/[‘’ʼ`´]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
  const canRetry = (it) => (it.type === "multiple_choice" && !!it.correctOption) || (it.type === "fill_blank" && !!(it.accepted && it.accepted.length));
  const isRight = (it, value) => (it.type === "multiple_choice" ? value === it.correctOption : it.accepted.some((a) => normFill(a) === normFill(value)));

  window.App.LessonStore = { profiles, active, use, signOut, attempts, addAttempt, draft, canRetry, isRight, normFill };
})();
