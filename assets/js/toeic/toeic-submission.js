/*
 * GỬI KẾT QUẢ TOEIC VỀ GOOGLE SHEETS (dùng chung cho Part 1–7)
 * -----------------------------------------------------------
 * Module này chỉ làm hai việc:
 *   1. Form "THÔNG TIN HỌC SINH" (họ tên + lớp) trước khi làm bài TOEIC.
 *   2. Sau khi Part đã chấm xong và lưu kết quả trên máy, gửi BẢN TÓM TẮT kết quả
 *      lên Apps Script hiện tại (action "submit_toeic"). Việc gửi độc lập với việc xem kết quả.
 *
 * Không chấm lại bài, không gửi nội dung câu hỏi/đáp án. Mỗi Part chỉ gọi:
 *   - App.ToeicSubmit.ask(...) / App.ToeicSubmit.fields(...)   trước khi bắt đầu lượt làm cả đề
 *   - App.ToeicSubmit.submit(...)  + App.ToeicSubmit.statusNode(...)   sau khi chấm
 *
 * localStorage:
 *   tb-toeic-student-v1               họ tên + lớp lần gần nhất (để điền sẵn form)
 *   tb-toeic-pending-submissions-v1   hàng đợi kết quả chưa được máy chủ xác nhận
 *   tb-toeic-sent-submissions-v1      mã các lượt đã gửi thành công (để hiện trạng thái khi tải lại trang)
 * Xem docs/HUONG-DAN-GOOGLE-SHEETS-TOEIC.md.
 */
