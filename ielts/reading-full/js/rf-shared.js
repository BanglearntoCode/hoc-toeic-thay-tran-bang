// Dùng chung giữa các trang Reading Full Test: kho lượt làm, hàng đợi gửi kết quả, hồ sơ học sinh, đường dẫn, tùy chọn.
import { createAttemptStore } from '../../js/full-test/attempt-store.mjs';
import { createFullTestSync } from '../../js/full-test/full-sync.mjs';
import * as S from '../../js/store.js';
import { RF_CONFIG as CFG } from './rf-config.js';

export const store = createAttemptStore({ prefix: CFG.STORAGE_PREFIX, historyMax: 150 });

/** Trường bổ sung riêng của Reading (tổng câu từng Passage, thống kê dạng câu) – Listening không dùng. */
export function readingExtras(attempt) {
  return {
    // Tên đề trên Google Sheets theo quy ước của giáo viên: "IELTS Reading Full Test · Cambridge 15 · Test 1"
    title: Number.isInteger(attempt.book) && Number.isInteger(attempt.test) ? `IELTS Reading Full Test · Cambridge ${attempt.book} · Test ${attempt.test}` : attempt.title,
    passageTotals: (attempt.parts || []).map((p) => ({ part: p.part, correct: p.correct, total: p.max, sourceId: p.sourceId || '' })),
    typeStats: (attempt.typeStats || []).map((t) => `${t.label || t.type}: ${t.correct}/${t.total}`).slice(0, 20),
  };
}
export const sync = createFullTestSync({
  prefix: CFG.STORAGE_PREFIX + 'syncq:', kind: CFG.KIND, flagOn: () => CFG.SYNC.ENABLED === true,
  timeoutMs: CFG.SYNC.TIMEOUT_MS, maxTries: CFG.SYNC.MAX_TRIES, backoffMs: CFG.SYNC.BACKOFF_MS,
  extend: readingExtras,
});

/** Hồ sơ học sinh IELTS dùng chung (ttb:ielts:v2:profiles). Không có hồ sơ → chế độ khách. */
export function currentLearner() {
  let p = null;
  try { p = S.activeProfile(); } catch (e) { p = null; }
  return p ? { key: p.id, name: p.name, classCode: p.classCode, guest: false } : { key: 'khach', name: '', classCode: '', guest: true };
}

// ---------- Tùy chọn giao diện (cỡ chữ, tỉ lệ hai cột) – lưu cục bộ trong namespace riêng ----------
const PREF_KEY = CFG.STORAGE_PREFIX + 'prefs';
export function prefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) { return {}; } }
export function setPref(k, v) { try { const p = prefs(); p[k] = v; localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) { /* bỏ qua */ } }

export const listHref = () => 'index.html';
export const examHref = (id, mode) => `exam.html?id=${encodeURIComponent(id)}${mode ? '&mode=' + encodeURIComponent(mode) : ''}`;
export const resultHref = (id, aid, extra = '') => `result.html?id=${encodeURIComponent(id)}${aid ? '&a=' + encodeURIComponent(aid) : ''}${extra}`;
export const modeLabel = (m) => (m === 'mock' ? 'Mock Test' : m === 'retry' ? 'Luyện lại câu sai' : 'Practice');
export const pad2 = (n) => String(n).padStart(2, '0');
