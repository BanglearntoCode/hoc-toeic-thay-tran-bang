/*
 * LMS phía trình duyệt: phiên đăng nhập, nội dung được bảo vệ, nộp bài, đồng bộ tiến độ giữa các máy.
 * Mã của từng khóa chỉ cần: LMS.on, LMS.submit(), LMS.submitted(), LMS.failed(), LMS.merge(), LMS.reload(), LMS.track(), LMS.identity.
 */
(function () {
  "use strict";
  if (window.LMS) return;
  var C = window.LMS_CONFIG, ROOT = window.LMS_ROOT, LSraw = window.localStorage, P = Storage.prototype, rawSet = P.setItem, rawDel = P.removeItem, realFetch = window.fetch.bind(window);
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "lms-auth" } });
  function err(msg, x) { return Object.assign(new Error(msg), { lms: true }, x); }
  function el(tag, attrs) { var n = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { if (k === "onclick") n.onclick = attrs[k]; else if (attrs[k] != null) n.setAttribute(k, attrs[k]); }); for (var i = 2; i < arguments.length; i++) if (arguments[i] != null) n.append(arguments[i]); return n; }

  async function rpc(fn, args) {
    var r = await sb.rpc(fn, args || {});
    if (r.error) throw err(/fetch|network|load failed/i.test(r.error.message) ? "Mất kết nối tới hệ thống lớp học." : r.error.message, { code: r.error.code, network: /fetch|network|load failed/i.test(r.error.message) });
    return r.data;
  }

  // ============ Phiên đăng nhập ============
  /** Bản phiên Supabase đang giữ trong máy: chỉ để biết máy này đang là tài khoản nào, không dùng để suy ra quyền. */
  function stored() { try { var s = JSON.parse(LSraw.getItem("lms-auth")); return s && s.user ? s : null; } catch (e) { return null; } }
  /** Phiên hiện tại. null = chưa đăng nhập. Mất mạng lúc cần gia hạn thì báo lỗi mạng, KHÔNG coi là đã đăng xuất. */
  async function getSession() {
    var r = await sb.auth.getSession();
    if (r.data.session) return r.data.session;
    if (r.error && stored()) throw err("Mất kết nối tới hệ thống lớp học. Em kiểm tra mạng rồi thử lại.", { network: true });
    return null;
  }
  /** Hồ sơ và quyền do máy chủ trả lời. Thẻ truy cập vừa hết hạn thì gia hạn một lần rồi hỏi lại. */
  async function loadMe() {
    try { return await rpc("me"); } catch (e) {
      if (!/^PGRST30[1-3]$/.test(e.code || "")) throw e;
      var r = await sb.auth.refreshSession();
      if (r.data.session) return rpc("me");
      if (stored()) throw err("Mất kết nối tới hệ thống lớp học. Em kiểm tra mạng rồi thử lại.", { network: true });
      return null;
    }
  }
  /** Mở phiên cho trang cần đăng nhập. kind: "course" (trang học) hoặc "portal" (góc học tập, trang quản lý). */
  async function openSession(kind) {
    var s = await getSession(); if (!s) return null;
    var me = await loadMe(); if (!me) { await sb.auth.signOut({ scope: "local" }); return null; }
    LMS.user = s.user; LMS.me = me; LMS.staff = !!(me.admin || me.teacher); guarded = kind; return me;
  }
  var guarded = null, leaving = false, told = null, watchers = [];
  function onAuth(fn) { watchers.push(fn); }
  // Không gọi hàm nào của Supabase ngay trong callback này: thư viện đang giữ khóa phiên, gọi vào sẽ treo.
  sb.auth.onAuthStateChange(function (ev, s) {
    setTimeout(function () { var now = stored(); if ((s && s.user.id) === (now ? now.user.id : null)) settleAuth(ev, s); else resync(ev); }, 0);
  });
  function resync(ev) { return getSession().then(function (s) { settleAuth(ev || "RESYNC", s); }, function () { /* mất mạng: giữ nguyên trạng thái đang có */ }); }
  function settleAuth(ev, s) {
    if (leaving) return;
    var uid = s ? s.user.id : null; LMS.user = s ? s.user : null;
    watchers.forEach(function (fn) { fn(ev, LMS.user); });
    if (!guarded || !document.body) return;
    if (uid === LMS.me.id) { if (told) { told = null; var d = document.querySelector("dialog.lms-notice[data-auth]"); if (d) { d.close(); d.remove(); } if (LMS.on) schedule(); } return; }
    if (ev === "RESTORE") { leaving = true; location.reload(); return; }
    if (told === (uid || "out")) return; told = uid || "out";
    stopTrack();
    var kept = guarded === "course" ? " Phần bài em đã làm vẫn được giữ trên máy này." : "";
    var n = uid ? notice("Đã đổi tài khoản", "Trình duyệt này vừa đăng nhập bằng tài khoản khác ở tab khác." + kept + " Tải lại trang để tiếp tục bằng tài khoản mới.", [["Tải lại trang", function () { told = null; location.reload(); }]], true)
      : notice("Phiên đăng nhập đã kết thúc", "Tài khoản đã đăng xuất hoặc phiên đã hết hạn." + kept + " Đăng nhập lại để học tiếp và nộp bài.", [["Đăng nhập lại", toLogin]].concat(guarded === "course" ? [["Ở lại trang", null]] : []), true);
    n.setAttribute("data-auth", "");
  }
  /** Gắn lại được nhiều lần: trang học được dựng lại bằng document.open nên trình lắng nghe cũ bị xóa. */
  function listen() { window.addEventListener("storage", onStorage); window.addEventListener("pageshow", onShow); window.addEventListener("online", onOnline); }
  function onStorage(e) { if (e.key === "lms-auth" || e.key === null) resync(); }
  function onShow(e) { if (e.persisted) { leaving = false; told = null; resync("RESTORE"); } }
  function onOnline() { resync("ONLINE"); }
  /** Đăng xuất chỉ trên trình duyệt này, sau khi gửi nốt tiến độ. Mất mạng vẫn đăng xuất được; phần chưa gửi còn trên máy. */
  async function logout() {
    leaving = true; var wait = function () { return new Promise(function (ok) { setTimeout(ok, 4000); }); };
    try { await Promise.race([push(), wait()]); } catch (e) { /* bản nháp còn trên máy */ }
    try { await Promise.race([sb.auth.signOut({ scope: "local" }), wait()]); } catch (e) { /* xóa phiên ở dưới */ }
    if (stored()) rawDel.call(LSraw, "lms-auth");
    try { sessionStorage.removeItem("lms-next"); sessionStorage.removeItem("lms-name"); sessionStorage.removeItem("tb-viec-hoc-xac-nhan-v1"); } catch (e) { /* bỏ qua */ }
  }

  // ============ Khóa được cấp ============
  async function rows(table, cols) {
    for (var out = [], i = 0; ; i += 1000) {
      var r = await sb.from(table).select(cols).order("id").range(i, i + 999);
      if (r.error) throw err("Chưa tải được khóa học. Em thử lại nhé.");
      out = out.concat(r.data); if (r.data.length < 1000) return out;
    }
  }
  /**
   * Nguồn duy nhất cho "em được học gì": góc học tập, danh mục ở trang chủ. Quyền từng bài do máy chủ tính (my_exercises), ở đây chỉ gom nhóm.
   * → { uid, ex: Map mã bài → bài, mods, hp10, courses: [{ id, title, mods: [{ id, title, xs: [bài đang mở] }], practice, exams, tasks }] }
   * tasks: số bài chuyên đề vào 10 thầy đang giao. Các bài này không nằm trong mods vì chỉ mở theo nhiệm vụ.
   * courses chỉ gồm khóa có ít nhất một phần học được. hp10: tổng quan khóa vào 10, null nếu không thuộc khóa đó.
   */
  async function access() {
    var uid = LMS.user && LMS.user.id, ord = function (a, b) { return a.ord - b.ord; };
    var d = await Promise.all([rpc("my_exercises"), rows("exercises", "id,module_id,title,ord,kind,question_count,url"), rows("course_modules", "id,course_id,title,ord"), rows("courses", "id,title,ord"),
      rpc("hp10_overview").catch(function (e) { if (e.code === "42501" || e.code === "PGRST202") return null; throw e; })]);
    var mine = new Map(d[0].map(function (m) { return [m.id, m]; })), ex = new Map(d[1].map(function (e) { return [e.id, Object.assign({}, e, mine.get(e.id), { id: e.id })]; }));
    var by = {}, hp = d[4] && !d[4].staff ? d[4] : null; ex.forEach(function (x) { if (x.open && x.module_id !== "vao10_cd") (by[x.module_id] = by[x.module_id] || []).push(x); });
    var mods = d[2].sort(ord), courses = d[3].sort(ord).map(function (c) {
      var v = c.id === "vao10";
      return { id: c.id, title: c.title, practice: !!(v && hp && hp.practice), exams: v && hp ? hp.exams.filter(function (e) { return e.open; }).length : 0, tasks: v && hp && hp.tasks ? hp.tasks.length : 0,
        mods: mods.filter(function (m) { return m.course_id === c.id && by[m.id]; }).map(function (m) { return { id: m.id, title: m.title, xs: by[m.id].sort(ord) }; }) };
    }).filter(function (c) { return c.mods.length || c.practice || c.tasks; });
    return { uid: uid, ex: ex, mods: mods, hp10: hp, courses: courses };
  }

  // ============ Khởi động ============
  async function boot() {
    var me = await openSession("course");
    if (!me) { toLogin(); return false; }
    if (me.needs_mfa) { location.replace(ROOT + "quan-ly.html"); return false; }
    if (!LMS.staff && !(me.student && me.student.active)) { location.replace(ROOT + "hoc-tap.html"); return false; }
    LMS.on = true;
    await serviceWorker();
    if (LMS.staff) { LMS.identity = { id: "gv-" + me.id, name: me.name || "Giáo viên", className: "XEM THỬ" }; }
    else {
      var cls = me.student.classes.filter(function (c) { return c.ok; })[0] || me.student.classes[0];
      LMS.identity = { id: "lms-" + me.student.id, name: me.student.name, className: cls ? cls.name : "Tự học" };
    }
    claimDevice(me.id);
    if (!LMS.staff) await pull();
    fillProfiles(); patchStorage(); patchFetch();
    if (Object.keys(dirty()).length) schedule();
    return true;
  }
  function toLogin() { try { sessionStorage.setItem("lms-next", location.href); } catch (e) { /* bỏ qua */ } location.replace(ROOT + "dang-nhap.html"); }
  async function serviceWorker() {
    if (!("serviceWorker" in navigator)) throw err("Trình duyệt này không mở được bài học. Em chép đường dẫn rồi mở bằng Chrome hoặc Safari nhé.");
    navigator.serviceWorker.addEventListener("message", function (e) { if (e.data && e.data.lms === "sign") sign(e.data.path).then(function (u) { e.ports[0].postMessage(u); }); });
    if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages();
    await navigator.serviceWorker.register(ROOT + "lms-sw.js", { updateViaCache: "none" });
    if (navigator.serviceWorker.controller) return;
    await Promise.race([new Promise(function (ok) { navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true }); }), new Promise(function (_, no) { setTimeout(function () { no(err("Chưa mở được kho audio. Em tải lại trang nhé.")); }, 8000); })]);
  }
  /** Chạy mỗi khi trang được dựng lại (document.open xóa hết trình lắng nghe cũ). */
  function bind() {
    window.addEventListener("pagehide", flushOnLeave);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") push(); });
    window.addEventListener("online", schedule);
    window.addEventListener("hashchange", function (e) {
      if (isResultUrl() && Object.keys(locked).some(function (k) { return /KHOA_LUYEN_DE_TOEIC/.test(k) && k.indexOf("/test_" + (location.hash.match(/test-(\d+)/) || [])[1] + "/") > 0; })) { e.stopImmediatePropagation(); notice("Đáp án đang khóa", "Đáp án của bài này sẽ mở theo lịch của thầy."); }
    });
    document.addEventListener("DOMContentLoaded", function () { if (conflictKey) showConflict(); resync(); });
    listen();
    sb.auth.startAutoRefresh();
  }
  // ============ Hồ sơ dùng chung cho các khóa ============
  function setJson(k, v) { rawSet.call(LSraw, k, JSON.stringify(v)); }
  function fillProfiles() {
    var me = LMS.identity, now = "2026-01-01T00:00:00.000Z";
    setJson("tb-toeic-student-v1", { name: me.name, className: me.className });
    setJson("tb-lesson-profiles-v1", { active: me.id, list: [{ id: me.id, name: me.name, className: me.className }] });
    ["ttb:ielts:v2:", "listening-a1-b2:"].forEach(function (p) { setJson(p + "profiles", [{ id: me.id, name: me.name, classCode: me.className, createdAt: now }]); setJson(p + "active-profile", me.id); });
    var cfg = window.SITE_CONFIG;
    Object.defineProperty(window, "SITE_CONFIG", { configurable: true, get: function () { return cfg; }, set: function (v) { cfg = v; if (v) { v.CLASSES = [me.className]; v.TOEIC_CLASSES = [me.className]; } } });
  }

  // ============ Nội dung được bảo vệ ============
  var GUARD = [/^data\/KHOA_LUYEN_DE_TOEIC\/.+\/test_\d+\/.+\.json$/, /^data\/KHOA_[^/]+\/Buoi_[^/]+\/.+\.json$/, /^data\/goi_y_ghi_de\/.+\.json$/, /^data\/listening-a1-b2\/a1\/lessons\/.+\.json$/,
    /^ielts\/(data|reading-p\d\/data)\/reading\/passage-\d\/(lesson|cam)-.+\.json$/, /^ielts\/(data|reading-p\d\/data)\/vocabulary(-p1c)?\/(dictionary\.json|(lessons|quizzes)\/.+)$/,
    /^ielts\/data\/ielts-listening\/section-\d\/cam\d+\/.+\.json$/, /^ielts\/listening\/review-sync\/data\/.+\.json$/, /^ielts\/writing\/data\/(catalog|structures)\.json$/];
  var docs = {}, locked = {}, signed = {};
  function pathOf(u) { u = new URL(u, document.baseURI); return u.href.indexOf(ROOT) === 0 ? decodeURIComponent(u.pathname.slice(new URL(ROOT).pathname.length)) : null; }
  function isResultUrl() { return /-(luyen-lai|ket-qua|luot-\d+)$/.test(location.hash) || /ket-qua/.test(location.hash) || /result\.html$/.test(location.pathname) || /view=review/.test(location.search); }
  async function content(path) {
    if (!docs[path]) docs[path] = rpc("get_content", { p_path: path }).catch(function (e) { delete docs[path]; throw e; });
    var d = await docs[path];
    if (d.locked) { locked[path] = 1; if (isResultUrl()) { notice("Đáp án đang khóa", "Đáp án của bài này sẽ mở theo lịch của thầy."); throw err("Đáp án đang khóa."); } } else delete locked[path];
    return d.locked ? d.body : withNotes(path, d.body);
  }
  /**
   * Lời giải, bản dịch, từ vựng TOEIC Part 5, 6, 7 đang nằm trong answers.json công khai trên GitHub, chưa nhập lên máy chủ.
   * Chỉ bổ sung khi máy chủ đã mở đáp án và bản trên máy chủ chưa đủ: Part 5 thiếu lời giải, Part 6 và 7 thiếu bản dịch bài đọc
   * (máy chủ có thể đang giữ lời giải Part 6 bản cũ). Đáp án và điểm luôn lấy từ máy chủ.
   */
  var NOTES = /^data\/KHOA_LUYEN_DE_TOEIC\/READING\/PART_[567]\/test_\d+\/answers\.json$/;
  async function withNotes(path, body) {
    if (!NOTES.test(path) || !body || !body.answers) return body;
    if (/PART_5/.test(path) ? Object.keys(body.answers).some(function (id) { return body.answers[id].explanation; }) : body.passageNotes) return body;
    try {
      var r = await realFetch(ROOT + path, { cache: "no-cache" }), pub = r.ok ? await r.json() : null;
      if (pub && pub.testId === body.testId && pub.version === body.version) Object.keys(body.answers).forEach(function (id) {
        var a = body.answers[id], n = pub.answers[id];
        if (n && n.correctAnswer === a.correctAnswer) ["explanation", "translation", "vocabulary", "needsReview"].forEach(function (k) { if (n[k] != null) a[k] = n[k]; });
      });
      if (pub && pub.testId === body.testId && pub.version === body.version && pub.passageNotes) body.passageNotes = pub.passageNotes;   // bản dịch cả bài đọc
    } catch (e) { /* không tải được lời giải: vẫn chữa bài bằng đáp án */ }
    return body;
  }
  function forget() { Object.keys(locked).forEach(function (k) { delete docs[k]; delete locked[k]; }); }
  async function sign(path) {
    var c = signed[path]; if (c && c.until > Date.now()) return c.url;
    var r = await sb.storage.from("lms-media").createSignedUrl(path, 14400);
    if (r.error || !r.data) return null;
    signed[path] = { url: r.data.signedUrl, until: Date.now() + 3 * 36e5 }; return r.data.signedUrl;
  }
  var json = function (o, status) { return new Response(JSON.stringify(o), { status: status || 200, headers: { "Content-Type": "application/json" } }); };
  function patchFetch() {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : input && input.url || String(input);
      if (/^https:\/\/script\.google\.com\//.test(url) && init && init.method === "POST") return oldEndpoint(init.body);
      var p = null; try { p = pathOf(url); } catch (e) { /* để fetch thật báo lỗi */ }
      if (p && GUARD.some(function (r) { return r.test(p); })) return content(p).then(json, function (e) {
        if (e.code === "42501") { notice("Chưa mở được bài này", e.message); return json({ message: e.message }, 403); }
        if (e.network) throw new TypeError(e.message);
        return json({ message: e.message }, 500);
      });
      return realFetch(input, init);
    };
  }
  /** Các khóa cũ vẫn "gửi kết quả lên Apps Script". Khi LMS bật, máy chủ đã chấm, lưu và tự đồng bộ Sheets nên ở đây chỉ trả lời thay. */
  async function oldEndpoint(body) {
    var p = JSON.parse(body), id = p.submissionId || p.attemptId, ok = { ok: true, submissionId: p.submissionId, attemptId: p.attemptId };
    if (p.action !== "submit_lesson" && p.action !== "ielts_writing_submit") return json(ok);
    if (LMS.staff && p.action === "ielts_writing_submit") return json({ ok: false, message: "Tài khoản giáo viên chỉ xem thử, không nộp bài viết." });
    try {
      if (LMS.staff) return json(Object.assign(ok, await tryLesson(p)));
      if (p.action === "ielts_writing_submit") { await submit(p.lessonId, { clientId: id, answers: { essay: p.essay }, seconds: p.durationSec }); return json(ok); }
      var r = await submit(lessonExercise(p), { clientId: id, answers: { format: p.format, attemptCode: p.attemptCode, items: p.items }, startedAt: p.startedAt });
      return json(Object.assign(ok, r.lesson, { duplicate: !!r.duplicate }));
    } catch (e) { if (e.network) throw new TypeError(e.message); return json({ ok: false, message: e.message, retry: !e.final }); }
  }

  /** Giáo viên làm thử bài theo buổi: máy chủ trả đáp án của đúng các câu đã làm, chấm ngay tại đây bằng bộ chấm của máy chủ. Không lưu lên hệ thống. */
  async function tryLesson(p) {
    var keys, m;
    try { keys = await rpc("staff_lesson_keys", { p_exercise: lessonExercise(p), p_ids: p.items.map(function (i) { return i.id; }) }); }
    catch (e) { if (e.code === "PGRST202") throw err("Phần xem lời giải cho giáo viên chưa bật trên máy chủ. Hãy báo Admin."); throw e; }
    try { m = await import(ROOT + "assets/js/lms/lib/lesson-grade.mjs?v=20261227a"); } catch (e) { throw err("Chưa tải được bộ chấm.", { network: true }); }
    var g = m.gradeLesson(p.items, keys);
    return { submissionCode: "", receivedAt: new Date().toISOString(), result: { scores: g.scores, items: g.items.map(function (i) { return m.publicItem(i, true); }) } };
  }
  function lessonExercise(p) { return (p.courseId === "KHOA_LUYEN_12_THI" ? "t12:" : "gr:") + p.lessonId; }

  // ============ Nộp bài ============
  async function submit(exerciseId, o) {
    if (LMS.staff) return { released: true, staff: true };
    var s; try { s = await getSession(); } catch (e) { throw err("Chưa gửi được bài vì mất kết nối. Bài làm vẫn được giữ, em thử nộp lại nhé.", { network: true }); }
    if (!s) throw err("Phiên đăng nhập đã hết. Bài làm vẫn được giữ, em đăng nhập lại rồi nộp nhé.", { login: true });
    if (s.user.id !== LMS.me.id) throw err("Trình duyệt đã chuyển sang tài khoản khác nên bài chưa được nộp. Bài làm vẫn được giữ, em đăng nhập lại đúng tài khoản rồi nộp nhé.", { login: true });
    var sec = o.seconds != null ? o.seconds : o.startedAt ? (Date.now() - Date.parse(o.startedAt)) / 1000 : 0, r, j;
    try {
      r = await realFetch(C.SUPABASE_URL + "/functions/v1/submit", { method: "POST", headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: "Bearer " + s.access_token }, signal: AbortSignal.timeout ? AbortSignal.timeout(45000) : undefined,
        body: JSON.stringify({ action: "submit", exercise_id: exerciseId, client_id: String(o.clientId), answers: o.answers, duration: Math.max(0, Math.round(sec) || 0), mode: o.mode }) });
      j = await r.json();
    } catch (e) { throw err("Chưa gửi được bài vì mất kết nối. Bài làm vẫn được giữ, em thử nộp lại nhé.", { network: true }); }
    if (!r.ok || !j.ok) throw err(j.error || "Máy chủ chưa nhận được bài.", { final: r.status === 422 || r.status === 403 });
    stopTrack(); if (j.released) forget();
    return j;
  }
  /** Đã nộp nhưng thầy chưa mở đáp án: báo điểm (nếu có) và đưa về góc học tập. */
  function submitted(r) {
    var s = r.submission, t = s.status === "PENDING_REVIEW" ? "Bài đã nộp và đang chờ thầy chấm." : s.scale === "band" ? "Đúng " + s.correct + "/" + s.total + " câu, band " + (s.band == null ? "dưới 2.5" : Number(s.band).toFixed(1)) + "." : "Đúng " + s.correct + "/" + s.total + " câu.";
    notice("Đã nộp bài", t + " Đáp án và phần giải thích sẽ mở theo lịch của thầy.", [["Về góc học tập", function () { location.href = ROOT + "hoc-tap.html#ket-qua"; }]], true);
  }
  function failed(e) { notice("Chưa nộp được bài", e.message, e.login ? [["Đăng nhập lại", function () { push().finally(toLogin); }]] : null); }
  function notice(title, msg, buttons, keep) {
    var old = document.querySelector("dialog.lms-notice"); if (old) old.remove();
    var d = el("dialog", { class: "lms-notice", "aria-labelledby": "lms-nt" }, el("h2", { id: "lms-nt" }, title), el("p", {}, msg));
    d.style.cssText = "border:0;border-radius:16px;padding:24px;max-width:min(440px,calc(100vw - 32px));box-shadow:0 20px 60px rgba(0,0,0,.25);font:16px/1.6 'Be Vietnam Pro',system-ui,sans-serif;color:#1F2430";
    d.firstChild.style.cssText = "margin:0 0 8px;font-size:20px"; var row = el("div"); row.style.cssText = "display:flex;gap:10px;flex-wrap:wrap;margin-top:16px";
    (buttons || [["Đóng", null]]).forEach(function (b, i) { var x = el("button", { type: "button", onclick: function () { d.close(); d.remove(); if (b[1]) b[1](); } }, b[0]); x.style.cssText = "font:inherit;font-weight:600;min-height:44px;padding:0 18px;border-radius:10px;border:1px solid #C90012;cursor:pointer;" + (i ? "background:#fff;color:#A5000F" : "background:#C90012;color:#fff"); row.append(x); });
    d.append(row); if (keep) d.addEventListener("cancel", function (e) { e.preventDefault(); });
    (document.body || document.documentElement).append(d); d.showModal(); return d;
  }

  /** Chép dữ liệu đầy đủ vào ĐÚNG các đối tượng đang dùng, để màn hình kết quả thấy đáp án mà không phải nạp lại trang. */
  function merge(t, s, seen) {
    seen = seen || new WeakSet(); if (seen.has(s)) return t; seen.add(s);
    var obj = function (x) { return x && typeof x === "object"; };
    if (s instanceof Map) { s.forEach(function (v, k) { if (obj(v) && obj(t.get(k))) merge(t.get(k), v, seen); else t.set(k, v); }); return t; }
    if (Array.isArray(s) && t.length !== s.length) { t.length = 0; s.forEach(function (v) { t.push(v); }); return t; }
    Object.keys(s).forEach(function (k) { if (obj(s[k]) && obj(t[k]) && Array.isArray(s[k]) === Array.isArray(t[k])) merge(t[k], s[k], seen); else { try { t[k] = s[k]; } catch (e) { /* thuộc tính chỉ đọc */ } } });
    delete t.lmsLocked; return t;
  }
  /** Tải lại tài liệu theo URL (đã mở đáp án) rồi chép vào đối tượng đang dùng. */
  async function reload(target, url) { var r = await window.fetch(url); if (!r.ok) throw err("Đã nộp bài nhưng chưa tải được đáp án. Em mở lại bài để xem."); return merge(target, await r.json()); }

  // ============ Hoạt động trực tiếp ============
  var timer = null;
  function stopTrack() { clearInterval(timer); timer = null; }
  function track(exerciseId, total, answered) {
    if (LMS.staff) return; stopTrack();
    var beat = function () { if (document.visibilityState === "visible" && mine()) rpc("open_attempt", { p_exercise: exerciseId, p_total: total, p_answered: answered() || 0 }).catch(function () { /* mất mạng tạm thời */ }); };
    beat(); timer = setInterval(beat, 60000);
  }

  // ============ Đồng bộ tiến độ ============
  var SYNC = ["tb-toeic-history-v1", "tb-toeic-draft-v1", "tb-lesson-draft-v1-", "tb-lesson-history-v1", "tb-so-tay-v1", "ttb:ielts:v2:", "ttb:ielts:annotations:v1:", "ielts:writing:v1:", "ieltsReadingFull:v1:", "ieltsListening:v1:", "ieltsListeningFull:v1:", "listening-a1-b2:"], SKIP = /syncq:|(^|:)profiles$|active-profile$|:lock:|prefs$/;
  function synced(k) { return SYNC.some(function (p) { return k.indexOf(p) === 0; }) && !SKIP.test(k); }
  function readMap(k) { try { return JSON.parse(LSraw.getItem(k)) || {}; } catch (e) { return {}; } }
  function dirty() { return readMap("lms-dirty"); }
  function mark(k) { var d = dirty(); if (!d[k]) { d[k] = 1; setJson("lms-dirty", d); } schedule(); }
  /** Máy vẫn đang là tài khoản đã mở trang này. Sai thì không gửi gì lên: dữ liệu người này không được lẫn sang người kia. */
  function mine() { var s = stored(); return !!(LMS.me && s && s.user.id === LMS.me.id && LSraw.getItem("lms-owner") === LMS.me.id); }
  /** Tab cũ còn mở sau khi máy đã sang tài khoản khác: bản nháp ghi vào ngăn riêng của chủ cũ, lần sau họ đăng nhập sẽ có lại. */
  function aside(k, v) {
    var o = LSraw.getItem("lms-owner"); if (!o || o === LMS.me.id || !synced(k)) return false;
    if (!/draft/.test(k) && k.indexOf(LMS.identity.id) < 0) return true;
    var pre = "lms-stash|" + LMS.me.id + "|", d = readMap(pre + "lms-dirty"); d[k] = 1; setJson(pre + "lms-dirty", d);
    if (v == null) rawDel.call(LSraw, pre + k); else rawSet.call(LSraw, pre + k, v); return true;
  }
  function patchStorage() {
    if (LMS.staff) return;
    P.setItem = function (k, v) { if (this === LSraw && aside(k, v)) return; var same = this === LSraw && LSraw.getItem(k) === String(v); rawSet.call(this, k, v); if (this === LSraw && !same && synced(k)) mark(k); };
    P.removeItem = function (k) { if (this === LSraw && aside(k, null)) return; var had = this === LSraw && LSraw.getItem(k) != null; rawDel.call(this, k); if (had && synced(k)) mark(k); };
  }
  function rename(from, to) { var v = LSraw.getItem(from); rawDel.call(LSraw, from); rawSet.call(LSraw, to, v); }
  function allKeys() { return Object.keys(LSraw); }
  /** Máy dùng chung: dữ liệu của người khác (hoặc bài làm trước khi có tài khoản) được cất riêng, không trộn, không xóa. */
  function claimDevice(uid) {
    var owner = LSraw.getItem("lms-owner"); if (owner === uid) return;
    allKeys().forEach(function (k) { if (synced(k) || (owner && /^lms-(ver|dirty|pull)$/.test(k)) || (!owner && (/profiles(-v1)?$/.test(k) || k === "tb-toeic-student-v1"))) rename(k, "lms-stash|" + (owner || "may-nay") + "|" + k); });
    var pre = "lms-stash|" + uid + "|"; allKeys().forEach(function (k) { if (k.indexOf(pre) === 0) rename(k, k.slice(pre.length)); });
    rawSet.call(LSraw, "lms-owner", uid);
  }
  async function pull() {
    var since = LSraw.getItem("lms-pull") || "1970-01-01T00:00:00Z", ver = readMap("lms-ver"), d = dirty(), last = new Date(Date.parse(since) - 120000).toISOString();   // lùi 2 phút phòng bản ghi vào trễ
    for (;;) {
      var r = await sb.from("client_state").select("key,value,version,updated_at").gt("updated_at", last).order("updated_at").limit(200);
      if (r.error) throw err("Chưa lấy được tiến độ từ tài khoản.");
      if (!mine()) return;
      r.data.forEach(function (x) { if (!d[x.key] && ver[x.key] !== x.version) { if (x.value == null) rawDel.call(LSraw, x.key); else rawSet.call(LSraw, x.key, x.value); ver[x.key] = x.version; } last = x.updated_at; });
      if (r.data.length < 200) break;
    }
    setJson("lms-ver", ver); if (Date.parse(last) > Date.parse(since)) rawSet.call(LSraw, "lms-pull", last);
  }
  var pushT = null, pushing = null, conflictKey = null, conflictData = null;
  function schedule() { if (!pushT) pushT = setTimeout(function () { pushT = null; push(); }, 3000); }
  function push() { if (!pushing) pushing = doPush().finally(function () { pushing = null; }); return pushing; }
  async function doPush() {
    if (LMS.staff || !mine()) return;
    var d = dirty(), keys = Object.keys(d);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], v = LSraw.getItem(k), ver = readMap("lms-ver"), r; if (k === conflictKey) continue; if (!mine()) return;
      try { r = await rpc("save_state", { p_key: k, p_value: v, p_base: ver[k] || 0, p_force: false }); } catch (e) { if (e.network) setTimeout(schedule, 20000); else console.warn("[LMS] chưa lưu được", k, e.message); return; }
      if (!r.ok) {
        var m = /history/.test(k) ? mergeHistory(r.value, v) : null;
        if (m) { rawSet.call(LSraw, k, m); ver[k] = r.version; setJson("lms-ver", ver); schedule(); continue; }
        conflictKey = k; conflictData = r; showConflict(); continue;
      }
      ver = readMap("lms-ver"); ver[k] = r.version; setJson("lms-ver", ver);
      if (LSraw.getItem(k) === v) { d = dirty(); delete d[k]; setJson("lms-dirty", d); }
    }
  }
  /** Lịch sử bài đã nộp chỉ có thêm, không sửa: gộp theo mã lượt làm nên không cần hỏi người học. */
  function mergeHistory(a, b) {
    try {
      a = JSON.parse(a); b = JSON.parse(b); var id = function (x) { return x && (x.attemptId || x.submissionId); };
      var join = function (x, y) { var have = {}; x.forEach(function (i) { have[id(i)] = 1; }); return x.concat(y.filter(function (i) { return !have[id(i)]; })).sort(function (p, q) { return String(p.submittedAt || "").localeCompare(String(q.submittedAt || "")); }); };
      if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(join(a, b));
      if (!a || !b || !Object.keys(b).every(function (k) { return Array.isArray(b[k]) && (a[k] == null || Array.isArray(a[k])); })) return null;
      Object.keys(b).forEach(function (k) { a[k] = join(a[k] || [], b[k]); }); return JSON.stringify(a);
    } catch (e) { return null; }
  }
  function showConflict() {
    if (!document.body) return; var k = conflictKey, r = conflictData;
    notice("Bài này vừa được sửa trên thiết bị khác", "Bản trên thiết bị khác lưu lúc " + new Date(r.updated_at).toLocaleString("vi-VN") + ". Em muốn dùng bản nào?", [
      ["Dùng bản mới từ thiết bị khác", function () { P.setItem = rawSet; P.removeItem = rawDel; settle(k, r.version); var put = function () { if (r.value == null) rawDel.call(LSraw, k); else rawSet.call(LSraw, k, r.value); }; put(); window.addEventListener("pagehide", put); location.reload(); }],
      ["Giữ bản trên máy này", function () { rpc("save_state", { p_key: k, p_value: LSraw.getItem(k), p_base: 0, p_force: true }).then(function (x) { settle(k, x.version); }, failed); }]], true);
  }
  function settle(k, v) { var ver = readMap("lms-ver"), d = dirty(); ver[k] = v; delete d[k]; setJson("lms-ver", ver); setJson("lms-dirty", d); conflictKey = conflictData = null; }
  function flushOnLeave() {
    if (LMS.staff || !mine()) return; var t; try { t = JSON.parse(LSraw.getItem("lms-auth")).access_token; } catch (e) { return; }
    var ver = readMap("lms-ver"), left = 60000;
    Object.keys(dirty()).forEach(function (k) {
      var b = JSON.stringify({ p_key: k, p_value: LSraw.getItem(k), p_base: ver[k] || 0, p_force: false }); if (b.length > left || k === conflictKey) return; left -= b.length;
      realFetch(C.SUPABASE_URL + "/rest/v1/rpc/save_state", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: "Bearer " + t }, body: b }).catch(function () { /* lần mở sau gửi tiếp */ });
    });
  }

  // ============ Bài cũ trên máy, trước khi có tài khoản ============
  var norm = function (s) { return String(s || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase(); };
  function legacy() {
    var pre = "lms-stash|may-nay|", name = norm(LMS.identity.name), ids = {}, names = {}, g = function (k) { try { return JSON.parse(LSraw.getItem(pre + k)); } catch (e) { return null; } };
    var add = function (l) { (Array.isArray(l) ? l : []).forEach(function (p) { if (p && p.id) { names[p.name] = 1; if (norm(p.name) === name) ids[p.id] = 1; } }); };
    var lp = g("tb-lesson-profiles-v1"); add(lp && lp.list); add(g("ttb:ielts:v2:profiles")); add(g("listening-a1-b2:profiles")); var t = g("tb-toeic-student-v1"); if (t && t.name) names[t.name] = 1;
    var list = Object.keys(ids), keys = allKeys().filter(function (k) { return k.indexOf(pre) === 0 && synced(k.slice(pre.length)); });
    var mine = keys.filter(function (k) { var v = LSraw.getItem(k) || ""; return list.some(function (i) { return k.indexOf(i) >= 0 || v.indexOf(i) >= 0; }) || (t && norm(t.name) === name && /tb-toeic/.test(k)); });
    return { names: Object.keys(names), count: mine.length, keys: mine, ids: list, other: keys.length - mine.length };
  }
  function importLegacy() {
    var l = legacy(), pre = "lms-stash|may-nay|", n = 0; patchStorage();
    l.keys.forEach(function (k) {
      var to = k.slice(pre.length), v = LSraw.getItem(k); l.ids.forEach(function (i) { to = to.split(i).join(LMS.identity.id); v = v.split(i).join(LMS.identity.id); });
      var cur = LSraw.getItem(to); if (cur != null) v = /history/.test(to) ? mergeHistory(cur, v) : null;
      if (v != null) { LSraw.setItem(to, v); n++; } rawDel.call(LSraw, k);
    }); return n;
  }

  var LMS = window.LMS = { on: false, staff: false, me: null, user: null, identity: null, sb: sb, rpc: rpc, openSession: openSession, loadMe: loadMe, access: access, onAuth: onAuth, resync: resync, login: toLogin, logout: logout, boot: boot, bind: bind, submit: submit, submitted: submitted, failed: failed, merge: merge, reload: reload, track: track, notice: notice, push: push, claimDevice: claimDevice, legacy: legacy, importLegacy: importLegacy, root: ROOT, err: err };
  listen();
})();
