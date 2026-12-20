// Hàng đợi gửi kết quả luyện tập lên Apps Script, dùng chung cho IELTS Reading, IELTS Listening và Luyện nghe A1–B2.
// Mỗi module tạo MỘT hàng đợi riêng (tiền tố localStorage riêng, cờ bật/tắt riêng); không module nào đọc hàng đợi của module khác.
//
// Quy tắc:
//  - Chỉ coi là "đã gửi" khi đọc được JSON {ok:true, <idField>: <đúng id>} (không no-cors, không tin HTTP 200 trống/HTML).
//  - Lỗi tạm thời (mạng, hết giờ, HTML, sai id, {retry:true}) → tự thử lại có giới hạn, khoảng nghỉ tăng dần, GIỮ NGUYÊN id.
//  - Máy chủ từ chối dữ liệu ({ok:false, retry:false}) → dừng ("failed"), học sinh có thể bấm Gửi lại.
//  - Payload được chụp lúc nộp (họ tên + lớp tại thời điểm đó); gửi lại không lấy hồ sơ đang đăng nhập trên máy.
//  - Không tự gửi bù lịch sử cũ: chỉ mục được enqueue (lần nộp mới) mới có trong hàng đợi. Không xóa lịch sử.
//  - Nhiều tab: navigator.locks (nếu có) để hai tab không cùng gửi một mục.
import { loadSharedEndpoint } from './shared-endpoint.mjs';

function ls() { try { return globalThis.localStorage || null; } catch (e) { return null; } }
function readJSON(k) { const s = ls(); if (!s) return null; try { const v = s.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } }
function writeJSON(k, v) { const s = ls(); if (!s) return false; try { s.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function keysOf(prefix) {
  const s = ls(); if (!s) return [];
  const out = [];
  try { for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(prefix)) out.push(k); } } catch (e) { /* bỏ qua */ }
  return out;
}

/**
 * opts: {
 *   prefix      tiền tố khóa localStorage của hàng đợi (vd 'ttb:ielts:v2:syncq:')
 *   idField     'attemptId' | 'submissionId' – trường id trong payload và trong phản hồi ACK
 *   flagOn      () => boolean  – cờ bật/tắt riêng của module
 *   endpoint    () => Promise<string> – mặc định: URL /exec dùng chung (assets/js/config.js)
 *   timeoutMs, maxTries, backoffMs
 *   fetchImpl   (kiểm thử) – mặc định fetch toàn cục
 * }
 */
