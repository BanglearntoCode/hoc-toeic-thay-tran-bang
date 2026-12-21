/*
 * READING PART 7 – READING COMPREHENSION (ĐỌC HIỂU) – module làm bài
 * =====================================================================
 * Được toeic-part.js tải khi mở toeic-part.html?part=7 (danh_sach_part.json: status "available",
 * module "assets/js/toeic/parts/part-7.js"). Chỉ đăng ký qua App.Toeic.registerPartModule.
 * Dùng lại giao diện Part 1–6 (lớp p1-, p2-, p3-, p5-, p6- trong toeic.css) + lớp p7-….
 *
 * Dữ liệu (data/KHOA_LUYEN_DE_TOEIC/READING/PART_7/), sinh từ gói giáo viên (export.py), KHÔNG sửa tay:
 *   index.json               tests[] {testId, version, totalQuestions, totalPassages, questions, answers}
 *   test_XX/questions.json   {testId, version, passages[] {id, position, kind, questionIds, reviewStatus,
 *                               blocks[] {type: "paragraph", text} | {type: "table", rows: [[ô, ô...], ...]}},
 *                             questions[] {id, passageId, number, question, options {A,B,C,D}}}
 *   test_XX/answers.json     {testId, version, status, answers {id: {correctAnswer, needsReview}}}
 * Bài đọc là VĂN BẢN (không còn ảnh/PDF): renderBlocks() dựng <p>/<table> bằng textContent, không dùng innerHTML.
 * URL: indexURL tuyệt đối → questionsURL = new URL(t.questions, indexURL), answersURL = new URL(t.answers, indexURL).
 *      answers.json CHỈ tải khi nộp bài (hoặc xem lại bài đã nộp).
 *      Web tĩnh: ai cũng mở được answers.json qua mạng, chỉ dùng luyện tập.
 * Nháp/lịch sử của bản ảnh cũ: LEGACY ghi phiên bản cũ + dấu vân tay nội dung (ID nhóm, ID/số/nội dung câu,
 *      phương án, khóa). Chỉ chuyển khi dấu vân tay của đề vừa tải trùng khớp; bản nháp cũ được sao lưu trước.
 *
 * Chấm điểm: score(paper, key, picks) – chuyển nguyên quy tắc từ score.mjs của gói.
 * Đảo (tùy chọn khi bắt đầu lượt mới): đảo nguyên nhóm (giữ câu trong nhóm đi cùng tài liệu) và/hoặc đảo phương án
 *   (lưu một lần mảng mã gốc của từng câu). Radio: name = q.id, value = mã gốc.
 *
 * Màn hình (hash):  (trống) danh sách · #test-01 làm bài (hoặc màn bắt đầu) · #test-01-ket-qua lượt gần nhất
 *                   #test-01-luot-N lượt N · #test-01-luyen-lai luyện lại câu sai/bỏ trống
 * Lưu trên trình duyệt (website chưa có tài khoản học sinh, nên "người dùng" = trình duyệt):
 *   tb-toeic-draft-v1-TOEIC_R_P7-<testId>[-retry]   nháp (testId, version, attemptId, nhóm, thứ tự, picks, cờ,
 *                                                   nhóm đang xem, câu đang làm, thời gian)
 *   tb-toeic-history-v1-TOEIC_R_P7                  lịch sử đã nộp (mỗi lượt riêng, chống ghi trùng theo attemptId)
 */
