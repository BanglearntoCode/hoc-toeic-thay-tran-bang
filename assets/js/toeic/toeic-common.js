/*
 * KHÓA LUYỆN ĐỀ TOEIC – HÀM DÙNG CHUNG (App.Toeic)
 * =================================================
 * Dùng cho toeic.html (toeic-home.js) và toeic-part.html (toeic-part.js).
 * Cần tải SAU assets/js/config.js và assets/js/common.js.
 *
 *  - Cấu hình khóa: SITE_CONFIG.COURSES.toeic (DATA_ROOT, PAGE, PART_PAGE, PART_LIST).
 *  - Metadata 7 Part: một nguồn duy nhất DATA_ROOT/danh_sach_part.json (chỉ metadata, không có câu hỏi/đáp án).
 *  - Không tải database, audio, PDF hay hình ảnh đề thi của bất kỳ Part nào.
 *  - Chỉ tạo đúng MỘT biến toàn cục: window.App.Toeic.
 *
 * Mở rộng sau này: module làm bài của từng Part tự đăng ký bằng
 *   App.Toeic.registerPartModule("TOEIC_L_P1", { mount(container, part, ctx) { ... } })
 * và được toeic-part.js gọi khi Part đó có status "available". Xem docs/HUONG-DAN-PHAT-TRIEN-TOEIC.md.
 */