export function createResultQueue(opts) {
  const { prefix, idField } = opts;
  const flagOn = opts.flagOn;
  const getEndpoint = opts.endpoint || loadSharedEndpoint;
  const timeoutMs = opts.timeoutMs || 20000, maxTries = opts.maxTries || 5, backoffMs = opts.backoffMs || 15000;
  const key = (id) => prefix + id;
  const memory = new Map();           // mục không ghi được vào localStorage (bị chặn/đầy): vẫn gửi trong phiên này
  const listeners = new Set();
  const emit = (id, st) => listeners.forEach((fn) => { try { fn(id, st); } catch (e) { /* bỏ qua */ } });
  const read = (k) => (memory.has(k) ? memory.get(k) : readJSON(k));
  const save = (k, item) => { if (memory.has(k) || !writeJSON(k, item)) { memory.set(k, item); return false; } return true; };
  // Trang đang được rời đi (chuyển sang trang kết quả, đóng tab…): request đang bay sẽ bị trình duyệt hủy.
  // Lỗi do hủy KHÔNG phải lỗi mạng thật → không tính lượt, không đặt khoảng nghỉ; trang sau gửi lại ngay.
  let leaving = false;
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', () => { leaving = true; });
    window.addEventListener('pageshow', () => { leaving = false; });
  }

  /** true khi cờ bật VÀ có URL /exec dùng chung hợp lệ. */
  async function active() {
    if (!flagOn()) return false;
    return !!(await getEndpoint());
  }

  /** Trạng thái của một lần nộp: {state:'none'} nếu không có trong hàng đợi. */
  function state(id) { return read(key(id)) || { state: 'none' }; }

  /**
   * Đưa MỘT lần nộp mới vào hàng đợi rồi gửi ngay (không chặn giao diện).
   * Phải `await` trước khi chuyển trang: mục được ghi vào localStorage trước khi hàm trả về.
   * Trả về {state:'off'} khi cờ tắt hoặc URL dùng chung trống.
   * send:false – chỉ ghi hàng đợi, KHÔNG gửi ngay (dùng khi sắp chuyển trang: trang sau gọi start() để gửi,
   * tránh request bị hủy giữa chừng rồi hiện "Chưa gửi được").
   */
  async function enqueue(payload, { send = true } = {}) {
    const id = payload && payload[idField];
    if (!id || !(await active())) return { state: 'off' };
    const k = key(id);
    const existing = read(k);
    if (existing) return existing;    // double click / gọi lại: không thêm lần nữa
    const item = { state: 'pending', tries: 0, nextAt: 0, createdAt: new Date().toISOString(), payload };
    item.savedLocal = save(k, item);
    emit(id, item);
    if (send) setTimeout(() => { flush(); }, 0);
    return item;
  }

  let flushing = false, again = false, timer = 0;
  /** Gửi các mục đến hạn. Gọi khi tải trang, khi có mạng trở lại, sau mỗi lần nộp. */
  async function flush() {
    if (!flagOn()) return;
    if (flushing) { again = true; return; }   // đang gửi: chạy thêm một vòng ngay sau vòng hiện tại
    flushing = true; again = false;
    try {
      const endpoint = await getEndpoint();
      if (!endpoint) return;
      const run = async () => {
        const ks = new Set([...keysOf(prefix), ...memory.keys()]);
        for (const k of ks) {
          const item = read(k);
          if (!item || !item.payload || item.state === 'confirmed' || item.state === 'failed') continue;
          if (item.nextAt && Date.now() < item.nextAt) continue;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            item.state = 'error'; item.lastError = 'Đang ngoại tuyến'; item.nextAt = 0; save(k, item); emit(item.payload[idField], item); continue;
          }
          await sendOne(endpoint, k, item);
        }
      };
      const locks = typeof navigator !== 'undefined' && navigator.locks;
      if (locks && locks.request) await locks.request(prefix + 'lock', { mode: 'exclusive' }, run);
      else await run();
    } finally {
      flushing = false;
      if (again) { again = false; setTimeout(() => { flush(); }, 0); } else schedule();
    }
  }

  async function sendOne(endpoint, k, item) {
    const id = item.payload[idField];
    // Tab khác có thể vừa xác nhận mục này
    const fresh = read(k);
    if (fresh && fresh.state === 'confirmed') { emit(id, fresh); return; }
    item.state = 'sending'; item.tries = (item.tries || 0) + 1; save(k, item); emit(id, item);
    const f = opts.fetchImpl || globalThis.fetch;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = setTimeout(() => ctrl && ctrl.abort(), timeoutMs);
    let data = null, err = '';
    try {
      const res = await f(endpoint, {
        method: 'POST', mode: 'cors', credentials: 'omit', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, // yêu cầu "simple", tránh preflight với Apps Script
        body: JSON.stringify(item.payload), signal: ctrl ? ctrl.signal : undefined,
      });
      if (res.type === 'opaque' || res.type === 'opaqueredirect') err = 'Phản hồi không đọc được';
      else if (!res.ok) err = 'Máy chủ trả về lỗi ' + res.status;
      else {
        const text = await res.text();
        try { data = JSON.parse(text); } catch (e) { err = 'Phản hồi không phải JSON'; }
        if (!err && (!data || typeof data !== 'object')) err = 'Phản hồi không hợp lệ';
      }
    } catch (e) { err = e && e.name === 'AbortError' ? 'Hết thời gian chờ' : 'Không kết nối được máy chủ'; }
    finally { clearTimeout(t); }

    if (err && leaving) {
      // Request bị hủy vì trang đang chuyển: trả mục về "chờ gửi", hoàn lượt, gửi lại ngay ở trang sau.
      Object.assign(item, { state: 'pending', tries: Math.max(0, item.tries - 1), nextAt: 0 });
      save(k, item); return;
    }
    if (!err && data.ok === true && data[idField] === id) {
      Object.assign(item, { state: 'confirmed', confirmedAt: new Date().toISOString(), duplicate: !!data.duplicate, lastError: '', nextAt: 0 });
    } else {
      if (!err) {
        if (data.ok === true) err = 'Máy chủ xác nhận sai mã lần nộp';
        else err = (data.message || data.code || data.error) ? String(data.message || data.code || data.error).slice(0, 120) : 'Máy chủ chưa xác nhận';
      }
      const permanent = !!data && data.ok === false && data.retry === false; // máy chủ từ chối dữ liệu (lớp không hợp lệ…)
      item.lastError = err;
      item.code = data && data.code ? String(data.code).slice(0, 40) : '';
      if (permanent || item.tries >= maxTries) { item.state = 'failed'; item.nextAt = 0; }
      else { item.state = 'error'; item.nextAt = Date.now() + backoffMs * 2 ** (item.tries - 1); }
    }
    save(k, item); emit(id, item);
  }

  function schedule() {
    clearTimeout(timer);
    const ks = new Set([...keysOf(prefix), ...memory.keys()]);
    const due = [...ks].map(read).filter((x) => x && x.state === 'error').map((x) => x.nextAt || 0);
    if (!due.length) return;
    timer = setTimeout(() => { flush(); }, Math.max(1000, Math.min(...due) - Date.now()));
  }

  /** Bấm "Gửi lại": cấp thêm một lượt thử với CÙNG id (không tạo lần nộp mới). */
  function retryNow(id) {
    const k = key(id), item = read(k);
    if (!item || item.state === 'confirmed') return;
    Object.assign(item, { state: 'error', tries: Math.min(item.tries || 0, maxTries - 1), nextAt: 0 });
    save(k, item); emit(id, item);
    flush();
  }

  let started = false;
  /** Gắn listener 'online' MỘT lần và gửi các mục còn chờ của chính module này. */
  function start() {
    if (started || !flagOn()) return;
    started = true;
    if (typeof window !== 'undefined') window.addEventListener('online', () => { flush(); });
    flush();
  }

  return {
    active, state, enqueue, flush, retryNow, start,
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** Nhãn trạng thái chung (tiếng Việt). extra.off: câu khi không gửi. */
export function queueLabel(st, extra = {}) {
  switch (st && st.state) {
    case 'pending': case 'sending': return { cls: 'is-pending', text: 'Đã lưu trên thiết bị · Đang gửi cho giáo viên…' };
    case 'confirmed': return { cls: 'is-ok', text: 'Đã lưu trên thiết bị · Giáo viên đã nhận kết quả' + (st.duplicate ? ' (đã có từ trước)' : '') };
    case 'error': return { cls: 'is-warn', text: 'Đã lưu trên thiết bị · Chưa gửi được (' + (st.lastError || 'lỗi') + '), sẽ tự thử lại' };
    case 'failed': return { cls: 'is-error', text: 'Đã lưu trên thiết bị · Gửi kết quả thất bại (' + (st.lastError || 'lỗi') + ')' };
    default: return { cls: 'is-local', text: extra.off || 'Đã lưu trên thiết bị (chỉ lưu tại máy này)' };
  }
}