(function () {
  "use strict";
  const App = window.App || {};
  const el = App.el;
  const CFG = window.SITE_CONFIG || {};

  const STUDENT_KEY = "tb-toeic-student-v1";
  const QUEUE_KEY = "tb-toeic-pending-submissions-v1";
  const SENT_KEY = "tb-toeic-sent-submissions-v1";
  const SENT_MAX = 300;          // chỉ giữ mã của 300 lượt gửi gần nhất
  const NAME_MAX = 100;
  const COURSE_ID = (CFG.COURSES && CFG.COURSES.toeic && CFG.COURSES.toeic.ID) || "KHOA_LUYEN_DE_TOEIC";
  const CLASSES = Array.isArray(CFG.TOEIC_CLASSES) ? CFG.TOEIC_CLASSES.slice() : [];
  const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  const TIMEOUT_MS = CFG.SUBMIT_TIMEOUT_MS || 45000;
  // Tự gửi lại (khi mở trang TOEIC) giãn dần: 1, 2, 4, 8… phút, tối đa 6 giờ. Nút "Gửi lại kết quả" thì gửi ngay.
  const RETRY_BASE_MS = 60 * 1000;
  const RETRY_MAX_MS = 6 * 60 * 60 * 1000;
  const ONLINE_GAP_MS = 30 * 1000;

  const TEXT = {
    sending: "Đang gửi kết quả...",
    sent: "Đã gửi kết quả cho giáo viên.",
    failed: "Chưa gửi được kết quả. Bài làm của em vẫn được lưu trên thiết bị.",
    failedNoStore: "Chưa gửi được kết quả. Trình duyệt không cho lưu dữ liệu nên em bấm \"Gửi lại kết quả\" trước khi đóng trang.",
    retry: "Gửi lại kết quả"
  };

  const canStore = typeof App.storageAvailable === "function" ? App.storageAvailable() : false;
  const mem = { queue: [], sent: [], student: null };   // dùng khi trình duyệt chặn localStorage
  const inFlight = new Set();
  const listeners = new Set();
  let lastOnlineFlush = 0;

  // ---------- lưu trữ ----------
  function readJson(key, fallback) {
    if (!canStore) return fallback;
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    if (!canStore) return false;
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }
  function getQueue() {
    const q = canStore ? readJson(QUEUE_KEY, []) : mem.queue;
    return Array.isArray(q) ? q.filter((it) => it && it.payload && typeof it.payload.submissionId === "string") : [];
  }
  function setQueue(q) { if (canStore) writeJson(QUEUE_KEY, q); else mem.queue = q; }
  function getSent() {
    const s = canStore ? readJson(SENT_KEY, []) : mem.sent;
    return Array.isArray(s) ? s : [];
  }
  function markSent(id) {
    const s = getSent().filter((x) => x !== id);
    s.push(id);
    while (s.length > SENT_MAX) s.shift();
    if (canStore) writeJson(SENT_KEY, s); else mem.sent = s;
  }
  function findQueued(id) { return getQueue().find((it) => it.payload.submissionId === id) || null; }
  function updateQueued(id, patch) {
    const q = getQueue();
    const it = q.find((x) => x.payload.submissionId === id);
    if (!it) return;
    Object.assign(it, patch);
    setQueue(q);
  }
  function removeQueued(id) { setQueue(getQueue().filter((x) => x.payload.submissionId !== id)); }

  // ---------- học sinh ----------
  function normalizeName(s) {
    let v = String(s == null ? "" : s);
    if (v.normalize) v = v.normalize("NFC");
    return v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  }
  function nameError(name) {
    if (!name) return "Em vui lòng nhập họ và tên.";
    if (name.length > NAME_MAX) return "Họ và tên tối đa " + NAME_MAX + " ký tự.";
    return "";
  }
  function validStudent(s) {
    if (!s || typeof s !== "object") return false;
    const name = normalizeName(s.name);
    return name === s.name && !nameError(name) && CLASSES.indexOf(s.className) !== -1;
  }
  function savedStudent() {
    const s = canStore ? readJson(STUDENT_KEY, null) : mem.student;
    if (!s || typeof s !== "object") return { name: "", className: "" };
    return {
      name: typeof s.name === "string" ? normalizeName(s.name).slice(0, NAME_MAX) : "",
      className: CLASSES.indexOf(s.className) !== -1 ? s.className : ""
    };
  }
  function saveStudent(s) {
    const v = { name: s.name, className: s.className };
    if (canStore) writeJson(STUDENT_KEY, v); else mem.student = v;
  }

  /**
   * Ghi tên + lớp người làm vào một lượt TRƯỚC khi Part lưu lịch sử trên máy, để trang Việc học của tôi không hiện
   * bài của bạn khác dùng chung máy. Lượt luyện lại không hỏi tên nên lấy theo lượt gốc. Không biết chắc thì để trống.
   */
  function stampOwner(att, draft, list) {
    let s = draft && draft.student;
    if (!validStudent(s) && att.mode === "retry") {
      const all = (Array.isArray(list) ? list : []).filter((a) => a && a.attemptId);
      const from = draft && draft.settings && draft.settings.from;
      const src = (from && all.find((a) => a.attemptId === from)) || all.filter((a) => a.mode !== "retry").pop();
      s = src && src.student;
    }
    if (validStudent(s)) att.student = { name: s.name, className: s.className };
  }

  function pad2(n) { return String(n).padStart(2, "0"); }
  function testLabel(part, testNumber) {
    return "TOEIC " + (part <= 4 ? "Listening" : "Reading") + " – Part " + part + " – Test " + pad2(testNumber);
  }

  const lmsStudent = () => ({ name: normalizeName(window.LMS.identity.name), className: window.LMS.identity.className });
  let fieldSeq = 0;
  /* Khối nhập thông tin (dùng trong màn hình bắt đầu của Part 5–7 và trong ask()).
     read(): kiểm tra, hiện lỗi, lưu tb-toeic-student-v1; trả về {name, className} hoặc null. */
  function fields(opts) {
    const o = opts || {};
    if (window.LMS && window.LMS.on) {
      const me = lmsStudent();
      return { node: el("p", { class: "tsub-note" }, "Học sinh: " + me.name + " · " + me.className), read: () => me, focus: () => {} };
    }
    const n = ++fieldSeq;
    const prev = savedStudent();
    const nameId = "tsub-name-" + n, classId = "tsub-class-" + n;
    const nameErrId = nameId + "-err", classErrId = classId + "-err";
    const nameInput = el("input", { class: "input", id: nameId, type: "text", maxlength: String(NAME_MAX), autocomplete: "name",
      placeholder: "Nhập họ và tên của em", "aria-describedby": nameErrId, spellcheck: "false" });
    nameInput.value = prev.name;
    const classSelect = el("select", { class: "input", id: classId, "aria-describedby": classErrId },
      el("option", { value: "" }, "-- Chọn lớp của em --"),
      CLASSES.map((c) => el("option", { value: c }, c)));
    classSelect.value = prev.className; // điền sẵn lựa chọn lần trước, học sinh vẫn phải bấm xác nhận
    const nameErr = el("div", { class: "field-error", id: nameErrId, role: "alert" });
    const classErr = el("div", { class: "field-error", id: classErrId, role: "alert" });
    const node = el("section", { class: "tsub-card", "aria-labelledby": "tsub-title-" + n },
      el("h2", { class: "tsub-title", id: "tsub-title-" + n }, "THÔNG TIN HỌC SINH"),
      el("p", { class: "tsub-desc" }, "Vui lòng nhập đầy đủ thông tin trước khi bắt đầu làm bài."),
      o.part ? el("p", { class: "tsub-test" }, testLabel(o.part, o.testNumber)) : null,
      o.note ? el("p", { class: "tsub-note" }, o.note) : null,
      el("div", { class: "form-group" }, el("label", { for: nameId }, "Họ và tên *"), nameInput, nameErr),
      el("div", { class: "form-group" }, el("label", { for: classId }, "Lớp *"), classSelect, classErr));
    const clearErr = (input, err) => { err.textContent = ""; input.removeAttribute("aria-invalid"); };
    nameInput.addEventListener("input", () => clearErr(nameInput, nameErr));
    classSelect.addEventListener("change", () => clearErr(classSelect, classErr));
    function read() {
      const name = normalizeName(nameInput.value);
      const className = classSelect.value;
      const ne = nameError(name);
      const ce = CLASSES.indexOf(className) === -1 ? "Em vui lòng chọn lớp của mình." : "";
      nameErr.textContent = ne; classErr.textContent = ce;
      if (ne) nameInput.setAttribute("aria-invalid", "true"); else nameInput.removeAttribute("aria-invalid");
      if (ce) classSelect.setAttribute("aria-invalid", "true"); else classSelect.removeAttribute("aria-invalid");
      if (ne || ce) { (ne ? nameInput : classSelect).focus(); return null; }
      nameInput.value = name;
      const s = { name, className };
      saveStudent(s);
      return s;
    }
    return { node, read, focus: () => (nameInput.value ? classSelect : nameInput).focus() };
  }

  /* Màn hình nhập thông tin độc lập (Part 1–4, và bài làm dở cũ chưa có thông tin học sinh ở mọi Part).
     Không bắt đầu lượt làm, không phát audio, không bấm giờ cho đến khi thông tin hợp lệ. */
  function ask(container, opts, onOk) {
    const o = opts || {};
    if (window.LMS && window.LMS.on) return onOk(lmsStudent()); // [LMS] tên và lớp lấy từ tài khoản, không hỏi lại
    const f = fields({ part: o.part, testNumber: o.testNumber,
      note: o.resumed ? "Em đang có bài làm dở của đề này. Sau khi xác nhận thông tin, em làm tiếp từ chỗ đã dừng." : "" });
    const form = el("form", { class: "card tsub-form", novalidate: true },
      f.node,
      el("div", { class: "btn-row tsub-actions" },
        el("button", { class: "btn", type: "submit" }, o.resumed ? "Tiếp tục làm bài" : "Bắt đầu làm bài"),
        backButton(o.onBack)));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const s = f.read();
      if (s) onOk(s);
    });
    container.innerHTML = "";
    container.append(form);
    window.scrollTo(0, 0);
    f.focus();
  }

  function backButton(onBack) {
    return el("button", { class: "btn btn-ghost", type: "button", onclick: () => {
      if (typeof onBack === "function") onBack();
      else location.hash = "#";
    } }, "Quay lại");
  }

  // ---------- gửi kết quả ----------
  function uniqSortedInts(list) {
    const seen = {};
    const out = [];
    (list || []).forEach((x) => { const n = Number(x); if (Number.isInteger(n) && n > 0 && !seen[n]) { seen[n] = 1; out.push(n); } });
    return out.sort((a, b) => a - b);
  }

  function buildPayload(info) {
    return {
      action: "submit_toeic",
      courseId: COURSE_ID,
      submissionId: String(info.attemptId),
      studentName: info.student.name,
      className: info.student.className,
      part: Number(info.part),
      testNumber: Number(info.testNumber),
      submittedAt: info.submittedAt || new Date().toISOString(),
      correctCount: Number(info.correct),
      totalQuestions: Number(info.total),
      wrongQuestions: uniqSortedInts(info.wrong)
    };
  }

  /* Gọi một lần sau khi Part chấm xong và đã lưu kết quả trên máy (chỉ lượt làm cả đề).
     info: {attemptId, part, testNumber, student, submittedAt, correct, total, wrong:[số câu gốc]} */
  function submit(info) {
    try {
      if (!info || !info.attemptId || !validStudent(info.student)) return false;
      const id = String(info.attemptId);
      if (getSent().indexOf(id) !== -1 || findQueued(id)) { send(id); return true; } // nộp trùng: không tạo bản ghi mới
      const item = { payload: buildPayload(info), queuedAt: new Date().toISOString(), tries: 0, lastTry: 0 };
      const q = getQueue();
      q.push(item);
      setQueue(q); // lưu vào hàng đợi TRƯỚC khi gửi
      send(id);
      return true;
    } catch (e) {
      return false; // không bao giờ làm hỏng màn hình kết quả
    }
  }

  async function send(id) {
    if (inFlight.has(id)) return;
    const item = findQueued(id);
    if (!item) { notify(); return; }
    const url = String(CFG.APPS_SCRIPT_URL || "").trim();
    inFlight.add(id);
    notify();
    let ok = false, code = "";
    if (!URL_RE.test(url)) code = "NOT_CONFIGURED";
    else if (typeof fetch !== "function") code = "NO_FETCH";
    else {
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" }, // giống hai khóa cũ: tránh CORS preflight
          body: JSON.stringify(item.payload),
          redirect: "follow",
          signal: ctrl ? ctrl.signal : undefined
        });
        const result = await res.json();
        if (result && result.ok === true && result.submissionId === id) ok = true;
        else code = String((result && (result.error || result.code)) || "BAD_RESPONSE").slice(0, 40);
      } catch (e) {
        code = e && e.name === "AbortError" ? "TIMEOUT" : "NETWORK";
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    if (ok) { markSent(id); removeQueued(id); } // chỉ xóa khỏi hàng đợi khi máy chủ xác nhận
    else updateQueued(id, { tries: (Number(item.tries) || 0) + 1, lastTry: Date.now(), lastError: code });
    inFlight.delete(id);
    notify();
  }

  // Gửi lại các kết quả còn trong hàng đợi (khi mở trang TOEIC / khi có mạng trở lại). Gửi lần lượt, không lặp.
  async function flush(ignoreBackoff) {
    const now = Date.now();
    const due = getQueue().filter((it) => {
      if (ignoreBackoff) return true;
      const wait = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * Math.pow(2, Math.max(0, (Number(it.tries) || 0) - 1)));
      return !it.lastTry || now - Number(it.lastTry) >= wait;
    });
    for (const it of due) await send(it.payload.submissionId);
  }

  function state(id) {
    if (!id) return null;
    if (inFlight.has(id)) return "sending";
    if (getSent().indexOf(id) !== -1) return "sent";
    const it = findQueued(id);
    if (!it) return null;
    return it.tries ? "failed" : "sending";
  }

  function notify() { listeners.forEach((fn) => { try { fn(); } catch (e) { /* bỏ qua */ } }); }

  /* Dòng trạng thái gửi + nút "Gửi lại kết quả" cho màn hình kết quả.
     Trả về null nếu lượt này không có bản gửi (bài cũ, lượt luyện lại, xem lịch sử trước khi có chức năng này). */
  function statusNode(attemptId) {
    const id = attemptId ? String(attemptId) : "";
    if (!state(id)) return null;
    const box = el("div", { class: "tsub-status", role: "status", "aria-live": "polite" });
    const render = () => {
      if (!box.isConnected && box.dataset.mounted) { listeners.delete(render); return; }
      const st = state(id);
      box.className = "tsub-status is-" + (st || "none");
      box.innerHTML = "";
      if (!st) return;
      box.append(el("span", { class: "tsub-dot", "aria-hidden": "true" }),
        el("span", { class: "tsub-msg" }, st === "sending" ? TEXT.sending : st === "sent" ? TEXT.sent : (canStore ? TEXT.failed : TEXT.failedNoStore)));
      if (st === "failed") {
        box.append(el("button", { class: "btn btn-outline btn-sm tsub-retry", type: "button", onclick: () => send(id) }, TEXT.retry));
      }
    };
    render();
    listeners.add(render);
    // đánh dấu đã gắn vào trang để render() tự gỡ khi trang chuyển màn hình
    setTimeout(() => { box.dataset.mounted = "1"; }, 0);
    return box;
  }

  window.addEventListener("online", () => {
    if (Date.now() - lastOnlineFlush < ONLINE_GAP_MS) return;
    lastOnlineFlush = Date.now();
    flush(true);
  });
  // Khi mở trang TOEIC: thử gửi lại các kết quả còn tồn (đã đến hạn), sau khi trang tải xong.
  setTimeout(() => { if (typeof navigator === "undefined" || navigator.onLine !== false) flush(false); }, 1500);

  App.ToeicSubmit = {
    CLASSES, STUDENT_KEY, QUEUE_KEY, SENT_KEY,
    validStudent, normalizeName, testLabel,
    fields, ask, submit, statusNode, flush, stampOwner,
    _state: state
  };
  window.App = App;
})();
