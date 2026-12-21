// Quản lý LƯỢT LÀM Full Test trên thiết bị (localStorage) – dùng chung cho Listening Full Test và Reading Full Test sau này.
// Mỗi kỹ năng tạo một store với TIỀN TỐ RIÊNG; không đọc/ghi khóa của module khác, không bao giờ gọi localStorage.clear().
//
//  <prefix><học sinh>:<testId>:draft   bản nháp đang làm của MỘT đề (mỗi lượt có attemptId riêng)
//  <prefix><học sinh>:history          các lượt đã nộp của học sinh (mọi đề, cũ trước), tối đa historyMax
//  <prefix><học sinh>:retries          các lượt luyện lại câu sai (tách khỏi lịch sử Full Test)
//
// <học sinh> = id hồ sơ học sinh (hoặc "khach"): bản nháp / lịch sử của học sinh này không lẫn sang học sinh khác.

const enc = (s) => encodeURIComponent(String(s ?? '')).replace(/:/g, '%3A');

function ls() { try { return globalThis.localStorage || null; } catch (e) { return null; } }

export function createAttemptStore({ prefix, historyMax = 150, retryMax = 100 }) {
  if (!prefix || !/:$/.test(prefix)) throw new Error('prefix phải kết thúc bằng dấu hai chấm');
  const read = (k) => { const s = ls(); if (!s) return null; try { const v = s.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
  const write = (k, v) => {
    const s = ls(); if (!s) return { ok: false, reason: 'denied' };
    try { s.setItem(k, JSON.stringify(v)); return { ok: true }; }
    catch (e) { return { ok: false, reason: e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014) ? 'quota' : 'denied' }; }
  };
  const del = (k) => { const s = ls(); try { s && s.removeItem(k); } catch (e) { /* bỏ qua */ } };
  const who = (learner) => enc(learner && learner.key ? learner.key : 'khach');
  const draftKey = (learner, testId) => `${prefix}${who(learner)}:${enc(testId)}:draft`;
  const historyKey = (learner) => `${prefix}${who(learner)}:history`;
  const retryKey = (learner) => `${prefix}${who(learner)}:retries`;

  /** Ghi danh sách; hết dung lượng thì bỏ bớt mục cũ nhất (không bao giờ bỏ mục vừa thêm). */
  function writeList(k, list) {
    let r = write(k, list);
    while (!r.ok && r.reason === 'quota' && list.length > 1) { list = list.slice(1); r = write(k, list); }
    return r;
  }

  const api = {
    prefix,
    available() {
      const s = ls(); if (!s) return false;
      try { const k = prefix + '__probe'; s.setItem(k, '1'); s.removeItem(k); return true; } catch (e) { return false; }
    },

    // ---------- Bản nháp ----------
    getDraft(learner, testId) {
      const d = read(draftKey(learner, testId));
      return d && d.fullTestId === testId && d.submissionStatus === 'in_progress' && typeof d.attemptId === 'string' ? d : null;
    },
    saveDraft(learner, draft) {
      return write(draftKey(learner, draft.fullTestId), { ...draft, updatedAt: new Date().toISOString() });
    },
    clearDraft(learner, testId) { del(draftKey(learner, testId)); },

    // ---------- Lịch sử lượt đã nộp ----------
    history(learner) {
      const h = read(historyKey(learner));
      return Array.isArray(h) ? h.filter((a) => a && typeof a.attemptId === 'string' && typeof a.fullTestId === 'string') : [];
    },
    attemptsFor(learner, testId) { return api.history(learner).filter((a) => a.fullTestId === testId); },
    findAttempt(learner, attemptId) { return api.history(learner).find((a) => a.attemptId === attemptId) || null; },
    /** Thêm một lượt đã nộp. Cùng attemptId → không thêm lần hai (chống nộp trùng), trả { ok:true, duplicate:true }. */
    addAttempt(learner, attempt) {
      const list = api.history(learner);
      if (list.some((a) => a.attemptId === attempt.attemptId)) return { ok: true, duplicate: true };
      return writeList(historyKey(learner), list.concat(attempt).slice(-historyMax));
    },

    // ---------- Luyện lại câu sai (không tính vào thành tích Full Test) ----------
    retries(learner) {
      const h = read(retryKey(learner));
      return Array.isArray(h) ? h.filter((a) => a && typeof a.retryId === 'string') : [];
    },
    addRetry(learner, r) {
      const list = api.retries(learner);
      if (list.some((x) => x.retryId === r.retryId)) return { ok: true, duplicate: true };
      return writeList(retryKey(learner), list.concat(r).slice(-retryMax));
    },
  };
  return api;
}

/** Mã lượt làm: chữ cái + thời gian + ngẫu nhiên (8–64 ký tự [A-Za-z0-9_-], khớp kiểm tra của Apps Script). */
export function newAttemptId(tag = 'F') {
  const a = new Uint8Array(8);
  try { globalThis.crypto.getRandomValues(a); } catch (e) { a.forEach((_, i) => { a[i] = Math.floor(Math.random() * 256); }); }
  return tag + Date.now().toString(36) + [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
