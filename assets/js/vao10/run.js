// Màn hình làm bài: đồng hồ theo giờ máy chủ, lưu từng thay đổi lên Supabase, giữ tạm trên máy khi mất mạng, nộp đúng một lần.
import { LMS, h, btn, clock, typeName } from "./kit.js?v=20261225a";
import { paper } from "./paper.js?v=20261225a";
let current = null;
/** Rời màn hình làm bài: gửi nốt phần chưa lưu, dừng đồng hồ. */
export function leave() { if (current) { current.stop(); current = null; } }

/**
 * d: đề từ hp10_start, hp10_practice hoặc hp10_resume. done(mã kết quả), back().
 * trial (Làm thử của giáo viên): { keep(), submit(answers) }. Bài chỉ giữ trong thẻ này, không gọi hàm lưu hay nộp của học sinh.
 */
export function runner(d, { done, back, trial }) {
  leave();
  const KEY = "hp10:pending:" + d.id, exam = d.kind === "exam", given = exam || !!d.task, skew = Date.parse(d.now) - Date.now(), end = d.deadline ? Date.parse(d.deadline) : null, left = () => (end - skew - Date.now()) / 1000;
  let dirty = {}, uiDirty = false, sending = null, timer = null, wait = 0, over = false, stopped = false, warned = false, finishing = false;
  if (!trial) try { const p = JSON.parse(localStorage.getItem(KEY)); if (p) { dirty = p.answers || {}; if (p.ui) { d.ui = p.ui; uiDirty = true; } Object.entries(dirty).forEach(([k, v]) => { if (v) d.answers[k] = v; else delete d.answers[k]; }); } } catch (e) { /* trình duyệt chặn lưu: chỉ mất phần dự phòng */ }
  const keep = () => { if (trial) return trial.keep(); try { if (Object.keys(dirty).length || uiDirty) localStorage.setItem(KEY, JSON.stringify({ answers: dirty, ui: uiDirty ? d.ui : null })); else localStorage.removeItem(KEY); } catch (e) { /* bỏ qua */ } };
  const time = h("strong", { class: "v-clock", role: "timer", "aria-label": "Thời gian còn lại" }), saved = h("span", { class: "v-saved", role: "status" }, trial ? "Làm thử, không ghi điểm" : "Đã lưu"), warn = h("p", { class: "alert alert-warn", role: "alert", hidden: true });
  const say = (t) => { warn.textContent = t; warn.hidden = !t; }, status = (t, bad) => { saved.textContent = t; saved.classList.toggle("is-bad", !!bad); };
  const changed = () => { uiDirty = true; later(1200); };
  const sheet = paper(d, { choose: (id, k) => { d.answers[id] = k; dirty[id] = k; count(); later(600); }, changed, locked: () => over });
  const send = btn(given ? "Nộp bài" : "Chấm bài", () => ask(), "v-send"), left_ = h("span", { class: "v-left" });
  const count = () => { left_.textContent = `${d.total - sheet.blank()}/${d.total} câu`; };
  const node = h("div", { class: "v-run" }, h("div", { class: "v-top" }, h("div", { class: "v-top-in" }, btn("Thoát", out, "btn-ghost v-out"), h("h1", {}, given ? d.label : typeName(d.type) + (d.lot ? ", lượt " + d.lot : d.filter === "wrong" ? ", câu sai" : ", câu chưa làm")), saved, left_, exam ? time : null, send)), h("div", { class: "v-wrap" }, warn, sheet.node));
  count();

  function later(ms) { keep(); if (trial) return; if (stopped || finishing) return; status("Đang lưu…"); clearTimeout(timer); timer = setTimeout(push, ms); }
  function push() { if (!sending) sending = save().finally(() => { sending = null; }); return sending; }
  async function save() {
    clearTimeout(timer); if (trial || stopped || finishing || (!Object.keys(dirty).length && !uiDirty)) return;
    const a = dirty, u = uiDirty; dirty = {}; uiDirty = false;
    try {
      const r = await LMS.rpc("hp10_save", { p_id: d.id, p_answers: a, p_ui: u ? d.ui : null });
      if (r.done) return finish(r.expired ? "Bài đã được chốt khi hết giờ." : ""); wait = 0; keep(); say(""); if (Object.keys(dirty).length || uiDirty) timer = setTimeout(push, 400); else status("Đã lưu");
    } catch (e) {
      dirty = { ...a, ...dirty }; uiDirty = uiDirty || u; keep();
      if (!e.network) { status("Chưa lưu được", true); say(e.message); return; }
      wait = Math.min(30, wait ? wait * 2 : 3); status("Mất mạng, đang giữ trên máy", true); say("Đang mất kết nối. Câu trả lời được giữ trên máy này và tự gửi khi có mạng." + (exam ? " Đồng hồ vẫn chạy, câu gửi lên sau khi hết giờ không được tính." : "")); timer = setTimeout(push, wait * 1000);
    }
  }
  const finish = (msg) => { stop(true); if (!trial) try { localStorage.removeItem(KEY); } catch (e) { /* bỏ qua */ } done(d.id, msg); };
  async function submit(auto) {
    if (finishing || stopped) return; clearTimeout(timer); if (sending) await sending; if (stopped) return; finishing = true; send.disabled = true; status(auto ? "Hết giờ, đang chốt bài…" : "Đang nộp…");
    if (trial) try { await trial.submit(d.answers); return finish(auto ? "Hết giờ, bài làm thử đã được chấm." : ""); } catch (e) { finishing = false; send.disabled = false; status("Chưa chấm được", true); return say(e.message + " Bấm nút chấm để thử lại."); }
    try { const r = await LMS.rpc("hp10_submit", { p_id: d.id, p_answers: dirty, p_ui: uiDirty ? d.ui : null }); finish(r.expired ? "Bài được chốt lúc hết giờ. Điểm tính theo các câu đã lưu trước đó." : auto ? "Hết giờ, bài đã được nộp." : ""); } catch (e) {
      finishing = false; send.disabled = false; keep(); status("Chưa nộp được", true);
      if (e.network) { say(auto ? "Đã hết giờ nhưng đang mất kết nối. Hệ thống chốt theo các câu đã lưu. Trang tự thử lại, em cứ để mở." : "Chưa nộp được vì mất kết nối. Bài vẫn được giữ, em bấm nộp lại khi có mạng."); if (auto) timer = setTimeout(() => submit(true), 5000); } else say(e.message);
    }
  }
  function ask() {
    const b = sheet.blank(), m = sheet.flagged(), box = h("dialog", { class: "v-dialog", "aria-labelledby": "v-ask" }, h("h2", { id: "v-ask" }, trial ? "Chấm bài làm thử?" : exam ? "Nộp bài thi?" : given ? "Nộp bài cho thầy?" : "Chấm lượt luyện này?"),
      h("p", {}, b ? `${trial ? "Còn" : "Em còn"} ${b} câu bỏ trống.` : trial ? "Đã trả lời hết các câu." : "Em đã trả lời hết các câu.", m ? ` Có ${m} câu đang đánh dấu xem lại.` : "", trial ? " Kết quả không được lưu vào hệ thống." : given ? " Nộp rồi thì không sửa được nữa." : ""),
      h("div", { class: "btn-row" }, btn(given ? "Nộp bài" : "Chấm bài", () => { box.close(); submit(false); }), btn("Làm tiếp", () => box.close(), "btn-ghost")));
    box.addEventListener("close", () => box.remove()); document.body.append(box); box.showModal();
  }
  /** Lưu xong mới rời trang để danh sách hiện đúng số câu đã làm; mạng chậm thì chờ tối đa 2,5 giây (bản trên máy vẫn còn). */
  const bye = async () => { const all = async () => { await push(); if (!stopped && !wait && Object.keys(dirty).length) await push(); }; await Promise.race([all(), new Promise((ok) => setTimeout(ok, 2500))]); if (!stopped) back(); };
  function out() {
    if (trial) return back(); if (!exam) return bye(); const box = h("dialog", { class: "v-dialog", "aria-labelledby": "v-out" }, h("h2", { id: "v-out" }, "Tạm rời bài thi?"), h("p", {}, "Bài được lưu lại nhưng đồng hồ vẫn chạy. Em quay lại bằng nút Làm tiếp trước khi hết giờ nhé."), h("div", { class: "btn-row" }, btn("Ở lại làm bài", () => box.close()), btn("Rời trang", () => { box.close(); bye(); }, "btn-ghost")));
    box.addEventListener("close", () => box.remove()); document.body.append(box); box.showModal();
  }
  function tick() {
    if (!exam || stopped) return; const s = left(); time.textContent = clock(s); time.classList.toggle("is-low", s <= 300);
    if (s <= 300 && s > 0 && !warned) { warned = true; say("Còn dưới 5 phút. Em rà lại các câu bỏ trống nhé."); setTimeout(() => { if (/5 phút/.test(warn.textContent)) say(""); }, 8000); }
    if (s <= 0 && !over) { over = true; document.querySelectorAll("dialog[open]").forEach((x) => x.close()); sheet.refresh(); submit(true); }
  }
  /** Đóng thẻ hoặc chuyển trang: gửi nốt bằng keepalive. Bản trên máy vẫn còn, lần mở sau gửi lại nếu yêu cầu này lỡ. */
  function flush() {
    if (trial || stopped || finishing || (!Object.keys(dirty).length && !uiDirty)) return; const C = window.LMS_CONFIG; let t; try { t = JSON.parse(localStorage.getItem("lms-auth")).access_token; } catch (e) { return; }
    const post = (ui) => JSON.stringify({ p_id: d.id, p_answers: dirty, p_ui: ui }), full = post(uiDirty ? d.ui : null);
    fetch(C.SUPABASE_URL + "/rest/v1/rpc/hp10_save", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", apikey: C.SUPABASE_KEY, Authorization: "Bearer " + t }, body: full.length < 20000 ? full : post(null) }).catch(() => { /* còn bản trên máy */ });
  }
  const hidden = () => { if (document.visibilityState === "hidden") flush(); else tick(); }, online = () => { wait = 0; if (over) submit(true); else if (!trial) push(); };
  const beat = setInterval(tick, 500); addEventListener("pagehide", flush); addEventListener("online", online); document.addEventListener("visibilitychange", hidden); tick();
  function stop(quiet) { if (stopped) return; if (!quiet) flush(); stopped = true; clearInterval(beat); clearTimeout(timer); removeEventListener("pagehide", flush); removeEventListener("online", online); document.removeEventListener("visibilitychange", hidden); }
  current = { stop }; if (Object.keys(dirty).length || uiDirty) later(100); return node;
}