(function () {
  "use strict";

  const App = window.App || {};
  const Courses = App.Courses;
  const COURSE_KEY = "toeic";

  // Quy ước cố định của bài thi TOEIC: Part 1–4 Listening, Part 5–7 Reading.
  const PART_MIN = 1;
  const PART_MAX = 7;
  const SKILLS = {
    listening: { label: "Listening", code: "L", folder: "LISTENING", parts: [1, 2, 3, 4] },
    reading: { label: "Reading", code: "R", folder: "READING", parts: [5, 6, 7] }
  };
  const STATUS = {
    updating: { label: "Đang cập nhật", cls: "badge-coming" },
    available: { label: "Đang mở", cls: "badge-open" }
  };

  function course() { return Courses ? Courses.get(COURSE_KEY) : null; }

  /** Đọc ?part= trên URL. Chỉ chấp nhận đúng một chữ số 1–7; mọi giá trị khác → null. */
  function parsePartParam(search) {
    const raw = new URLSearchParams(search == null ? location.search : search).get("part");
    if (raw == null) return null;
    const v = String(raw).trim();
    if (!/^[1-7]$/.test(v)) return null;
    return Number(v);
  }

  /** Đường dẫn trang riêng của một Part (số Part đã kiểm tra, không lấy chuỗi từ URL). */
  function partUrl(n) {
    const c = course();
    const page = (c && c.PART_PAGE) || "toeic-part.html";
    return page + "?part=" + encodeURIComponent(String(n));
  }
  function courseUrl() { const c = course(); return (c && c.PAGE) || "toeic.html"; }

  /** Kiểm tra và chuẩn hóa một mục Part trong danh_sach_part.json. Sai quy ước → null (bỏ qua mục đó). */
  function normalizePart(p) {
    if (!p || typeof p !== "object") return null;
    const n = Number(p.part);
    if (!Number.isInteger(n) || n < PART_MIN || n > PART_MAX) return null;
    const skill = SKILLS[p.skill] ? p.skill : null;
    if (!skill || SKILLS[skill].parts.indexOf(n) === -1) return null;
    const expectedId = "TOEIC_" + SKILLS[skill].code + "_P" + n;
    if (p.id !== expectedId) return null;
    const expectedRoot = SKILLS[skill].folder + "/PART_" + n + "/";
    if (p.dataRoot !== expectedRoot) console.warn("[TOEIC] dataRoot của " + expectedId + " khác quy ước, dùng " + expectedRoot);
    return {
      id: expectedId,
      part: n,
      skill,
      skillLabel: SKILLS[skill].label,
      label: SKILLS[skill].label + " Part " + n,
      title: String(p.title || ""),
      titleVi: String(p.titleVi || ""),
      description: String(p.description || ""),
      icon: /^[a-z-]{1,20}$/.test(p.icon || "") ? p.icon : "",
      // Trạng thái không hợp lệ → coi như "updating" (an toàn: không cho làm bài).
      status: p.status === "available" ? "available" : "updating",
      // Thư mục dữ liệu chỉ nhận đúng quy ước, không bao giờ lấy từ URL.
      // (tương đối so với DATA_ROOT của khóa, ví dụ LISTENING/PART_1/).
      dataRoot: expectedRoot,
      // (tùy chọn, giai đoạn sau) file JS làm bài riêng của Part. Chỉ nhận file trong assets/js/toeic/parts/.
      module: /^assets\/js\/toeic\/parts\/[a-z0-9-]{1,40}\.js$/.test(p.module || "") ? p.module : ""
    };
  }

  let cache = null;
  /** Tải metadata khóa (một lần mỗi trang). Kết quả: { skills: [...], parts: [...] } theo đúng thứ tự Part. */
  function loadMeta() {
    if (cache) return cache;
    const c = course();
    if (!c || !c.DATA_ROOT || !c.PART_LIST) {
      cache = Promise.reject(new Error("Chưa khai báo khóa Luyện đề TOEIC trong cấu hình."));
      return cache;
    }
    const url = String(c.DATA_ROOT).replace(/\/+$/, "") + "/" + c.PART_LIST;
    cache = fetch(url, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status + " khi đọc " + c.PART_LIST))))
      .then((data) => {
        const seen = {};
        const parts = (data && Array.isArray(data.parts) ? data.parts : [])
          .map(normalizePart)
          .filter((p) => {
            if (!p || seen[p.part]) return false; // trùng số Part → giữ mục đầu tiên
            seen[p.part] = true;
            return true;
          })
          .sort((a, b) => a.part - b.part);
        const skills = Object.keys(SKILLS).map((id) => {
          const s = (data && Array.isArray(data.skills) ? data.skills : []).find((x) => x && x.id === id) || {};
          return {
            id,
            label: SKILLS[id].label,
            title: String(s.title || "TOEIC " + SKILLS[id].label),
            description: String(s.description || ""),
            parts: parts.filter((p) => p.skill === id)
          };
        });
        return { skills, parts };
      });
    return cache;
  }

  function statusBadge(status) {
    const s = STATUS[status] || STATUS.updating;
    return App.el("span", { class: "badge " + s.cls + " toeic-status" }, s.label);
  }

  // ----- Biểu tượng (SVG nét, không cần thư viện) -----
  const SVG_NS = "http://www.w3.org/2000/svg";
  const ICONS = {
    headphones: ["M4 14v-2a8 8 0 0 1 16 0v2", "M4 14h3v6H5a1 1 0 0 1-1-1z", "M20 14h-3v6h2a1 1 0 0 0 1-1z"],
    book: ["M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z", "M4 19V5", "M9 7h6"],
    photo: ["M4 6h16v12H4z", "M4 15l4-4 4 4 3-3 5 5", "M15.5 9.5h.01"],
    qa: ["M4 5h11v8H8l-4 3z", "M15 9h5v8l-3-2h-6v-2"],
    conversation: ["M3 6h10v7H7l-4 3z", "M13 10h8v7l-3-2h-5", "M7 9.5h2"],
    talk: ["M4 10v4h3l5 4V6L7 10z", "M16 9a4 4 0 0 1 0 6", "M18.5 6.5a8 8 0 0 1 0 11"],
    sentence: ["M4 7h16", "M4 12h6", "M14 12h6", "M4 17h10", "M10.5 13.5h3"],
    text: ["M6 3h9l4 4v14H6z", "M14 3v5h5", "M9 12h7", "M9 16h4"],
    reading: ["M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z", "M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"],
    arrow: ["M5 12h14", "M13 6l6 6-6 6"],
    back: ["M19 12H5", "M11 6l-6 6 6 6"],
    home: ["M3 11l9-7 9 7", "M5 10v10h14V10", "M10 20v-6h4v6"],
    clock: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 7v5l3 2"]
  };
  function icon(name, cls) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("class", "toeic-icon" + (cls ? " " + cls : ""));
    (ICONS[name] || ICONS.book).forEach((d) => {
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d);
      svg.append(p);
    });
    return svg;
  }

  // ---------- Đề kế tiếp (nút trên thanh kết quả) ----------
  let tests = [];
  /** Danh sách đề của Part đang mở. Trang Part nạp một lần từ index.json của Part (chỉ có tên đề, không có câu hỏi). */
  function loadTests(dataRoot) {
    return fetch(dataRoot.replace(/\/*$/, "/") + "index.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
      .then((d) => { tests = (Array.isArray(d.tests) ? d.tests : []).filter((t) => Number.isInteger(t.test)).sort((a, b) => a.test - b.test); })
      .catch((e) => console.warn("[TOEIC] Không đọc được danh sách đề để hiện nút đề tiếp theo:", e.message));
  }
  /** { title, href } của đề sau đề đang mở theo hash; null nếu đang ở đề cuối. */
  function nextTest() {
    const m = /^#test-(\d{2})/.exec(location.hash), i = m ? tests.findIndex((t) => t.test === Number(m[1])) : -1, t = i >= 0 ? tests[i + 1] : null;
    return t ? { title: t.title || "Test " + t.test, href: "#test-" + String(t.test).padStart(2, "0") } : null;
  }

  /** Thông báo lỗi thân thiện (không để trang trắng). */
  function errorCard(title, message, actions) {
    return App.el("div", { class: "card toeic-message", role: "alert" },
      App.el("h1", { class: "toeic-message-title" }, title),
      App.el("p", { class: "muted" }, message),
      App.el("div", { class: "btn-row toeic-actions" }, actions || []));
  }

  // ----- Đăng ký module làm bài của từng Part (giai đoạn sau) -----
  const modules = {};
  /** Module làm bài của một Part tự gọi hàm này khi được tải. partId: TOEIC_L_P1 ... TOEIC_R_P7. */
  function registerPartModule(partId, mod) {
    if (!/^TOEIC_[LR]_P[1-7]$/.test(String(partId)) || !mod || typeof mod.mount !== "function") {
      console.warn("[TOEIC] Bỏ qua module không hợp lệ:", partId);
      return false;
    }
    modules[partId] = mod;
    return true;
  }
  function getPartModule(partId) { return Object.prototype.hasOwnProperty.call(modules, partId) ? modules[partId] : null; }

  App.Toeic = {
    COURSE_KEY, PART_MIN, PART_MAX, SKILLS, STATUS,
    course, courseUrl, partUrl, parsePartParam, loadMeta, normalizePart,
    statusBadge, icon, errorCard, loadTests, nextTest,
    registerPartModule, getPartModule
  };
  window.App = App;
})();
