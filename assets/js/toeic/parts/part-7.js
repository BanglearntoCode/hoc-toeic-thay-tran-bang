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
  const RD = App.ToeicReading, LS = window.ListeningUI;   // khung làm bài và chữa bài dùng chung của Reading

  const V = App.ToeicStaffView || null;   // giáo viên đang xem một bài học sinh đã nộp (?bai-nop=)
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
  // Phần tử thứ tư (nếu có): dấu vân tay của cùng khóa đáp án sau khi đã bỏ nhãn "cần rà soát".
  const LEGACY = {
    P7_T01: ["a050502d01d84ff1", "575fd04ca9c26ea8", "b712606512cf02fb", "21ea9ce7b56071c3"],
    P7_T02: ["0e1ab97bd61ae226", "8207ea202db64767", "dd9a07d33fa00f7e", "7dd36655d94de9f6"],
    P7_T03: ["029164495eaa393d", "c10d95d25e6f3549", "6fd0db9d57c2d797", "bbf4f4df31d7e33b"],
    P7_T04: ["df945326c5240540", "07bba7f021c41ba2", "58db91765e774136", "ffac4c71fdb57ee8"],
    P7_T05: ["1662a8731d2f9fbf", "ebdfb86b8498162b", "2d5725a229172f60", "7f05bc08eb451f8a"],
    P7_T06: ["142897bbdeb88b64", "4773dea8e1603481", "aed567121f52a865"],
    P7_T07: ["3e6a198d4b3ad818", "1e3ff0946f3ba070", "8af55f39c5c81777", "0fd968299f074519"],
    P7_T08: ["1e69155b1e7cb3d3", "b5bb4b4017082bab", "317d9bc97fa8a268", "048e6b9cb9798cbb"],
    P7_T09: ["09552e952920755c", "d56d9640848b8a0d", "3b3989cf59a61218", "0a54d1b82dce62e0"],
    P7_T10: ["7fe94baf56234c41", "2cdea7294ddbdd8a", "9984132ef02c2aab", "53b8cf2c88ab7976"]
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
    return !!(L && v === L[0] && paper.print === L[1] && (!k || L.indexOf(keyPrint(k), 2) > 1));
  }

  /** Dựng bài đọc từ blocks đúng thứ tự: đoạn văn (giữ xuống dòng) và bảng (mỗi hàng là mảng ô). Chỉ textContent. */
  function renderBlocks(container, blocks, label, docId) {
    const frag = document.createDocumentFragment();
    let nTable = 0;
    blocks.forEach((b, bi) => {
      // Mã khối để lưu phần học sinh tự tô màu: vị trí khối trong dữ liệu gốc (bảng: khối.hàng.cột).
      const tag = (n, id) => { n.dataset.doc = b.documentId || docId || ""; n.dataset.block = id; };
      if (b.type === "paragraph") {
        const p = document.createElement("p");
        p.className = "p7-para";
        p.textContent = b.text;
        tag(p, String(bi));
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
        b.rows.forEach((row, ri) => {
          const tr = body.insertRow();
          row.forEach((v, ci) => { const td = tr.insertCell(); td.textContent = v; tag(td, bi + "." + ri + "." + ci); if (v.length > 32) td.className = "p7-td-long"; });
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
        return { type: "paragraph", text: b.text, documentId: isText(b.documentId) ? b.documentId : "" };
      }
      if (b.type === "table") {
        if (!Array.isArray(b.rows) || !b.rows.length || !b.rows.every((r) => Array.isArray(r) && r.length && r.every((c) => typeof c === "string")))
          bad(at + " là bảng nhưng hàng/ô không đúng cấu trúc");
        return { type: "table", rows: b.rows.map((r) => r.slice()), documentId: isText(b.documentId) ? b.documentId : "" };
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
    return renderBlocks(art, ps.blocks, label, ps.id);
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
  // ----- Phần học sinh tự tô màu: lưu theo đề, phiên bản và lượt làm; không gửi đi đâu -----
  const markKey = (testId) => "tb-toeic-marks-v1-" + PART_ID + "-" + testId;
  const MAX_MARKED = 10;       // số lượt gần nhất còn giữ dấu tô của mỗi đề
  function readMarks(testId, version, attemptId) {
    const m = readJson(markKey(testId)), a = m && m.v === 1 && Array.isArray(m.attempts) ? m.attempts.find((x) => x && x.attemptId === attemptId && x.version === version) : null;
    return a && Array.isArray(a.marks) ? a.marks : [];
  }
  function saveMarks(testId, version, attemptId, marks) {
    const m = readJson(markKey(testId));
    const list = (m && m.v === 1 && Array.isArray(m.attempts) ? m.attempts : []).filter((x) => x && x.attemptId !== attemptId);
    if (marks.length) list.push({ attemptId, version, marks });
    writeJson(markKey(testId), { v: 1, attempts: list.slice(-MAX_MARKED) });
  }
  /** Nút chuyển nhanh tới từng tài liệu: chỉ khi dữ liệu ghi rõ từ hai documentId trở lên, không đoán ranh giới. */
  function docNav(ps, scroller) {
    const ids = [...new Set(ps.blocks.map((b) => b.documentId).filter(Boolean))];
    if (ids.length < 2) return null;
    const jump = (id) => { const s = scroller(), t = id ? s.querySelector('[data-doc="' + CSS.escape(id) + '"]') : null; s.scrollTop = t ? s.scrollTop + t.getBoundingClientRect().top - s.getBoundingClientRect().top - 60 : 0; };
    return el("span", { class: "ls-seg p7-docs", role: "group", "aria-label": "Tới tài liệu" },
      el("button", { type: "button", class: "ls-seg-btn", onclick: () => jump(null) }, "Tất cả"),
      ids.map((id, i) => el("button", { type: "button", class: "ls-seg-btn", onclick: () => jump(id) }, "Tài liệu " + (i + 1))));
  }

  // ================= Bộ điều khiển =================
  let C = null, session = null, routeToken = 0, shell = null;
  function closeShell() { if (shell) { shell.destroy(); shell = null; } }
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
    closeShell();
    if (inflight) { try { inflight.abort(); } catch (e) { /* bỏ qua */ } inflight = null; } // hủy request cũ
    if (!session) return;
    try { if (session.persist) session.persist(); } catch (e) { /* bỏ qua */ } // lưu nháp trước khi đổi đề
    try { if (session.cleanup) session.cleanup(); } catch (e) { /* bỏ qua */ }
    session = null;
  }

  function route() {
    teardown();
    const token = ++routeToken;
    if (V) return showSubmission(token);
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

  /** [Giáo viên] Dựng màn hình chữa bài từ bài học sinh đã nộp trên hệ thống. */
  function showSubmission(token) {
    setFocus(true);
    showLoading("Đang tải bài đã nộp...");
    Promise.all([V.load(), loadIndex()]).then(([s, { tests }]) => {
      const test = tests.find((t) => t.testId === s.exerciseId);
      if (!test) throw new Error("Bài nộp này không thuộc Part 7.");
      return loadPaper(test).then((paper) => { if (token === routeToken) showResult(paper, 0, { attempt: s.attempt(paper) }, token); });
    }).catch((e) => {
      if (token !== routeToken) return;
      console.warn("[TOEIC Part 7]", e);
      showError("Không mở được bài đã nộp", e.message, route);
    });
  }

  function setFocus(on) { if (C.ctx.setFocus) C.ctx.setFocus(on); if (on) window.scrollTo(0, 0); }
  function showLoading(msg) {
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state", role: "status" }, el("span", { class: "p1-spinner", "aria-hidden": "true" }), msg));
  }
  function showError(title, msg, retry) {
    setFocus(!!V);
    C.container.innerHTML = "";
    C.container.append(el("div", { class: "p1-state p1-state-error", role: "alert" },
      el("strong", {}, title), el("p", {}, msg),
      el("div", { class: "btn-row" },
        retry ? el("button", { class: "btn", type: "button", onclick: retry }, "Thử lại") : null,
        V ? V.backLink() : el("a", { class: "btn btn-outline", href: "#" }, "Về danh sách đề"))));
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
      V ? V.backLink("btn btn-ghost btn-sm p1-back") : el("a", { class: "btn btn-ghost btn-sm p1-back", href: "#" }, "← Danh sách đề"),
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
    let textRoot = null;
    const marker = RD.marker({ root: () => textRoot, marks: readMarks(paper.testId, paper.version, draft.attemptId), onChange: (m) => saveMarks(paper.testId, paper.version, draft.attemptId, m) });
    const font = fontTools(() => (textRoot ? [textRoot] : []));
    const exam = RD.groupExam({
      noun: "Nhóm", groups, draft, persist, busy: () => submitted || submitting,
      questionsOf: (g) => idsOf(g).map((id) => paper.byId.get(id)),
      meta: (g) => [el("span", { class: "p6-genre" }, KIND[g.kind] || g.kind), docNav(g, () => exam.split.left)],
      tools: font.node,
      text(g) {
        textRoot = el("div", { class: "p7-body" }, passageText(g, "nhóm " + g.no), ocrNote(g));
        font.apply();
        requestAnimationFrame(marker.paint);
        return textRoot;
      },
      prompt: (q) => [el("span", { class: "p3-q-num" }, q.number + ". "), el("span", { lang: "en" }, q.question)]
    });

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
      const lock = exam.lock;
      lock(true);
      const unlock = () => { lock(false); submitting = false; submitBtn.disabled = false; submitBtn.textContent = "Nộp bài"; };
      const token = routeToken;
      let k;
      try {
        // [LMS] Máy chủ nhận và chấm bài trước, sau đó mới cho tải đáp án.
        if (window.LMS && window.LMS.on && mode === "full") {
          const r = await window.LMS.submit(test.testId, { clientId: draft.attemptId, answers: picks, seconds: (draft.elapsedMs || 0) / 1000 });
          if (!r.released) { submitted = true; removeKey(key); session.persist = null; return window.LMS.submitted(r); }
        }
        k = await loadKey(test);
      }
      catch (e) {
        if (token !== routeToken) return;
        unlock();
        errBox.textContent = "Chưa chấm được: " + e.message + " Bài làm của em vẫn được giữ. Em kiểm tra mạng rồi bấm Nộp bài lại nhé.";
        errBox.hidden = false;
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
      if (App.ToeicSubmit && App.ToeicSubmit.stampOwner) App.ToeicSubmit.stampOwner(att, draft, readHistory()[att.testId]);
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

    if (window.LMS && window.LMS.on) window.LMS.track(test.testId, order.length, () => Object.keys(draft.picks).length);
    const submitBtn = el("button", { class: "btn p1-submit", type: "button", onclick: confirmSubmit }, "Nộp bài");
    const newBtn = mode === "full" ? el("button", { class: "btn btn-sm btn-outline", type: "button", onclick: async () => {
      const ok = await App.modal({ title: "Xóa bài đang làm?", body: el("p", {}, "Bài đang làm dở của đề này sẽ bị xóa và em bắt đầu lượt mới."), confirmText: "Xóa và làm lượt mới", cancelText: "Giữ bài đang làm" });
      if (!ok) return;
      submitted = true; removeKey(key); session.persist = null; route();
    } }, "Bỏ bài này, làm lượt mới") : null;

    shell = RD.openApp(C.container, {
      part: 7, title: test.title, badge: mode === "retry" ? "Luyện lại" : null, status: exam.counter, submit: submitBtn, sheetMode: "popup", fit: true,
      settings: LS.createSettings({
        sections: [exam.settings(), newBtn ? { title: "Bài đang làm", nodes: newBtn } : null],
        guide: [
          "Văn bản và câu hỏi cuộn riêng. Kéo thanh ở giữa để đổi độ rộng hai cột.",
          marker.supported ? "Bôi đen một đoạn rồi bấm Tô màu để đánh dấu. Dấu tô chỉ lưu trên máy này, theo từng lượt làm." : null,
          draft.settings && (draft.settings.shuffleGroups || draft.settings.shuffleOptions) ? "Lượt này " + [draft.settings.shuffleGroups ? "đã đảo thứ tự nhóm" : "", draft.settings.shuffleOptions ? "đã đảo thứ tự phương án" : ""].filter(Boolean).join(", ") + "." : null,
          mode === "retry" ? "Chỉ hiện các câu sai hoặc bỏ trống, kèm đủ tài liệu của nhóm." : null,
          keyNote(), CAN_STORE ? storageNote() : null]
      }),
      notice: [errBox, CAN_STORE ? null : storageNote(),
        migrated ? el("p", { class: "alert alert-ok p7-migrated" }, "Bài đọc đã chuyển từ ảnh sang văn bản. Câu hỏi, phương án và đáp án không đổi nên bài làm dở của em được giữ nguyên.") : null],
      main: exam.split.el, sheet: exam.sheet, bottom: exam.bar
    });
    exam.closeSheet = shell.closeSheet;
    exam.start(resumed);
    const done = Object.keys(draft.picks).length;
    if (resumed && (done || Object.keys(draft.flags).length) && App.toast) App.toast("Đang làm tiếp bài dở, đã chọn " + done + "/" + order.length + " câu.");

    session = { persist, cleanup: () => {
      marker.destroy();
      document.removeEventListener("visibilitychange", onVis);
    } };
  }

  // ================= 3. Kết quả và xem lại =================
  function showResult(paper, n, passed, token) {
    const test = paper.test;
    const list = V ? [] : attemptsOf(test.testId);   // giáo viên xem bài đã nộp: không trộn lượt làm thử trên máy này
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
        V ? V.backLink() : el("div", { class: "btn-row" }, el("a", { class: "btn", href: hashFor(test, "full") }, "Làm đề này"), el("a", { class: "btn btn-ghost", href: "#" }, "Quay về danh sách")));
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

      // Kết quả từng nhóm
      const groupTable = el("details", { class: "p5-skills p7-group-res" },
        el("summary", {}, "Kết quả từng nhóm"),
        el("div", { class: "p7-table-wrap" }, el("table", { class: "p5-skill-table" },
          el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Nhóm"), el("th", { scope: "col" }, "Câu"), el("th", { scope: "col" }, "Loại"), el("th", { scope: "col" }, "Đúng"), el("th", { scope: "col" }, "Sai"), el("th", { scope: "col" }, "Trống"))),
          el("tbody", {}, groups.map((g) => {
            const ids = idsOf(g);
            const c = (s) => String(ids.filter((id) => det[id].status === s).length);
            return el("tr", { "data-gid": g.id },
              el("th", { scope: "row" }, el("a", { href: "#xem-" + g.id, onclick: (e) => { e.preventDefault(); review.nav.setFilter("all"); review.nav.show(review.nav.find(idsOf(g)[0])); } }, "Nhóm " + g.no)),
              el("td", {}, range(paper, ids)),
              el("td", {}, KIND[g.kind] || g.kind),
              el("td", {}, c("correct") + "/" + ids.length),
              el("td", {}, c("wrong")),
              el("td", {}, c("blank")));
          })))));

      const toRetry = res.details.filter((d) => d.status !== "correct").map((d) => d.id);
      const startRetry = () => {
        const set = new Set(toRetry);
        const order = [], gl = [];
        groups.forEach((g) => { const ids = g.questionIds.filter((id) => set.has(id)); if (ids.length) { gl.push(g.id); ids.forEach((id) => order.push(id)); } });
        const d = newDraft(paper, "retry", order, gl, false, { shuffleGroups: false, shuffleOptions: false, from: att.attemptId });
        writeJson(draftKey(test.testId, "retry"), d);
        go(hashFor(test, "retry"));
      };
      const summary = App.ToeicReview.createSummary({
        main: sc.correct + "/" + sc.total, percent: pct(sc),
        chips: [["is-correct", "Đúng " + sc.correct], ["is-wrong", "Sai " + sc.wrong], ["is-blank", "Bỏ trống " + sc.blank]],
        actions: V ? V.backLink() : [
          toRetry.length ? el("button", { class: "btn btn-outline rd-retry", type: "button", onclick: startRetry }, "Luyện câu sai, trống (" + toRetry.length + ")") : null,
          el("a", { class: "btn btn-outline", href: hashFor(test, "full") }, "Làm lại đề")],
        notice: V ? V.info : null,
        status: !V && att.mode === "full" && App.ToeicSubmit ? App.ToeicSubmit.statusNode(att.attemptId) : null,
        details: [
          el("p", {}, subtitle + "."),
          el("p", {}, "Điểm luyện tập. " + PRACTICE_MSG + ". Không quy đổi sang thang điểm TOEIC."),
          att.elapsedMs >= 1000 ? el("p", {}, "Thời gian làm: " + fmtDuration(att.elapsedMs)) : null,
          att.mode === "retry" ? el("p", {}, "Lượt luyện lại chỉ chấm các câu đang luyện và được lưu riêng, không thay kết quả bài làm cả đề.") : null,
          groupTable, historyBlock(test, list, attIndex)]
      });
      let textRoot = null;
      const marker = RD.marker({ root: () => textRoot, marks: readMarks(paper.testId, paper.version, att.attemptId), onChange: (m) => saveMarks(paper.testId, paper.version, att.attemptId, m) });
      const font = fontTools(() => (textRoot ? [textRoot] : []));
      const review = RD.groupReview(C.container, {
        part: 7, title: test.title, att, det, groups, noun: "Nhóm", summary, keyLabel: KEY_LABEL,
        badge: V ? "Bài đã nộp" : att.mode === "retry" ? "Kết quả luyện lại" : "Kết quả", status: el("span", { class: "ls-count" }, sc.correct + "/" + sc.total),
        questionsOf: (g) => idsOf(g).map((id) => paper.byId.get(id)),
        meta: (g) => [el("span", { class: "p6-genre" }, KIND[g.kind] || g.kind), docNav(g, () => review.split.left)],
        tools: font.node,
        text(g) {
          textRoot = el("div", { class: "p7-body" }, passageText(g, "nhóm " + g.no), ocrNote(g));
          font.apply();
          requestAnimationFrame(marker.paint);
          return el("div", {}, textRoot, RD.passageTranslation(k, g.id));
        },
        prompt: (q) => el("p", { class: "rd-sol-q", lang: "en" }, q.question),
        notes: (d) => [
          d.needsReview ? el("p", { class: "alert alert-warn p5-note" }, "Câu này cần rà soát: đáp án tham khảo vẫn tính trong điểm luyện tập nhưng có thể chưa chính xác.") : null,
          isText(d.explanation) ? el("div", { class: "rv-expl" }, el("h3", {}, "Giải thích"), el("p", {}, d.explanation)) : el("p", { class: "rd-sol-note" }, "Bộ đề chưa có lời giải và dẫn chứng. " + (V ? "Bạn" : "Em") + " đối chiếu với văn bản nhé.")].concat(RD.answerNotes(d)),
        notice: legacy ? el("p", { class: "alert alert-ok p7-legacy-note" }, "Lượt này làm trên bản bài đọc dạng ảnh. Câu hỏi, phương án và đáp án không đổi nên phần này dùng bài đọc văn bản. Điểm giữ nguyên như lúc nộp.") : null,
        guide: ["Chọn bộ lọc thì nút trước, sau chỉ đi qua các câu trong bộ lọc, văn bản đổi theo đúng nhóm.", V ? V.guide : "Nhãn A–D là thứ tự em đã thấy khi làm bài.", V ? null : keyNote()]
      });
      shell = review;
      session = { persist: null, cleanup: () => marker.destroy() };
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