(function () {
  "use strict";

  const App = window.App || {};
  if (!App.Toeic || !App.el) return;
  const { el, Toeic } = App;

  const PART_ID = "TOEIC_R_P7";
  const CODES = ["A", "B", "C", "D"];
  const DRAFT_PREFIX = "tb-toeic-draft-v1-" + PART_ID + "-";
  const HISTORY_KEY = "tb-toeic-history-v1-" + PART_ID;
  const MAX_HISTORY_PER_TEST = 30;
  const CAN_STORE = typeof App.storageAvailable === "function" ? App.storageAvailable() : false;
  const KEY_LABEL = "Đáp án tham khảo";
  const PRACTICE_MSG = KEY_LABEL + ", chưa đối chiếu đáp án chính thức";
  const KIND = { single: "Một văn bản", double: "Nhiều văn bản" };
  const FONT_KEY = "tb-toeic-p7-font-v1"; // cỡ chữ bài đọc (px), giữ giữa các nhóm/đề và khi tải lại
  const FONT_MIN = 14, FONT_MAX = 26, FONT_DEFAULT = 17;
  const OCR_NOTE = "Văn bản nhận dạng từ bản in, chưa được đối chiếu từng chữ.";
  const BACKUP_PREFIX = "tb-toeic-draft-backup-v1-" + PART_ID + "-";

  // Bản ảnh cũ → bản văn bản: [phiên bản cũ, dấu vân tay đề, dấu vân tay khóa]. Đã đối chiếu: cùng ID nhóm,
  // ID câu, số câu, nội dung câu, 4 phương án và khóa. Dấu vân tay được kiểm lại khi tải đề/khóa.
  const LEGACY = {
    P7_T01: ["a050502d01d84ff1", "575fd04ca9c26ea8", "b712606512cf02fb"],
    P7_T02: ["0e1ab97bd61ae226", "8207ea202db64767", "dd9a07d33fa00f7e"],
    P7_T03: ["029164495eaa393d", "c10d95d25e6f3549", "6fd0db9d57c2d797"],
    P7_T04: ["df945326c5240540", "07bba7f021c41ba2", "58db91765e774136"],
    P7_T05: ["1662a8731d2f9fbf", "ebdfb86b8498162b", "2d5725a229172f60"],
    P7_T06: ["142897bbdeb88b64", "4773dea8e1603481", "aed567121f52a865"],
    P7_T07: ["3e6a198d4b3ad818", "1e3ff0946f3ba070", "8af55f39c5c81777"],
    P7_T08: ["1e69155b1e7cb3d3", "b5bb4b4017082bab", "317d9bc97fa8a268"],
    P7_T09: ["09552e952920755c", "d56d9640848b8a0d", "3b3989cf59a61218"],
    P7_T10: ["7fe94baf56234c41", "2cdea7294ddbdd8a", "9984132ef02c2aab"]
  };
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }
  function paperPrint(testId, passages, byId) {
    const parts = [testId];
    passages.forEach((p) => {
      parts.push(p.id + ":" + p.questionIds.join(","));
      p.questionIds.forEach((id) => { const q = byId.get(id); parts.push([q.id, q.number, q.passageId, q.question, q.options.A, q.options.B, q.options.C, q.options.D].join("\u0001")); });
    });
    return hash(parts.join("\u0002"));
  }
  function keyPrint(k) {
    return hash(Object.keys(k.answers).sort().map((id) => id + "=" + (k.answers[id] && k.answers[id].correctAnswer) + (k.answers[id] && k.answers[id].needsReview ? "!" : "")).join("\u0002"));
  }
  /** Phiên bản cũ `v` có cùng nội dung câu hỏi (và khóa, nếu truyền k) với đề đang tải không. */
  function legacyOk(paper, v, k) {
    const L = LEGACY[paper.testId];
    return !!(L && v === L[0] && paper.print === L[1] && (!k || keyPrint(k) === L[2]));
  }

  /** Dựng bài đọc từ blocks đúng thứ tự: đoạn văn (giữ xuống dòng) và bảng (mỗi hàng là mảng ô). Chỉ textContent. */
  function renderBlocks(container, blocks, label) {
    const frag = document.createDocumentFragment();
    let nTable = 0;
    blocks.forEach((b) => {
      if (b.type === "paragraph") {
        const p = document.createElement("p");
        p.className = "p7-para";
        p.textContent = b.text;
        frag.append(p);
      } else if (b.type === "table") {
        nTable++;
        const wrap = document.createElement("div");
        wrap.className = "p7-tbl-wrap";
        wrap.tabIndex = 0;
        wrap.setAttribute("role", "region");
        wrap.setAttribute("aria-label", "Bảng " + nTable + (label ? " – " + label : "") + " (cuộn ngang nếu bảng rộng)");
        const table = document.createElement("table");
        table.className = "p7-tbl";
        const body = table.createTBody();
        b.rows.forEach((row) => {
          const tr = body.insertRow();
          row.forEach((v) => { const td = tr.insertCell(); td.textContent = v; if (v.length > 32) td.className = "p7-td-long"; });
        });
        wrap.append(table);
        frag.append(wrap);
      }
    });
    container.replaceChildren(frag);
    return container;
  }
  function readFont() {
    const raw = readJson(FONT_KEY);
    const v = typeof raw === "number" ? raw : NaN;
    return Number.isFinite(v) ? Math.max(FONT_MIN, Math.min(FONT_MAX, Math.round(v))) : FONT_DEFAULT;
  }

  // ================= Chấm điểm (chuyển từ score.mjs, cùng quy tắc) =================
  function score(paper, key, picks) {
    picks = picks || {};
    if (!paper.version || paper.version !== key.version || !paper.testId || paper.testId !== key.testId || !(paper.questions && paper.questions.length)) throw Error("Sai đề hoặc phiên bản");
    const result = { correct: 0, wrong: 0, blank: 0, total: paper.questions.length, details: [] }, seen = new Set();
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    for (const q of paper.questions) {
      const answer = key.answers[q.id], selected = picks[q.id] != null ? picks[q.id] : null;
      if (seen.has(q.id) || !answer || !has(q.options, answer.correctAnswer) || (selected !== null && !has(q.options, selected))) throw Error("Dữ liệu không hợp lệ " + q.id);
      seen.add(q.id);
      const status = selected === null ? "blank" : selected === answer.correctAnswer ? "correct" : "wrong";
      result[status]++;
      result.details.push(Object.assign({ id: q.id, selected, status }, answer, { answerText: q.options[answer.correctAnswer] }));
    }
    result.percent = 100 * result.correct / result.total;
    return result;
  }

  // ================= Lưu trữ =================
  function readJson(key) {
    if (!CAN_STORE) return null;
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function writeJson(key, value) {
    if (!CAN_STORE) return false;
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function removeKey(key) { if (CAN_STORE) try { localStorage.removeItem(key); } catch (e) { /* bỏ qua */ } }
  const draftKey = (testId, mode) => DRAFT_PREFIX + testId + (mode === "retry" ? "-retry" : "");
  /** Sao lưu nháp của phiên bản cũ (một bản cho mỗi khóa nháp + phiên bản, không ghi đè bản đã có). */
  function backupDraft(key, d) {
    const bk = BACKUP_PREFIX + key.slice(DRAFT_PREFIX.length) + "-" + d.version;
    if (!readJson(bk)) writeJson(bk, Object.assign({ backedUpAt: new Date().toISOString() }, d));
  }
  function readHistory() {
    const h = readJson(HISTORY_KEY);
    return h && typeof h === "object" && !Array.isArray(h) ? h : {};
  }
  function attemptsOf(testId) {
    const list = readHistory()[testId];
    return (Array.isArray(list) ? list : []).filter((a) => a && a.attemptId && a.testId === testId);
  }
  function saveAttempt(att) {
    const h = readHistory();
    const list = Array.isArray(h[att.testId]) ? h[att.testId] : [];
    if (list.some((a) => a && a.attemptId === att.attemptId)) return "dup"; // chống ghi trùng
    list.push(att);
    h[att.testId] = list.slice(-MAX_HISTORY_PER_TEST);
    return writeJson(HISTORY_KEY, h) ? "ok" : "fail";
  }
  const uid = () => (typeof App.uid === "function" ? App.uid() : String(Date.now()) + Math.random().toString(16).slice(2));
  function shuffled(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ================= Tải dữ liệu =================
  let indexURL = "", baseDir = "", indexPromise = null;
  const paperCache = {}, keyCache = {};
  let inflight = null; // AbortController của request đang chạy cho màn hiện tại

  async function fetchJson(url, signal) {
    let res;
    try { res = await fetch(url, { cache: "no-cache", signal }); }
    catch (e) { if (e && e.name === "AbortError") throw e; throw new Error("Không kết nối được tới máy chủ."); }
    if (!res.ok) throw new Error("Máy chủ trả về lỗi " + res.status + ".");
    try { return await res.json(); }
    catch (e) { if (e && e.name === "AbortError") throw e; throw new Error("Dữ liệu không đúng định dạng JSON."); }
  }
  function resolveInside(rel, from, dir) {
    if (typeof rel !== "string" || !rel) throw new Error("Thiếu đường dẫn tài nguyên.");
    const u = new URL(rel, from);
    if (!u.href.startsWith(dir || baseDir)) throw new Error("Đường dẫn tài nguyên không hợp lệ: " + rel);
    return u.href;
  }
  const isText = (v) => typeof v === "string" && v.trim() !== "";
  function bad(msg) { throw new Error("Dữ liệu đề không hợp lệ: " + msg + "."); }

  function loadIndex() {
    if (indexPromise) return indexPromise;
    indexPromise = fetchJson(indexURL).then((idx) => {
      const tests = (idx && Array.isArray(idx.tests) ? idx.tests : [])
        .filter((t) => t && /^P7_T\d{2}$/.test(t.testId) && isText(t.version) && Number.isInteger(t.test) && isText(t.questions) && isText(t.answers))
        .map((t) => ({
          testId: t.testId,
          version: t.version,
          number: t.test,
          slug: String(t.test).padStart(2, "0"),
          title: String(t.title || "Test " + String(t.test).padStart(2, "0")),
          totalQuestions: Number(t.totalQuestions) || 0,
          totalPassages: Number(t.totalPassages) || 0,
          questionsURL: resolveInside(t.questions, indexURL),
          answersURL: resolveInside(t.answers, indexURL)
        }))
        .sort((a, b) => a.number - b.number);
      if (!tests.length) throw new Error("Danh sách đề trống.");
      return { tests };
    });
    indexPromise.catch(() => { indexPromise = null; });
    return indexPromise;
  }

  /** Kiểm tra blocks của một nhóm: đoạn văn có text, bảng là mảng hàng, mỗi hàng là mảng ô văn bản. */
  function checkBlocks(ps, where) {
    if (!Array.isArray(ps.blocks) || !ps.blocks.length) bad(where + " thiếu nội dung bài đọc (blocks)");
    return ps.blocks.map((b, k) => {
      const at = where + ", khối " + (k + 1);
      if (!b || typeof b !== "object") bad(at + " không đọc được");
      if (b.type === "paragraph") {
        if (typeof b.text !== "string" || !b.text.trim()) bad(at + " là đoạn văn nhưng không có chữ");
        return { type: "paragraph", text: b.text };
      }
      if (b.type === "table") {
        if (!Array.isArray(b.rows) || !b.rows.length || !b.rows.every((r) => Array.isArray(r) && r.length && r.every((c) => typeof c === "string")))
          bad(at + " là bảng nhưng hàng/ô không đúng cấu trúc");
        return { type: "table", rows: b.rows.map((r) => r.slice()) };
      }
      bad(at + " có loại không hỗ trợ (" + String(b.type) + ")");
    });
  }

  /** Tải và kiểm tra questions.json: testId, version, nhóm – câu khớp nhau, bài đọc văn bản hợp lệ, đủ 4 lựa chọn. */
  function loadPaper(test, signal) {
    if (paperCache[test.testId]) return paperCache[test.testId];
    const p = fetchJson(test.questionsURL, signal).then((d) => {
      if (!d || typeof d !== "object") bad("không đọc được nội dung");
      if (d.testId !== test.testId) bad("mã đề không khớp (" + d.testId + ")");
      if (d.version !== test.version) bad("phiên bản đề không khớp danh sách");
      if (!Array.isArray(d.questions) || !d.questions.length) bad("không có câu hỏi");
      if (!Array.isArray(d.passages) || !d.passages.length) bad("không có nhóm tài liệu");
      const byId = new Map();
      d.questions.forEach((q, i) => {
        if (!q || !isText(q.id)) bad("câu thứ " + (i + 1) + " thiếu mã");
        if (byId.has(q.id)) bad("mã câu bị trùng " + q.id);
        if (!Number.isInteger(q.number)) bad("câu " + q.id + " thiếu số câu");
        if (!isText(q.passageId)) bad("câu " + q.number + " thiếu mã nhóm");
        if (!isText(q.question)) bad("câu " + q.number + " thiếu nội dung câu hỏi");
        const o = q.options;
        if (!o || typeof o !== "object" || Array.isArray(o) || Object.keys(o).length !== 4 || !CODES.every((c) => isText(o[c]))) bad("câu " + q.number + " cần đúng 4 lựa chọn A–D");
        byId.set(q.id, { id: q.id, number: q.number, passageId: q.passageId, question: q.question, options: { A: o.A, B: o.B, C: o.C, D: o.D } });
      });
      const pSeen = new Set(), owner = new Map();
      const passages = d.passages.map((ps, i) => {
        if (!ps || !isText(ps.id)) bad("nhóm thứ " + (i + 1) + " thiếu mã");
        if (pSeen.has(ps.id)) bad("mã nhóm bị trùng " + ps.id);
        pSeen.add(ps.id);
        if (!isText(ps.kind)) bad("nhóm " + ps.id + " thiếu loại");
        if (!Array.isArray(ps.questionIds) || !ps.questionIds.length) bad("nhóm " + ps.id + " không có câu hỏi");
        const blocks = checkBlocks(ps, "đề " + test.testId + ", nhóm " + ps.id + " (câu " + ps.questionIds.map((id) => byId.has(id) ? byId.get(id).number : id).join(", ") + ")");
        ps.questionIds.forEach((id) => {
          const q = byId.get(id);
          if (!q) bad("nhóm " + ps.id + " nhắc tới câu không có " + id);
          if (owner.has(id)) bad("câu " + id + " thuộc nhiều nhóm");
          owner.set(id, ps.id);
          if (q.passageId !== ps.id) bad("câu " + q.number + " có passageId không khớp nhóm " + ps.id);
        });
        return { id: ps.id, position: Number.isFinite(ps.position) ? ps.position : i + 1, kind: ps.kind, blocks,
          reviewStatus: isText(ps.reviewStatus) ? ps.reviewStatus : "", questionIds: ps.questionIds.slice() };
      }).sort((a, b) => a.position - b.position);
      byId.forEach((q) => { if (!owner.has(q.id)) bad("câu " + q.number + " không thuộc nhóm nào"); });
      if (test.totalQuestions && byId.size !== test.totalQuestions) bad("số câu (" + byId.size + ") khác danh sách (" + test.totalQuestions + ")");
      if (test.totalPassages && passages.length !== test.totalPassages) bad("số nhóm (" + passages.length + ") khác danh sách (" + test.totalPassages + ")");
      const ordered = [];
      passages.forEach((ps, i) => { ps.no = i + 1; ps.questionIds.forEach((id) => ordered.push(byId.get(id))); });
      const pById = new Map(passages.map((x) => [x.id, x]));
      return { test, testId: d.testId, version: d.version, passages, pById, questions: ordered, byId, print: paperPrint(d.testId, passages, byId) };
    });
    paperCache[test.testId] = p;
    p.catch(() => { delete paperCache[test.testId]; });
    return p;
  }

  /** Tải answers.json – chỉ gọi khi nộp bài hoặc xem lại bài đã nộp. */
  function loadKey(test, signal) {
    if (keyCache[test.testId]) return keyCache[test.testId];
    const p = fetchJson(test.answersURL, signal).then((k) => {
      if (!k || typeof k !== "object" || !k.answers || typeof k.answers !== "object") bad("tệp đáp án không đúng cấu trúc");
      if (k.testId !== test.testId || k.version !== test.version) bad("tệp đáp án không khớp mã đề hoặc phiên bản");
      return k;
    });
    keyCache[test.testId] = p;
    p.catch(() => { delete keyCache[test.testId]; });
    return p;
  }

  // ================= Tiện ích =================
  function fmtDate(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
  }
  function fmtDuration(ms) {
    const s = Math.max(0, Math.round((ms || 0) / 1000));
    return Math.floor(s / 60) + " phút " + String(s % 60).padStart(2, "0") + " giây";
  }
  const pct = (r) => Math.round(r.percent * 10) / 10;
  const fmtScore = (a) => a.score.correct + "/" + a.score.total + " (" + pct(a.score) + "%)";
  function appendAll(parent, ...nodes) { parent.append(...nodes.flat().filter((n) => n != null && n !== false)); }
  const range = (paper, ids) => { const n = ids.map((id) => paper.byId.get(id).number); return n.length > 1 ? n[0] + "–" + n[n.length - 1] : String(n[0]); };

  /** Bài đọc của một nhóm: <article lang="en"> chứa đoạn văn và bảng thật, chọn/sao chép được. */
  function passageText(ps, label) {
    const art = el("article", { class: "p7-text", lang: "en", "data-pid": ps.id });
    return renderBlocks(art, ps.blocks, label);
  }
  const ocrNote = (ps) => ps.reviewStatus === "ocr_unverified" ? el("p", { class: "p7-ocr-note muted" }, OCR_NOTE) : null;
  /** Nút A− / cỡ chữ / A+ (14–26 px) cho bài đọc và bảng; áp dụng qua biến CSS --p7-fs trên `target()`. */
  function fontTools(targets) {
    const val = el("span", { class: "p7-fs-val", "aria-live": "polite" });
    const minus = el("button", { class: "btn btn-sm btn-ghost p7-fs-btn", type: "button", "aria-label": "Giảm cỡ chữ bài đọc" }, "A−");
    const plus = el("button", { class: "btn btn-sm btn-ghost p7-fs-btn", type: "button", "aria-label": "Tăng cỡ chữ bài đọc" }, "A+");
    const apply = (px) => {
      fontPx = Math.max(FONT_MIN, Math.min(FONT_MAX, px));
      writeJson(FONT_KEY, fontPx);
      targets().forEach((t) => t.style.setProperty("--p7-fs", fontPx + "px"));
      val.textContent = fontPx + " px";
      minus.disabled = fontPx <= FONT_MIN;
      plus.disabled = fontPx >= FONT_MAX;
    };
    minus.addEventListener("click", () => apply(fontPx - 1));
    plus.addEventListener("click", () => apply(fontPx + 1));
    const node = el("div", { class: "p7-fs", role: "group", "aria-label": "Cỡ chữ bài đọc" }, el("span", { class: "p7-fs-label" }, "Cỡ chữ"), minus, val, plus);
    return { node, apply: () => apply(fontPx) };
  }
  function groupHead(ps, total, paper, ids, tag) {
    return el("div", { class: "p6-p-head" },
      el(tag || "h3", { class: "p6-p-title", tabindex: "-1" }, "Nhóm " + ps.no + (total ? "/" + total : "") + " · Câu " + range(paper, ids)),
      el("span", { class: "p6-genre" }, KIND[ps.kind] || ps.kind));
  }

  // ================= Bộ điều khiển =================
  let C = null, session = null, routeToken = 0;
  let fontPx = FONT_DEFAULT; // cỡ chữ bài đọc, đọc lại từ localStorage khi mount

  function mount(container, part, ctx) {
    C = { container, ctx: ctx || {} };
    indexURL = new URL(String(C.ctx.dataRoot || "").replace(/\/*$/, "/") + "index.json", document.baseURI).href;
    baseDir = new URL(".", indexURL).href;
    fontPx = readFont();
    window.addEventListener("hashchange", route);
    window.addEventListener("pagehide", () => { if (session && session.persist) session.persist(); });
    route();
  }

  function parseHash() {
    const m = /^#test-(\d{2})(?:-(luyen-lai|ket-qua|luot-(\d{1,3})))?$/.exec(location.hash || "");
    if (!m) return { view: "list" };
    if (!m[2]) return { view: "test", slug: m[1], mode: "full" };
    if (m[2] === "luyen-lai") return { view: "test", slug: m[1], mode: "retry" };
    return { view: "result", slug: m[1], attempt: m[3] ? Number(m[3]) : 0 };
  }
  const hashFor = (test, kind, n) => "#test-" + test.slug + (kind === "retry" ? "-luyen-lai" : kind === "result" ? (n ? "-luot-" + n : "-ket-qua") : "");
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  function teardown() {
    if (inflight) { try { inflight.abort(); } catch (e) { /* bỏ qua */ } inflight = null; } // hủy request cũ
    if (!session) return;
    try { if (session.persist) session.persist(); } catch (e) { /* bỏ qua */ } // lưu nháp trước khi đổi đề
    try { if (session.cleanup) session.cleanup(); } catch (e) { /* bỏ qua */ }
    session = null;
  }

  function route() {
    teardown();
    const token = ++routeToken;
    const r = parseHash();
    if (r.view === "list") return showList(token);
    showLoading(r.view === "result" ? "Đang tải kết quả..." : "Đang tải đề...");
    const ac = (inflight = typeof AbortController === "function" ? new AbortController() : null);
    const signal = ac ? ac.signal : undefined;
    loadIndex().then(({ tests }) => {
      if (token !== routeToken) return;
      const test = tests.find((t) => t.slug === r.slug);
      if (!test) return showError("Không tìm thấy đề", "Đường dẫn không đúng. Em quay về danh sách và chọn lại đề nhé.", null);
      return loadPaper(test, signal).then((paper) => {
        if (token !== routeToken) return; // đã chuyển sang màn khác: bỏ kết quả cũ
        if (r.view === "result") return showResult(paper, r.attempt, null, token);
        showTest(paper, r.mode);
      });
    }).catch((e) => {
      if (token !== routeToken || (e && e.name === "AbortError")) return;
      console.error("[TOEIC Part 7]", e);
      showError("Không tải được dữ liệu", e.message + " Bài làm dở (nếu có) vẫn được giữ. Em kiểm tra mạng rồi bấm Thử lại nhé.", route);
    });
  }

  function setFocus(on) { if (C.ctx.setFocus) C.ctx.setFocus(on); if (on) window.scrollTo(0, 0); }
  function showLoading(msg) {
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state", role: "status" }, el("span", { class: "p1-spinner", "aria-hidden": "true" }), msg));
  }
  function showError(title, msg, retry) {
    setFocus(false);
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state p1-state-error", role: "alert" },
      el("strong", {}, title), el("p", {}, msg),
      el("div", { class: "btn-row" },
        retry ? el("button", { class: "btn", type: "button", onclick: retry }, "Thử lại") : null,
        el("a", { class: "btn btn-outline", href: "#" }, "Về danh sách đề"))));
  }
  const storageNote = () => el("p", { class: "p2-store-note" + (CAN_STORE ? "" : " alert alert-warn") }, CAN_STORE
    ? "Bài làm và lịch sử được lưu trên trình duyệt này (website chưa có tài khoản học sinh). Đổi máy, dùng trình duyệt khác hoặc xóa dữ liệu trình duyệt sẽ không thấy bài đã lưu."
    : "Trình duyệt đang chặn bộ nhớ cục bộ nên bài làm dở và lịch sử sẽ không được lưu.");
  const keyNote = () => el("p", { class: "p5-key-note muted" },
    PRACTICE_MSG + ". Đây là trang web tĩnh: tệp đáp án chỉ được tải khi em nộp bài, nhưng vẫn có thể mở trực tiếp qua mạng, nên kết quả chỉ dùng để luyện tập, không dùng xếp loại chính thức.");

  function validDraft(d, paper, mode) {
    return d && d.testId === paper.testId && d.version === paper.version && d.mode === mode && d.attemptId &&
      Array.isArray(d.order) && d.order.length && d.order.every((id) => paper.byId.has(id)) &&
      Array.isArray(d.passages) && d.passages.length && d.passages.every((id) => paper.pById.has(id)) &&
      d.optOrder && typeof d.optOrder === "object" && d.order.every((id) => Array.isArray(d.optOrder[id]) && d.optOrder[id].length === 4 && CODES.every((c) => d.optOrder[id].indexOf(c) !== -1)) &&
      d.picks && typeof d.picks === "object";
  }

  // ================= 1. Danh sách đề =================
  function showList(token) {
    setFocus(false);
    showLoading("Đang tải danh sách đề...");
    loadIndex().then(({ tests }) => {
      if (token !== routeToken) return;
      C.container.innerHTML = "";
      appendAll(C.container,
        el("p", { class: "p1-intro" }, "Chọn một đề để luyện tập. Mỗi nhóm gồm một hoặc nhiều tài liệu (thư, email, quảng cáo, bài báo...) và các câu hỏi về nội dung. Bài đọc hiển thị dạng văn bản: em có thể bôi đen, sao chép, tra từ và chỉnh cỡ chữ."),
        storageNote(),
        el("ul", { class: "p1-test-grid" }, tests.map(testCard)));
    }).catch((e) => {
      if (token !== routeToken) return;
      console.error("[TOEIC Part 7]", e);
      showError("Không tải được danh sách đề", e.message + " Em kiểm tra mạng rồi bấm Thử lại nhé.", route);
    });
  }

  function testCard(t) {
    const draft = readJson(draftKey(t.testId, "full"));
    // Nháp bản ảnh cũ có trong LEGACY cũng được tính là "đang làm" (sẽ được đối chiếu nội dung khi mở đề).
    const L = LEGACY[t.testId];
    const hasDraft = draft && draft.testId === t.testId && (draft.version === t.version || (L && draft.version === L[0])) && draft.picks && typeof draft.picks === "object";
    const answered = hasDraft ? Object.keys(draft.picks).length : 0;
    const all = attemptsOf(t.testId);
    const full = all.filter((a) => a.mode === "full");
    const last = full[full.length - 1];
    let progress, cls;
    if (hasDraft) { progress = "Đang làm: đã chọn " + answered + "/" + (draft.order ? draft.order.length : t.totalQuestions) + " câu"; cls = "is-doing"; }
    else if (full.length) { progress = "Đã nộp " + full.length + " lần"; cls = "is-done"; }
    else { progress = "Chưa làm"; cls = "is-new"; }
    const scoreLine = last && last.score
      ? ["Kết quả gần nhất: ", el("strong", {}, fmtScore(last)), last.version !== t.version ? " (phiên bản cũ)" : ""]
      : "Chưa có kết quả";
    return el("li", { class: "p1-test-card " + cls },
      el("div", { class: "p1-test-top" },
        el("h3", { class: "p1-test-title" }, t.title),
        el("span", { class: "p1-test-count" }, (t.totalPassages ? t.totalPassages + " nhóm · " : "") + t.totalQuestions + " câu")),
      el("p", { class: "p1-test-progress" }, progress),
      el("p", { class: "p1-test-score" }, scoreLine),
      el("div", { class: "p1-test-actions" },
        el("a", { class: "btn btn-sm", href: hashFor(t, "full") }, hasDraft ? "Làm tiếp" : (full.length ? "Làm lại" : "Bắt đầu"),
          el("span", { class: "sr-only" }, " " + t.title)),
        all.length ? el("a", { class: "btn btn-sm btn-outline", href: hashFor(t, "result") }, "Xem lại",
          el("span", { class: "sr-only" }, " " + t.title)) : null));
  }

  function header(paper, subtitle) {
    return el("div", { class: "p1-head" },
      el("a", { class: "btn btn-ghost btn-sm p1-back", href: "#" }, "← Danh sách đề"),
      el("div", { class: "p1-head-text" },
        el("h2", { class: "p1-title" }, paper.test.title),
        el("p", { class: "p1-subtitle" }, subtitle)));
  }
  const SUBTITLE = "Reading Part 7 · Reading Comprehension – Đọc hiểu";

  // ================= 2. Bắt đầu / làm bài =================
  function showTest(paper, mode) {
    const test = paper.test;
    const key = draftKey(test.testId, mode);
    const stored = readJson(key);
    let migrated = false;
    if (stored && stored.testId === test.testId && stored.version && stored.version !== paper.version) {
      backupDraft(key, stored); // luôn giữ bản sao nháp phiên bản cũ trước khi chuyển hoặc bỏ
      if (legacyOk(paper, stored.version)) {
        const moved = Object.assign({}, stored, { version: paper.version, migratedFrom: stored.version, migratedAt: new Date().toISOString() });
        if (validDraft(moved, paper, mode)) { writeJson(key, moved); return showTest(paper, mode); }
      }
    }
    if (stored && stored.migratedFrom && stored.version === paper.version && !stored.migrationSeen) {
      migrated = true;
      stored.migrationSeen = true;
    }
    if (validDraft(stored, paper, mode)) {
      if (migrated) writeJson(key, stored);
      // [Gửi kết quả TOEIC] Bài làm dở cũ chưa có thông tin học sinh: hỏi rồi làm tiếp đúng bài đó (không tạo lượt mới).
      const Sub = App.ToeicSubmit;
      if (mode === "full" && Sub && !Sub.validStudent(stored.student)) {
        setFocus(true);
      return Sub.ask(C.container, { part: 7, testNumber: test.number, resumed: true }, (s) => {
          stored.student = s;
          writeJson(key, stored);
          runTest(paper, mode, stored, true, migrated);
        });
      }
      return runTest(paper, mode, stored, true, migrated);
    }
    const staleVersion = stored && stored.testId === test.testId && stored.version && stored.version !== paper.version;
    if (stored) removeKey(key); // không ghép bài khác phiên bản / sai cấu trúc
    if (mode === "retry") {
      return showError("Không có bài luyện lại", "Em mở phần luyện lại từ trang kết quả (nút \"Luyện lại câu sai và bỏ trống\") nhé.", null);
    }
    showStart(paper, staleVersion);
  }

  function showStart(paper, staleVersion) {
    const test = paper.test;
    setFocus(true);
    const shufG = el("input", { type: "checkbox" });
    const shufO = el("input", { type: "checkbox" });
    const startBtn = el("button", { class: "btn", type: "button" }, "Bắt đầu làm bài");
    // [Gửi kết quả TOEIC] Form thông tin học sinh ngay trên màn hình bắt đầu.
    const Sub = App.ToeicSubmit;
    const F = Sub ? Sub.fields({ part: 7, testNumber: test.number }) : null;
    startBtn.addEventListener("click", () => {
      const student = F ? F.read() : null;
      if (F && !student) return; // chưa đủ thông tin: chưa tạo lượt, chưa bấm giờ
      const groups = shufG.checked ? shuffled(paper.passages) : paper.passages.slice();
      const order = [];
      groups.forEach((g) => g.questionIds.forEach((id) => order.push(id)));
      const d = newDraft(paper, "full", order, groups.map((g) => g.id), shufO.checked, { shuffleGroups: shufG.checked, shuffleOptions: shufO.checked });
      if (student) d.student = student;
      writeJson(draftKey(test.testId, "full"), d);
      runTest(paper, "full", d, false);
    });
    const qs = paper.questions;
    const doubles = paper.passages.filter((p) => p.kind === "double").length;
    C.container.innerHTML = "";
    appendAll(C.container,
      header(paper, SUBTITLE),
      F ? el("div", { class: "tsub-start-card" }, F.node) : null,
      staleVersion ? el("p", { class: "alert alert-warn" }, "Đề đã được cập nhật phiên bản mới. Bài làm dở của phiên bản cũ không thể ghép vào nên em bắt đầu lượt mới nhé.") : null,
      el("section", { class: "p5-start" },
        el("p", {}, "Đề có " + paper.passages.length + " nhóm tài liệu (" + (paper.passages.length - doubles) + " nhóm một văn bản, " + doubles + " nhóm nhiều văn bản), " + qs.length + " câu (câu " + qs[0].number + "–" + qs[qs.length - 1].number + ")."),
        el("fieldset", { class: "p3-modes p5-opts-set" },
          el("legend", {}, "Tùy chọn cho lượt mới"),
          el("label", { class: "p3-check" }, shufG, " Đảo thứ tự nhóm (câu hỏi luôn đi cùng tài liệu của nhóm)"),
          el("label", { class: "p3-check" }, shufO, " Đảo thứ tự phương án")),
        el("p", { class: "muted" }, "Mặc định giữ nguyên thứ tự như đề in. Thứ tự đã chọn được giữ cố định trong cả lượt làm."),
        keyNote(),
        storageNote(),
        el("div", { class: "btn-row" }, startBtn, F ? el("a", { class: "btn btn-ghost", href: "#" }, "Quay lại") : null)));
    if (F) F.focus(); else startBtn.focus();
  }

  function newDraft(paper, mode, order, passages, shuffleOptions, settings) {
    const optOrder = {};
    order.forEach((id) => { optOrder[id] = shuffleOptions ? shuffled(CODES) : CODES.slice(); });
    const now = new Date().toISOString();
    return {
      v: 1, testId: paper.testId, version: paper.version, mode, attemptId: uid(),
      order: order.slice(), passages: passages.slice(), optOrder, picks: {}, flags: {}, pos: 0, cur: order[0],
      settings: settings || {}, startedAt: now, updatedAt: now, elapsedMs: 0
    };
  }

  function runTest(paper, mode, draft, resumed, migrated) {
    const test = paper.test;
    const key = draftKey(test.testId, mode);
    const order = draft.order;
    const inOrder = new Set(order);
    const qs = order.map((id) => paper.byId.get(id));
    const groups = draft.passages.map((id) => paper.pById.get(id));
    const idsOf = (g) => g.questionIds.filter((id) => inOrder.has(id));
    Object.keys(draft.picks).forEach((id) => { if (!inOrder.has(id) || CODES.indexOf(draft.picks[id]) === -1) delete draft.picks[id]; });
    if (!draft.flags || typeof draft.flags !== "object") draft.flags = {};
    Object.keys(draft.flags).forEach((id) => { if (!inOrder.has(id) || draft.flags[id] !== true) delete draft.flags[id]; });
    if (!(draft.pos >= 0 && draft.pos < groups.length)) draft.pos = 0;
    let submitted = false, submitting = false;
    let openedAt = Date.now();

    const persist = () => {
      if (submitted) return;
      const now = Date.now();
      draft.elapsedMs = (draft.elapsedMs || 0) + (now - openedAt);
      openedAt = now;
      draft.updatedAt = new Date().toISOString();
      writeJson(key, draft);
    };
    const onVis = () => { if (document.visibilityState === "hidden") persist(); };
    document.addEventListener("visibilitychange", onVis);

    setFocus(true);
    const shownLabel = (q, code) => CODES[draft.optOrder[q.id].indexOf(code)];
    const counter = el("p", { class: "p2-counter", "aria-live": "polite" });
    const counterBottom = el("p", { class: "p1-progress" });

    const boardBtns = {};
    const board = el("div", { class: "p3-board p7-board", role: "group", "aria-label": "Bản đồ câu hỏi" }, qs.map((q) => {
      const b = el("button", { class: "p3-board-btn", type: "button" });
      b.addEventListener("click", () => gotoQuestion(q.id));
      boardBtns[q.id] = b;
      return b;
    }));
    const gnavBtns = groups.map((g, i) => {
      const b = el("button", { class: "p3-gnav-btn p7-gnav-btn", type: "button" });
      b.addEventListener("click", () => showGroup(i, true));
      return b;
    });
    const gnav = el("div", { class: "p3-gnav p7-gnav", role: "group", "aria-label": "Chuyển nhóm" }, gnavBtns);
    const prevBtn = el("button", { class: "btn btn-outline", type: "button", onclick: () => showGroup(draft.pos - 1, true) }, "← Nhóm trước");
    const nextBtn = el("button", { class: "btn btn-outline", type: "button", onclick: () => showGroup(draft.pos + 1, true) }, "Nhóm sau →");
    const posText = el("span", { class: "p6-pos", "aria-live": "polite" });
    const stage = el("section", { class: "p6-stage p7-stage", "aria-label": "Tài liệu và câu hỏi" });

    function updateStatus() {
      const a = order.filter((id) => draft.picks[id]).length;
      const f = order.filter((id) => draft.flags[id]).length;
      counter.textContent = "Đã làm " + a + "/" + order.length + " câu · Chưa làm " + (order.length - a) + " · Đánh dấu: " + f;
      counterBottom.textContent = "Đã làm " + a + "/" + order.length + " câu";
      const curG = groups[draft.pos];
      qs.forEach((q) => {
        const pick = draft.picks[q.id], fl = !!draft.flags[q.id];
        const b = boardBtns[q.id];
        b.className = "p3-board-btn" + (pick ? " is-answered" : "") + (fl ? " is-flagged" : "") + (q.passageId === curG.id ? " is-current" : "");
        b.textContent = "";
        b.append(el("span", { class: "p3-board-num" }, String(q.number)), el("span", { class: "p3-board-ans" }, (pick ? shownLabel(q, pick) : "–") + (fl ? " ⚑" : "")));
        b.setAttribute("aria-label", "Câu " + q.number + ": " + (pick ? "đã chọn " + shownLabel(q, pick) : "chưa làm") + (fl ? ", đánh dấu" : ""));
      });
      groups.forEach((g, i) => {
        const ids = idsOf(g);
        const done = ids.filter((id) => draft.picks[id]).length;
        const b = gnavBtns[i];
        b.className = "p3-gnav-btn p7-gnav-btn" + (done === ids.length ? " is-done" : "") + (i === draft.pos ? " is-current" : "");
        b.textContent = "";
        b.append(String(i + 1), el("small", {}, done + "/" + ids.length));
        b.setAttribute("aria-label", "Nhóm " + (i + 1) + " (câu " + range(paper, ids) + "): đã làm " + done + "/" + ids.length + (i === draft.pos ? ", đang xem" : ""));
        if (i === draft.pos) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      });
      prevBtn.disabled = draft.pos <= 0;
      nextBtn.disabled = draft.pos >= groups.length - 1;
      posText.textContent = "Nhóm " + (draft.pos + 1) + "/" + groups.length;
    }

    // ---- Khung bài đọc (văn bản): cỡ chữ A−/A+, cuộn độc lập trên máy tính, nhớ vị trí đọc từng nhóm ----
    let blocks = {}, docPanel = null, docScroll = null;
    const scrollMem = {}; // id nhóm → { inner: scrollTop khung (máy tính), off: vị trí trong trang (điện thoại) }
    const stacked = () => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 900px)").matches;
    const docTop = () => docPanel.getBoundingClientRect().top + window.scrollY;
    function saveDocPos() {
      if (!docPanel) return;
      const g = groups[draft.pos], m = scrollMem[g.id] || (scrollMem[g.id] = {});
      m.inner = docScroll.scrollTop;
      if (stacked()) {
        const r = docPanel.getBoundingClientRect();
        if (r.top <= window.innerHeight / 2 && r.bottom > 0) m.off = Math.max(0, window.scrollY - docTop());
      }
    }
    /** Về bài đọc, đúng chỗ em đang đọc dở (điện thoại); trên máy tính bài đọc luôn trong tầm mắt. */
    function goDoc() {
      const m = scrollMem[groups[draft.pos].id];
      if (stacked() && m && m.off != null) window.scrollTo({ top: docTop() + m.off });
      else docPanel.scrollIntoView({ block: "start" });
      docScroll.focus({ preventScroll: true });
    }
    function goQ() {
      saveDocPos();
      const ids = idsOf(groups[draft.pos]);
      focusQuestion(draft.cur && blocks[draft.cur] ? draft.cur : ids[0]);
    }
    const font = fontTools(() => (docScroll ? [docScroll] : []));

    function showGroup(i, focusTitle) {
      if (i < 0 || i >= groups.length) return;
      saveDocPos();
      draft.pos = i;
      const g = groups[i];
      const ids = idsOf(g);
      blocks = {};
      const head = groupHead(g, groups.length, paper, ids);
      const toQ = el("button", { class: "btn btn-sm btn-ghost p7-to-q", type: "button", onclick: goQ }, "↓ Câu đang làm");
      const tools = el("div", { class: "p7-doc-tools", role: "toolbar", "aria-label": "Điều chỉnh bài đọc" }, font.node, toQ);
      docScroll = el("div", { class: "p7-doc-scroll", tabindex: "0", role: "region", "aria-label": "Bài đọc nhóm " + (i + 1) + " (cuộn để đọc)" },
        passageText(g, "nhóm " + (i + 1)), ocrNote(g));
      docPanel = el("div", { class: "p7-doc", id: "p7-doc" }, tools, docScroll);
      font.apply();
      const qBox = el("div", { class: "p6-qs p7-qs" }, ids.map((id) => questionBlock(paper.byId.get(id))));
      stage.textContent = "";
      appendAll(stage, head, el("div", { class: "p6-work p7-work" }, el("div", { class: "p7-doc-col" }, docPanel), qBox));
      const m = scrollMem[g.id];
      if (m && m.inner) docScroll.scrollTop = m.inner;
      updateStatus();
      persist();
      if (focusTitle) { stage.scrollIntoView({ block: "start" }); head.querySelector(".p6-p-title").focus({ preventScroll: true }); }
    }

    function questionBlock(q) {
      const lgId = "p7-lg-" + q.id;
      const flagBtn = el("button", { class: "p2-flag p3-flag", type: "button", "aria-pressed": draft.flags[q.id] ? "true" : "false",
        "aria-label": "Đánh dấu xem lại câu " + q.number }, "⚑", el("span", { class: "p3-btn-text" }, " Đánh dấu"));
      const clearBtn = el("button", { class: "btn btn-sm btn-ghost p3-clear", type: "button", "aria-label": "Xóa lựa chọn câu " + q.number }, "Xóa lựa chọn");
      const backBtn = el("button", { class: "btn btn-sm btn-ghost p6-back-text", type: "button" }, "↑ Bài đọc");
      const fs = el("fieldset", { class: "p3-q p6-q p7-q" + (draft.picks[q.id] ? " is-answered" : "") + (draft.flags[q.id] ? " is-flagged" : ""), "data-number": String(q.number), "data-id": q.id },
        el("legend", { class: "p3-q-text p7-legend", id: lgId }, el("span", { class: "p3-q-num" }, q.number + ". "), el("span", { lang: "en" }, q.question)),
        el("div", { class: "p3-q-tools p7-q-tools" }, clearBtn, flagBtn),
        el("div", { class: "p3-opts p7-opts" }, draft.optOrder[q.id].map((code, k) => el("label", { class: "p3-opt" },
          el("input", { type: "radio", name: q.id, value: code, checked: draft.picks[q.id] === code, onchange: () => choose(q, code, fs) }),
          el("span", { class: "p3-opt-letter", "aria-hidden": "true" }, CODES[k]),
          el("span", { class: "p3-opt-text", lang: "en" }, el("span", { class: "sr-only" }, "(" + CODES[k] + ") "), q.options[code])))),
        backBtn);
      clearBtn.addEventListener("click", () => {
        if (submitted || submitting || !draft.picks[q.id]) return;
        delete draft.picks[q.id];
        fs.querySelectorAll("input[type=radio]").forEach((x) => { x.checked = false; });
        fs.classList.remove("is-answered");
        draft.cur = q.id; persist(); updateStatus();
      });
      flagBtn.addEventListener("click", () => {
        if (submitted || submitting) return;
        if (draft.flags[q.id]) delete draft.flags[q.id]; else draft.flags[q.id] = true;
        flagBtn.setAttribute("aria-pressed", draft.flags[q.id] ? "true" : "false");
        fs.classList.toggle("is-flagged", !!draft.flags[q.id]);
        draft.cur = q.id; persist(); updateStatus();
      });
      backBtn.addEventListener("click", () => { draft.cur = q.id; persist(); goDoc(); });
      fs.addEventListener("focusin", () => { draft.cur = q.id; });
      blocks[q.id] = fs;
      return fs;
    }
    function choose(q, code, fs) {
      if (submitted || submitting) return;
      draft.picks[q.id] = code; // lưu MÃ GỐC, không phải nhãn hiển thị
      fs.classList.add("is-answered");
      draft.cur = q.id; persist(); updateStatus();
    }
    function focusQuestion(id) {
      const fs = blocks[id];
      if (!fs) return;
      fs.scrollIntoView({ block: "center", behavior: "smooth" });
      const inp = fs.querySelector("input:checked") || fs.querySelector("input");
      inp.focus({ preventScroll: true });
      draft.cur = id; persist();
    }
    function gotoQuestion(id) {
      const q = paper.byId.get(id);
      const i = groups.findIndex((g) => g.id === q.passageId);
      if (i !== draft.pos || !blocks[id]) showGroup(i, false);
      focusQuestion(id);
    }
    function gotoBlank() {
      const curIdx = Math.max(0, order.indexOf(draft.cur));
      const blanks = order.filter((id) => !draft.picks[id]);
      if (!blanks.length) { App.toast && App.toast("Em đã chọn đáp án cho tất cả các câu."); return; }
      gotoQuestion(blanks.find((id) => order.indexOf(id) > curIdx) || blanks[0]);
    }

    const errBox = el("div", { class: "alert alert-error", role: "alert", hidden: true });
    async function confirmSubmit() {
      if (submitted || submitting) return;
      persist();
      const blanks = qs.filter((q) => !draft.picks[q.id]).map((q) => q.number);
      const flagged = qs.filter((q) => draft.flags[q.id]).map((q) => q.number);
      const ok = await App.modal({
        title: "Nộp bài?",
        body: el("div", {},
          el("p", {}, "Em đã chọn " + (qs.length - blanks.length) + "/" + qs.length + " câu."),
          blanks.length ? el("p", { class: "alert alert-warn" }, "Còn " + blanks.length + " câu bỏ trống: câu " + blanks.join(", ") + ".") : null,
          flagged.length ? el("p", {}, "Câu đã đánh dấu xem lại: " + flagged.join(", ") + ".") : null),
        confirmText: "Nộp bài",
        cancelText: "Quay lại làm tiếp"
      });
      if (!ok || submitted || submitting) return;
      submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Đang chấm...";
      errBox.hidden = true;
      persist(); // giữ bài làm nếu chấm lỗi
      const picks = {};
      order.forEach((id) => { if (draft.picks[id]) picks[id] = draft.picks[id]; });
      const lock = (on) => { stage.querySelectorAll(".p7-q input, .p7-q .p3-q-tools button").forEach((x) => { x.disabled = on; }); };
      lock(true);
      const unlock = () => { lock(false); submitting = false; submitBtn.disabled = false; submitBtn.textContent = "Nộp bài"; };
      const token = routeToken;
      let k;
      try { k = await loadKey(test); }
      catch (e) {
        if (token !== routeToken) return;
        unlock();
        errBox.textContent = "Chưa chấm được: " + e.message + " Bài làm của em vẫn được giữ. Em kiểm tra mạng rồi bấm Nộp bài lại nhé.";
        errBox.hidden = false;
        errBox.scrollIntoView({ block: "center" });
        return;
      }
      if (token !== routeToken) return; // đã rời trang
      let res;
      try {
        res = score({ testId: paper.testId, version: paper.version, questions: qs }, k, picks);
      } catch (e) {
        unlock();
        errBox.textContent = "Không chấm được vì dữ liệu đề hoặc đáp án không khớp (" + e.message + "). Bài làm vẫn được giữ, chưa ghi điểm.";
        errBox.hidden = false;
        return;
      }
      persist();
      const status = {};
      res.details.forEach((d) => { status[d.id] = d.status; });
      const att = {
        attemptId: draft.attemptId, testId: paper.testId, version: paper.version, mode,
        startedAt: draft.startedAt, submittedAt: new Date().toISOString(), elapsedMs: draft.elapsedMs,
        settings: draft.settings || {}, order: order.slice(), passages: draft.passages.slice(),
        optOrder: draft.optOrder, picks, flags: Object.assign({}, draft.flags),
        score: { correct: res.correct, wrong: res.wrong, blank: res.blank, total: res.total, percent: res.percent },
        status, keyStatus: k.status || ""
      };
      const saved = saveAttempt(att);
      submitted = true;
      removeKey(key);
      if (saved === "fail") App.toast && App.toast("Không lưu được bài trên máy này. Kết quả chỉ hiển thị lần này.");
      // [Gửi kết quả TOEIC] Gửi tóm tắt kết quả vừa chấm (chỉ lượt làm cả đề). Số câu là số gốc trong đề
      // (không phụ thuộc thứ tự đảo); câu bỏ trống tính là câu sai.
      if (mode === "full" && App.ToeicSubmit) {
        App.ToeicSubmit.submit({ attemptId: att.attemptId, part: 7, testNumber: test.number, student: draft.student,
          submittedAt: att.submittedAt, correct: res.correct, total: res.total,
          wrong: res.details.filter((d) => d.status !== "correct").map((d) => paper.byId.get(d.id).number) });
      }
      session.persist = null;
      teardown();
      const n = attemptsOf(test.testId).findIndex((a) => a.attemptId === att.attemptId) + 1;
      history.replaceState(null, "", hashFor(test, "result", n > 0 ? n : 0));
      showResult(paper, n > 0 ? n : 0, { attempt: att, key: k }, routeToken);
    }

    const submitBtn = el("button", { class: "btn p1-submit", type: "button", onclick: confirmSubmit }, "Nộp bài");
    const newBtn = mode === "full" ? el("button", { class: "btn btn-sm btn-ghost", type: "button", onclick: async () => {
      const ok = await App.modal({ title: "Xóa bài đang làm?", body: el("p", {}, "Bài đang làm dở của đề này sẽ bị xóa và em bắt đầu lượt mới."), confirmText: "Xóa và làm lượt mới", cancelText: "Giữ bài đang làm" });
      if (!ok) return;
      submitted = true; removeKey(key); session.persist = null; route();
    } }, "Bỏ bài này, làm lượt mới") : null;

    C.container.innerHTML = "";
    appendAll(C.container,
      header(paper, mode === "retry" ? "Luyện lại câu sai và bỏ trống · " + qs.length + " câu trong " + groups.length + " nhóm" : SUBTITLE),
      resumed && (Object.keys(draft.picks).length || Object.keys(draft.flags).length)
        ? el("p", { class: "alert alert-ok p1-resume" }, "Em đang tiếp tục bài làm dở (đã chọn " + Object.keys(draft.picks).length + "/" + order.length + " câu).")
        : null,
      migrated ? el("p", { class: "alert alert-ok p7-migrated" }, "Bài đọc đã chuyển từ ảnh sang văn bản. Câu hỏi, phương án và đáp án không đổi nên bài làm dở của em được giữ nguyên.") : null,
      mode === "retry" ? el("p", { class: "muted p6-retry-note" }, "Chỉ hiện các câu sai hoặc bỏ trống, kèm đủ tài liệu của nhóm.") : null,
      draft.settings && (draft.settings.shuffleGroups || draft.settings.shuffleOptions)
        ? el("p", { class: "muted p5-shuffle-note" }, "Lượt này: " + [draft.settings.shuffleGroups ? "đã đảo thứ tự nhóm" : "", draft.settings.shuffleOptions ? "đã đảo thứ tự phương án" : ""].filter(Boolean).join(", ") + ".")
        : null,
      storageNote(),
      el("section", { class: "p3-status p5-status", "aria-label": "Bản đồ câu" },
        el("div", { class: "p2-toolbar" }, counter,
          el("div", { class: "btn-row" },
            el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: gotoBlank }, "Tới câu chưa làm"),
            newBtn)),
        board,
        el("p", { class: "p7-gnav-label muted" }, "Nhóm tài liệu:"),
        gnav),
      stage,
      el("div", { class: "p6-pager btn-row" }, prevBtn, posText, nextBtn),
      errBox,
      el("div", { class: "p1-submit-row" }, counterBottom, submitBtn));
    showGroup(draft.pos, false);
    if (resumed && draft.cur && inOrder.has(draft.cur)) setTimeout(() => { if (blocks[draft.cur]) focusQuestion(draft.cur); }, 50);

    session = { persist, cleanup: () => {
      document.removeEventListener("visibilitychange", onVis);
    } };
  }

  // ================= 3. Kết quả và xem lại =================
  function showResult(paper, n, passed, token) {
    const test = paper.test;
    const list = attemptsOf(test.testId);
    let att = passed && passed.attempt;
    if (!att) att = n ? list[n - 1] : list[list.length - 1];
    if (!att) return showError("Chưa có bài đã nộp", "Em chưa nộp bài đề này trên trình duyệt này.", null);
    const attIndex = list.findIndex((a) => a.attemptId === att.attemptId) + 1;
    setFocus(true);
    const subtitle = (att.mode === "retry" ? "Lượt luyện lại câu sai" : "Bài làm cả đề") + (attIndex ? " · lượt " + attIndex : "") + (att.submittedAt ? " · nộp lúc " + fmtDate(att.submittedAt) : "");

    const legacy = att.version !== paper.version && legacyOk(paper, att.version);
    function showOld() {
      C.container.innerHTML = "";
      appendAll(C.container, header(paper, subtitle),
        el("p", { class: "alert alert-warn" }, "Lượt này làm trên phiên bản đề cũ. Đề đã được cập nhật nên không hiển thị xem lại chi tiết."),
        att.score ? el("p", {}, "Kết quả đã lưu: ", el("strong", {}, fmtScore(att))) : null,
        historyBlock(test, list, attIndex),
        el("div", { class: "btn-row" }, el("a", { class: "btn", href: hashFor(test, "full") }, "Làm đề này"), el("a", { class: "btn btn-ghost", href: "#" }, "Quay về danh sách")));
    }
    if (att.version !== paper.version && !legacy) return showOld();
    if (passed && passed.key) return render(passed.key);
    showLoading("Đang tải đáp án...");
    const ac = (inflight = typeof AbortController === "function" ? new AbortController() : null);
    loadKey(test, ac ? ac.signal : undefined).then((k) => { if (token === routeToken) render(k); }).catch((e) => {
      if (token !== routeToken || (e && e.name === "AbortError")) return;
      showError("Không tải được đáp án", e.message + " Kết quả đã lưu vẫn còn. Em bấm Thử lại nhé.", route);
    });

    function render(k) {
      if (legacy && !legacyOk(paper, att.version, k)) return showOld();
      const qs = (att.order || []).map((id) => paper.byId.get(id)).filter(Boolean);
      const inAtt = new Set(qs.map((q) => q.id));
      let res;
      try { res = score({ testId: paper.testId, version: paper.version, questions: qs }, k, att.picks || {}); }
      catch (e) { return showError("Không chấm lại được để xem lại", e.message, route); }
      const sc = att.score || res;
      const det = {};
      res.details.forEach((d) => { det[d.id] = d; });
      const gIds = Array.isArray(att.passages) && att.passages.length ? att.passages : paper.passages.map((p) => p.id);
      const groups = gIds.map((id) => paper.pById.get(id)).filter(Boolean);
      const idsOf = (g) => g.questionIds.filter((id) => inAtt.has(id));

      const chip = (cls, text) => el("li", { class: cls }, text);
      const scoreSection = el("section", { class: "p1-score", "aria-label": "Điểm" },
        el("p", { class: "p2-score-label" }, "Điểm luyện tập · " + PRACTICE_MSG),
        el("div", { class: "p1-score-main" },
          el("span", { class: "p1-score-num" }, sc.correct + "/" + sc.total),
          el("span", { class: "p1-score-pct" }, pct(sc) + "%")),
        el("ul", { class: "p1-score-chips" },
          chip("is-correct", "Đúng: " + sc.correct),
          chip("is-wrong", "Sai: " + sc.wrong),
          chip("is-blank", "Bỏ trống: " + sc.blank)),
        att.elapsedMs >= 1000 ? el("p", { class: "muted p1-score-note" }, "Thời gian làm: " + fmtDuration(att.elapsedMs)) : null,
        att.mode === "retry" ? el("p", { class: "muted p1-score-note" }, "Lượt luyện lại chỉ chấm các câu đang luyện và được lưu riêng, không thay kết quả bài làm cả đề.") : null,
        el("p", { class: "muted p1-score-note" }, "Không quy đổi sang thang điểm TOEIC. Không dùng kết quả này để xếp loại chính thức."));

      // Kết quả từng nhóm
      const groupTable = el("details", { class: "p5-skills p7-group-res", open: true },
        el("summary", {}, "Kết quả từng nhóm"),
        el("div", { class: "p7-table-wrap" }, el("table", { class: "p5-skill-table" },
          el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Nhóm"), el("th", { scope: "col" }, "Câu"), el("th", { scope: "col" }, "Loại"), el("th", { scope: "col" }, "Đúng"), el("th", { scope: "col" }, "Sai"), el("th", { scope: "col" }, "Trống"))),
          el("tbody", {}, groups.map((g) => {
            const ids = idsOf(g);
            const c = (s) => String(ids.filter((id) => det[id].status === s).length);
            return el("tr", { "data-gid": g.id },
              el("th", { scope: "row" }, el("a", { href: "#xem-" + g.id, onclick: (e) => { e.preventDefault(); const t = document.getElementById("p7-r-" + g.id); if (t) { t.hidden = false; t.scrollIntoView({ block: "start" }); } } }, "Nhóm " + g.no)),
              el("td", {}, range(paper, ids)),
              el("td", {}, KIND[g.kind] || g.kind),
              el("td", {}, c("correct") + "/" + ids.length),
              el("td", {}, c("wrong")),
              el("td", {}, c("blank")));
          })))));

      const STATUS = { correct: ["Đúng", "is-correct", "✓"], wrong: ["Sai", "is-wrong", "✗"], blank: ["Bỏ trống", "is-blank", "–"] };
      const optOrder = att.optOrder || {};
      const shown = (q, code) => { const o = optOrder[q.id] || CODES; return CODES[o.indexOf(code)] || code; };
      function reviewItem(q) {
        const d = det[q.id];
        const st = STATUS[d.status];
        const mine = d.selected, keyCode = d.correctAnswer;
        const order = Array.isArray(optOrder[q.id]) ? optOrder[q.id] : CODES;
        return el("article", { class: "p3-rq p6-rq p7-rq " + st[1], "data-number": String(q.number), "data-id": q.id, "data-status": d.status,
          "data-flag": att.flags && att.flags[q.id] ? "1" : "0", "data-review": d.needsReview ? "1" : "0" },
          el("div", { class: "p3-rq-head" },
            el("p", { class: "p3-q-text" }, el("span", { class: "p3-q-num" }, q.number + ". "), el("span", { lang: "en" }, q.question)),
            el("span", { class: "p1-badge " + st[1] }, st[2] + " " + st[0]),
            att.flags && att.flags[q.id] ? el("span", { class: "p2-flag-tag" }, "⚑ Đã đánh dấu") : null,
            d.needsReview ? el("span", { class: "p5-review-tag" }, "⚠ Cần rà soát") : null),
          el("ul", { class: "p2-sol-opts" }, order.map((code, i) => {
            const isMine = code === mine, isKey = code === keyCode;
            const tags = [];
            if (isMine) tags.push("em chọn");
            if (isKey) tags.push(KEY_LABEL.toLowerCase());
            return el("li", { class: "p2-sol-opt" + (isMine ? " is-mine" : "") + (isKey ? " is-key" : "") },
              el("b", { class: "p2-sol-letter" }, "(" + CODES[i] + ")"),
              el("div", {}, el("p", { class: "p2-sol-en", lang: "en" }, q.options[code])),
              tags.length ? el("span", { class: "p2-sol-tag" }, tags.join(" · ")) : null);
          })),
          el("p", { class: "p2-rtext" },
            mine ? "Em chọn (" + shown(q, mine) + ") " + q.options[mine] : "Em bỏ trống",
            " · " + KEY_LABEL + ": (" + shown(q, keyCode) + ") " + q.options[keyCode]),
          d.needsReview ? el("p", { class: "alert alert-warn p5-note" }, "Câu này cần rà soát: đáp án tham khảo vẫn tính trong điểm luyện tập nhưng có thể chưa chính xác.") : null);
      }
      const items = [], rdocs = [];
      const font = fontTools(() => rdocs);
      const gBlocks = groups.map((g) => {
        const its = idsOf(g).map((id) => { const it = reviewItem(paper.byId.get(id)); items.push(it); return it; });
        const body = el("div", { class: "p7-rdoc-body" }, passageText(g, "nhóm " + g.no), ocrNote(g));
        rdocs.push(body);
        const doc = el("details", { class: "p7-rdoc" }, el("summary", {}, "Xem bài đọc"), body);
        return el("article", { class: "p6-rp p7-rp", id: "p7-r-" + g.id, "data-pid": g.id },
          groupHead(g, 0, paper, idsOf(g), "h4"), doc, el("div", { class: "p7-rqs" }, its));
      });
      const reviewList = el("div", { class: "p3-review p7-review" }, gBlocks);
      const counts = {
        all: items.length,
        wrong: items.filter((x) => x.dataset.status === "wrong").length,
        blank: items.filter((x) => x.dataset.status === "blank").length,
        flag: items.filter((x) => x.dataset.flag === "1").length,
        review: items.filter((x) => x.dataset.review === "1").length
      };
      const FILTERS = [["all", "Tất cả"], ["wrong", "Sai"], ["blank", "Bỏ trống"], ["flag", "Đã đánh dấu"], ["review", "Cần rà soát"]];
      const emptyMsg = el("p", { class: "muted", hidden: true }, "Không có câu nào trong mục này.");
      const filterBtns = FILTERS.map(([f, label]) => {
        const b = el("button", { class: "btn btn-sm btn-outline p5-filter", type: "button", "aria-pressed": f === "all" ? "true" : "false", "data-filter": f }, label + " (" + counts[f] + ")");
        b.addEventListener("click", () => {
          filterBtns.forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false"));
          items.forEach((x) => {
            const show = f === "all" || (f === "wrong" && x.dataset.status === "wrong") || (f === "blank" && x.dataset.status === "blank") ||
              (f === "flag" && x.dataset.flag === "1") || (f === "review" && x.dataset.review === "1");
            x.hidden = !show;
          });
          gBlocks.forEach((p) => { p.hidden = !p.querySelector(".p7-rq:not([hidden])"); });
          emptyMsg.hidden = items.some((x) => !x.hidden);
        });
        return b;
      });

      const toRetry = res.details.filter((d) => d.status !== "correct").map((d) => d.id);
      const startRetry = () => {
        const set = new Set(toRetry);
        const order = [], gl = [];
        groups.forEach((g) => { const ids = g.questionIds.filter((id) => set.has(id)); if (ids.length) { gl.push(g.id); ids.forEach((id) => order.push(id)); } });
        const d = newDraft(paper, "retry", order, gl, false, { shuffleGroups: false, shuffleOptions: false, from: att.attemptId });
        writeJson(draftKey(test.testId, "retry"), d);
        go(hashFor(test, "retry"));
      };
      font.apply();
      C.container.innerHTML = "";
      appendAll(C.container,
        header(paper, subtitle),
        legacy ? el("p", { class: "alert alert-ok p7-legacy-note" }, "Lượt này làm trên bản bài đọc dạng ảnh. Câu hỏi, phương án và đáp án không đổi nên em xem lại bằng bài đọc văn bản. Điểm giữ nguyên như lúc nộp.") : null,
        scoreSection,
        att.mode === "full" && App.ToeicSubmit ? App.ToeicSubmit.statusNode(att.attemptId) : null,
        keyNote(),
        el("div", { class: "p1-result-actions btn-row" },
          el("a", { class: "btn", href: hashFor(test, "full") }, "Làm lại cả đề"),
          el("button", { class: "btn btn-outline", type: "button", disabled: !toRetry.length, onclick: startRetry },
            toRetry.length ? "Luyện lại câu sai và bỏ trống (" + toRetry.length + ")" : "Không có câu sai hoặc bỏ trống"),
          el("a", { class: "btn btn-ghost", href: "#" }, "Quay về danh sách")),
        historyBlock(test, list, attIndex),
        groupTable,
        el("h3", { class: "p1-review-title" }, "Xem lại bài làm"),
        el("p", { class: "muted p6-review-hint" }, "Nhãn A–D là thứ tự em đã thấy khi làm bài. ✓ đúng, ✗ sai, – bỏ trống. Bộ đề không kèm lời giải nên trang chỉ hiện đáp án tham khảo."),
        el("div", { class: "p5-filters btn-row", role: "group", "aria-label": "Lọc câu" }, filterBtns),
        el("div", { class: "p7-review-tools" }, font.node),
        emptyMsg,
        reviewList);
      session = { persist: null, cleanup: null };
    }
  }

  function historyBlock(test, list, attIndex) {
    if (list.length < 2) return null;
    return el("details", { class: "p2-history" },
      el("summary", {}, "Lịch sử các lượt nộp (" + list.length + ")"),
      el("ol", {}, list.map((a, i) => el("li", {},
        i + 1 === attIndex ? el("strong", {}, "Lượt " + (i + 1) + " (đang xem)") : el("a", { href: hashFor(test, "result", i + 1) }, "Lượt " + (i + 1)),
        " · " + fmtDate(a.submittedAt) + " · " + (a.mode === "retry" ? "luyện lại câu sai · " : "") +
          (a.score ? fmtScore(a) : "chưa chấm") + (a.version !== test.version ? " · phiên bản cũ" : "")))));
  }

  Toeic.registerPartModule(PART_ID, { mount, score });
})();
