/*
 * HEADER & FOOTER DÙNG CHUNG – menu điện thoại (nút ☰) và năm bản quyền.
 * Không phụ thuộc file khác; chạy được cả khi thanh điều hướng được dựng lại bằng App.Courses.renderNav().
 */
(function () {
  "use strict";

  const header = document.querySelector(".site-header");
  const toggle = header && header.querySelector(".nav-toggle");
  if (header && toggle) {
    const setOpen = (open) => {
      header.classList.toggle("nav-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Đóng menu" : "Mở menu");
    };
    toggle.addEventListener("click", () => setOpen(!header.classList.contains("nav-open")));
    // Chọn một liên kết trong menu → đóng menu
    header.addEventListener("click", (e) => { if (e.target.closest(".nav a")) setOpen(false); });
    // Phím Escape → đóng menu, trả focus về nút menu
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && header.classList.contains("nav-open")) { setOpen(false); toggle.focus(); }
    });
    // Nhấn ra ngoài header → đóng menu
    document.addEventListener("click", (e) => { if (!header.contains(e.target)) setOpen(false); });
    // Chuyển sang màn hình rộng → bỏ trạng thái mở
    const mq = window.matchMedia("(min-width: 761px)");
    const onMq = () => { if (mq.matches) setOpen(false); };
    if (mq.addEventListener) mq.addEventListener("change", onMq); else if (mq.addListener) mq.addListener(onMq);
  }

  // Năm bản quyền hiện tại
  const year = String(new Date().getFullYear());
  document.querySelectorAll("[data-current-year]").forEach((n) => { n.textContent = year; });
})();
