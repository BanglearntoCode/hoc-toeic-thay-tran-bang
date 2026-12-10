/* Tiện ích dùng chung cho mọi trang */
(function () {
  "use strict";

  const STATUS = {
    open: { label: "Đang mở", cls: "badge-open" },
    coming: { label: "Sắp mở", cls: "badge-coming" },
    done: { label: "Đã hoàn thành", cls: "badge-done" }
  };

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "html") node.innerHTML = v; // chỉ dùng với chuỗi do mình viết
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  function statusBadge(status) {
    const s = STATUS[status] || STATUS.coming;
    return el("span", { class: "badge " + s.cls }, s.label);
  }

  function findTopic(id) {
    return (window.GRAMMAR_TOPICS || []).find((t) => t.id === id) || null;
  }

  function canStart(topic) {
    return !!topic && topic.status === "open" && !!topic.dataFile;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src + (src.includes("?") ? "&" : "?") + "v=" + Date.now();
      s.onload = resolve;
      s.onerror = () => reject(new Error("Không tải được " + src));
      document.head.appendChild(s);
    });
  }

  let toastTimer;
  function toast(msg) {
    let t = document.querySelector(".toast");
    if (!t) { t = el("div", { class: "toast", role: "status", "aria-live": "polite" }); document.body.append(t); }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  function modal({ title, body, confirmText = "Đồng ý", cancelText = "Hủy" }) {
    return new Promise((resolve) => {
      const close = (val) => { backdrop.remove(); document.removeEventListener("keydown", onKey); resolve(val); };
      const onKey = (e) => { if (e.key === "Escape") close(false); };
      const okBtn = el("button", { class: "btn", onclick: () => close(true) }, confirmText);
      const backdrop = el("div", { class: "modal-backdrop", onclick: (e) => { if (e.target === backdrop) close(false); } },
        el("div", { class: "modal", role: "dialog", "aria-modal": "true" },
          el("h3", {}, title),
          body,
          el("div", { class: "btn-row", style: "justify-content:flex-end;margin-top:16px" },
            cancelText ? el("button", { class: "btn btn-ghost", onclick: () => close(false) }, cancelText) : null,
            okBtn
          )
        )
      );
      document.addEventListener("keydown", onKey);
      document.body.append(backdrop);
      okBtn.focus();
    });
  }

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function storageAvailable() {
    try { localStorage.setItem("__t", "1"); localStorage.removeItem("__t"); return true; }
    catch (e) { return false; }
  }

  window.App = Object.assign(window.App || {}, { el, statusBadge, findTopic, canStart, loadScript, toast, modal, uid, storageAvailable, STATUS });
})();
