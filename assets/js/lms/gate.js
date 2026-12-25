/*
 * CỔNG VÀO BÀI HỌC. Đặt ngay sau config.js trong <head> của mọi trang học.
 * LMS tắt: không làm gì, trang chạy như trước. LMS bật: dừng dựng trang, kiểm tra đăng nhập và quyền, lấy tiến độ từ tài khoản,
 * rồi mới dựng lại trang. Vì vậy mã của từng khóa chạy sau khi dữ liệu đã sẵn sàng mà không phải sửa cách khởi động.
 */
(function () {
  "use strict";
  var C = window.LMS_CONFIG, src = document.currentScript.src;
  window.LMS_ROOT = new URL("../../../", src).href;
  if (!C || !C.ENABLED) {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) navigator.serviceWorker.getRegistrations().then(function (l) {
      l.forEach(function (r) { var w = r.active || r.waiting || r.installing; if (w && /\/lms-sw\.js/.test(w.scriptURL)) r.unregister(); });
    }).catch(function () {});
    return;
  }
  if (window.__lmsReady) { window.LMS.bind(); return; }                    // lần dựng thứ hai: đã đủ quyền
  document.write('<div id="lms-wait" style="font:16px/1.6 system-ui,sans-serif;padding:20vh 24px;text-align:center;color:#6B1018" role="status">Đang mở bài học…</div><plaintext style="display:none">');
  function fail(msg) {
    var w = document.getElementById("lms-wait"); w.textContent = msg + " ";
    var b = document.createElement("button"); b.textContent = "Thử lại"; b.style.cssText = "font:inherit;padding:8px 18px;border-radius:8px;border:0;background:#C90012;color:#fff"; b.onclick = function () { location.reload(); };
    w.append(document.createElement("br"), b);
  }
  function load(rel) { return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = new URL(rel, window.LMS_ROOT).href; s.onload = ok; s.onerror = function () { no(new Error("Không tải được " + rel)); }; document.head.append(s); }); }
  var v = new URL(src).search;
  load("assets/vendor/supabase-js-2.121.0.js").then(function () { return load("assets/js/lms/client.js" + v); }).then(function () { return load("assets/js/lms/account.js" + v); })
    .then(function () { return window.LMS.boot(); })
    .then(function (go) {
      if (!go) return;                                                     // đang chuyển sang trang đăng nhập hoặc kích hoạt
      return fetch(location.href.split("#")[0], { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }).then(function (html) {
        window.__lmsReady = true; document.open(); document.write(html); document.close();
      });
    })
    .catch(function (e) { console.error("[LMS]", e); fail(e && e.lms ? e.message : "Chưa kết nối được tới hệ thống lớp học. Em kiểm tra mạng rồi thử lại."); });
})();
