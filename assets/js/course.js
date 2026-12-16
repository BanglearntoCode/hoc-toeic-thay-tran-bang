/*
 * ĐỌC NGÂN HÀNG CÂU HỎI CỦA KHÓA HỌC (chỉ dữ liệu đề, KHÔNG có đáp án)
 * ====================================================================
 * Dùng chung cho mọi khóa học. Nguồn: DATA_ROOT của khóa (SITE_CONFIG.COURSES[...]),
 * không bao giờ lấy đường dẫn từ URL. Khóa mặc định: khóa hiện tại (App.Courses.resolve()).
 *   danh_sach_buoi.json        danh sách, thứ tự, mã buổi, trạng thái, thư mục từng buổi
 *   kiem_tra_du_lieu.json      báo cáo do tools/dong_bo_hoc_lieu.py tạo (buổi nào khả dụng, lỗi gì)
 *   <folder>/de_bai.json       câu hỏi của buổi
 * Đường dẫn từng buổi lấy từ trường "folder" trong danh_sach_buoi.json, không viết cứng trong giao diện.
 */
(function () {
  "use strict";

  const CFG = window.SITE_CONFIG || {};
  const Courses = (window.App || {}).Courses; // thiếu khi trình duyệt còn bản common.js cũ: lesson.js/course-list.js sẽ báo tải lại

  /** Khóa cần đọc: tham số truyền vào, hoặc khóa hiện tại của trang. */
  function pickCourse(course) {
    if (course && course.DATA_ROOT) return course;
    const r = Courses.resolve();
    if (!r.ok) throw new Error("Khóa học không hợp lệ.");
    return r.course;
  }
  function rootOf(course) { return String(course.DATA_ROOT || "").replace(/\/+$/, ""); }
  const TYPES = ["multiple_choice", "fill_blank", "translation"];
  const TYPE_INFO = {
    multiple_choice: { part: "Phần A", label: "Trắc nghiệm", short: "trắc nghiệm" },
    fill_blank: { part: "Phần B", label: "Tự điền đáp án", short: "tự điền" },
    translation: { part: "Phần C", label: "Dịch Việt – Anh", short: "dịch Việt–Anh" }
  };
  // Bộ đọc tương thích với các tên gọi có thể gặp
  const TYPE_ALIASES = {
    multiple_choice: "multiple_choice", mcq: "multiple_choice", mc: "multiple_choice", trac_nghiem: "multiple_choice",
    fill_blank: "fill_blank", fill: "fill_blank", fill_in: "fill_blank", gap_fill: "fill_blank", short_answer: "fill_blank", tu_dien: "fill_blank",
    translation: "translation", translate: "translation", vi_en: "translation", dich: "translation"
  };
  const ANSWER_FIELDS = ["correct_option", "correct", "answer", "answers", "accepted_answers", "explanation", "key", "solution"];
  const LETTERS = "ABCDEFGH";

  function normType(t) {
    return TYPE_ALIASES[String(t || "").trim().toLowerCase().replace(/[-\s]/g, "_")] || null;
  }

  function normOptions(opts) {
    const out = [];
    if (Array.isArray(opts)) {
      for (let i = 0; i < opts.length; i++) {
        const o = opts[i];
        if (o && typeof o === "object") {
          const id = o.id != null ? o.id : (o.key != null ? o.key : o.label);
          const text = o.text != null ? o.text : (o.value != null ? o.value : o.content);
          if (id == null || text == null) return null;
          out.push({ id: String(id).trim().toUpperCase(), text: String(text) });
        } else if ((typeof o === "string" || typeof o === "number") && i < LETTERS.length) {
          out.push({ id: LETTERS[i], text: String(o) });
        } else return null;
      }
    } else if (opts && typeof opts === "object") {
      for (const [k, v] of Object.entries(opts)) {
        if (v == null || typeof v === "object") return null;
        out.push({ id: String(k).trim().toUpperCase(), text: String(v) });
      }
    } else return null;
    return out;
  }

  async function fetchJson(path) {
    if (location.protocol === "file:") {
      throw new Error("Trang đang mở trực tiếp từ file. Hãy chạy qua web server (xem README) để tải dữ liệu.");
    }
    const res = await fetch(path, { cache: "no-cache" });
    if (res.status === 404) { const e = new Error("Không tìm thấy " + path); e.notFound = true; throw e; }
    if (!res.ok) throw new Error("Không tải được " + path + " (HTTP " + res.status + ")");
    try { return await res.json(); }
    catch (e) { throw new Error(path + " sai cú pháp JSON."); }
  }

  /** Tải danh sách buổi + báo cáo kiểm tra của một khóa. */
  async function loadCourse(courseArg) {
    const course = pickCourse(courseArg);
    // Khóa theo Part (TOEIC) không có danh_sach_buoi.json: không gửi request tới file không tồn tại.
    if (Courses && Courses.isLessonCourse && !Courses.isLessonCourse(course)) {
      throw new Error("Khóa " + (course.TITLE || course.KEY || "") + " không dùng danh sách buổi học.");
    }
    const ROOT = rootOf(course);
    if (!ROOT) throw new Error("Chưa cấu hình DATA_ROOT cho khóa " + (course.KEY || "") + ".");
    let list = await fetchJson(ROOT + "/danh_sach_buoi.json");
    if (list && !Array.isArray(list)) list = list.lessons || list.buoi || null;
    if (!Array.isArray(list)) throw new Error("danh_sach_buoi.json phải là một mảng các buổi.");

    // Báo cáo kiểm tra chỉ có sau khi đồng bộ học liệu. Khóa chưa có buổi "ready" nào (đang cập nhật)
    // thì không cần tải, tránh request thừa tới file chưa tồn tại.
    let report = null;
    if (list.some((x) => x && x.status === "ready")) {
      try { report = await fetchJson(ROOT + "/kiem_tra_du_lieu.json"); }
      catch (e) { console.warn("[Khóa học] Không có báo cáo kiem_tra_du_lieu.json:", e.message); }
    }
    const display = course.LESSON_DISPLAY || {};
    const repMap = {};
    if (report && Array.isArray(report.lessons)) report.lessons.forEach((r) => { repMap[r.lesson_id] = r; });

    const lessons = list.filter((x) => x && typeof x === "object").map((x, i) => {
      const id = String(x.lesson_id || "").trim();
      const folder = String(x.folder || "").trim();
      const rep = repMap[id] || null;
      const reasons = [];
      if (!id) reasons.push("Thiếu lesson_id trong danh_sach_buoi.json.");
      if (!folder || /[\/\\]|^\.\.?$/.test(folder)) reasons.push("Thư mục buổi không hợp lệ.");
      if (x.status !== "ready") reasons.push(x.status === "source_only"
        ? "Buổi mới có tài liệu gốc, chưa có dữ liệu bài tập (JSON)."
        : (x.status === "updating" ? "Buổi đang cập nhật học liệu." : "Trạng thái buổi: " + (x.status || "chưa đặt") + "."));
      if (rep && !rep.available) (rep.reasons || []).forEach((r) => { if (!reasons.includes(r)) reasons.push(r); });
      // Thông tin hiển thị: ưu tiên danh_sach_buoi.json, thiếu thì lấy LESSON_DISPLAY trong config.js
      const extra = (id && Object.prototype.hasOwnProperty.call(display, id)) ? display[id] : {};
      const pick = (f) => { const v = x[f] != null && x[f] !== "" ? x[f] : extra[f]; return v != null && v !== "" ? String(v) : ""; };
      return {
        lesson_id: id,
        number: x.number != null ? x.number : i + 1,
        title: String(x.title || id),
        title_en: pick("title_en"),
        label: pick("label"),
        kind: pick("kind"),
        folder,
        status: x.status,
        question_count: x.question_count,
        available: reasons.length === 0,
        reasons,
        report: rep,
        courseKey: course.KEY
      };
    }).sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));

    lessons.forEach((l) => { if (!l.available) console.info("[Khóa học] Buổi " + l.lesson_id + " chưa khả dụng:", l.reasons.join(" | ")); });
    return { list: lessons, report, course };
  }

  /**
   * File ghi đè đề bài (HINT_OVERRIDES): { prompts: { "<ID câu>": { goc, moi } } }.
   * Chỉ áp dụng khi đề gốc còn đúng bằng "goc", để không ghi đè nhầm khi de_bai.json được cập nhật.
   * Lỗi tải file không làm hỏng bài: khi đó dùng nguyên đề gốc.
   */
  const overrideCache = {};
  function loadOverrides(course) {
    const path = course.HINT_OVERRIDES;
    if (!path) return Promise.resolve({});
    if (!overrideCache[path]) {
      overrideCache[path] = fetchJson(path)
        .then((d) => (d && d.prompts && typeof d.prompts === "object" ? d.prompts : {}))
        .catch((e) => { console.warn("[Khóa học] Không tải được file ghi đè gợi ý:", e.message); return {}; });
    }
    return overrideCache[path];
  }

  /** Tải và kiểm tra de_bai.json của một buổi. Không bao giờ tự thêm/bịa câu hỏi. */
  async function loadLesson(entry, courseArg) {
    const course = pickCourse(courseArg || (entry.courseKey && Courses.get(entry.courseKey)));
    const reasons = [];
    if (!entry.available) return { ok: false, reasons: entry.reasons.slice() }; // không tải file chưa tồn tại
    let de;
    try { de = await fetchJson(rootOf(course) + "/" + entry.folder + "/de_bai.json"); }
    catch (e) { return { ok: false, reasons: [e.notFound ? "Thiếu file de_bai.json." : e.message] }; }
    const overrides = await loadOverrides(course);

    if (!de || typeof de !== "object" || !Array.isArray(de.questions)) return { ok: false, reasons: ["de_bai.json thiếu mảng questions."] };
    if (String(de.lesson_id || "").trim() !== entry.lesson_id) {
      reasons.push("lesson_id trong de_bai.json (" + de.lesson_id + ") khác danh_sach_buoi.json (" + entry.lesson_id + ").");
    }

    const pools = { multiple_choice: [], fill_blank: [], translation: [] };
    const byId = {};
    de.questions.forEach((q, i) => {
      if (!q || typeof q !== "object") { reasons.push("Câu thứ " + (i + 1) + " sai cấu trúc."); return; }
      const id = String(q.id || "").trim();
      if (!id) { reasons.push("Câu thứ " + (i + 1) + " thiếu id."); return; }
      if (byId[id]) { reasons.push("Trùng id câu hỏi: " + id); return; }
      const leaked = ANSWER_FIELDS.filter((f) => f in q);
      if (leaked.length) reasons.push("Câu " + id + " chứa trường đáp án (" + leaked.join(", ") + ").");
      const type = normType(q.type);
      if (!type) { reasons.push("Câu " + id + " có type không hỗ trợ: " + q.type); return; }
      const prompt = typeof q.prompt === "string" ? q.prompt : (typeof q.question === "string" ? q.question : "");
      if (!prompt.trim()) { reasons.push("Câu " + id + " thiếu prompt."); return; }
      const ov = Object.prototype.hasOwnProperty.call(overrides, id) ? overrides[id] : null;
      const shown = ov && typeof ov.moi === "string" && ov.moi.trim() && String(ov.goc || "").trim() === prompt.trim() ? ov.moi : prompt;
      const item = { id, type, number: q.number, prompt: shown.trim(), points: q.points != null ? q.points : 1 };
      if (type === "multiple_choice") {
        const opts = normOptions(q.options);
        if (!opts || opts.length < 2) { reasons.push("Câu trắc nghiệm " + id + " thiếu hoặc sai options."); return; }
        if (new Set(opts.map((o) => o.id)).size !== opts.length) { reasons.push("Câu " + id + " có mã lựa chọn bị trùng."); return; }
        item.options = opts;
      }
      byId[id] = item;
      pools[type].push(item);
    });

    const counts = {};
    TYPES.forEach((t) => { counts[t] = pools[t].length; });
    if (!de.questions.length) reasons.push("Buổi không có câu hỏi.");

    const instructions = {};
    (Array.isArray(de.sections) ? de.sections : []).forEach((s) => {
      const t = s && normType(s.type);
      if (t && s.instruction) instructions[t] = String(s.instruction);
    });

    if (reasons.length) {
      console.warn("[Khóa học] Buổi " + entry.lesson_id + " lỗi dữ liệu:", reasons);
      return { ok: false, reasons, counts };
    }
    return { ok: true, lesson: { id: entry.lesson_id, title: String(de.title || entry.title), pools, byId, counts, instructions } };
  }

  /** Lựa chọn đề nào khả dụng theo số câu hiện có. */
  function formatStatus(counts) {
    return (CFG.EXAM_FORMATS || []).map((f) => {
      const short = TYPES.filter((t) => (counts[t] || 0) < f[t]);
      return { format: f, ok: short.length === 0, short };
    });
  }

  function randomInt(n) {
    if (window.crypto && crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / n) * n;
      let x;
      do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
      return x % n;
    }
    return Math.floor(Math.random() * n);
  }

  /** Bốc ngẫu nhiên không lặp, đúng số lượng từng dạng, thứ tự xáo trộn trong từng phần. */
  function drawExam(lesson, format) {
    const out = {};
    TYPES.forEach((t) => {
      const pool = lesson.pools[t].map((q) => q.id);
      const need = format[t] || 0;
      if (pool.length < need) throw new Error("Không đủ câu " + TYPE_INFO[t].short + ": cần " + need + ", có " + pool.length + ".");
      // Fisher–Yates một phần: lấy `need` phần tử đầu sau khi xáo trộn
      for (let i = 0; i < need; i++) {
        const j = i + randomInt(pool.length - i);
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      out[t] = pool.slice(0, need);
    });
    return out;
  }

  function lessonUrl(entry) {
    return Courses.lessonUrl(entry.courseKey || Courses.defaultKey(), entry.lesson_id);
  }

  window.App = window.App || {};
  window.App.Course = { TYPES, TYPE_INFO, loadCourse, loadLesson, formatStatus, drawExam, lessonUrl, normOptions, normType };
})();
