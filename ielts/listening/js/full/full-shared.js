// Dùng chung giữa các trang Listening Full Test: kho lượt làm, hàng đợi gửi kết quả, đường dẫn.
import { createAttemptStore } from '../../../js/full-test/attempt-store.mjs';
import { createFullTestSync } from '../../../js/full-test/full-sync.mjs';
import { FULL_CONFIG as CFG } from './full-config.js';

export const store = createAttemptStore({ prefix: CFG.STORAGE_PREFIX, historyMax: 150 });
export const sync = createFullTestSync({
  prefix: CFG.STORAGE_PREFIX + 'syncq:', kind: CFG.KIND, flagOn: () => CFG.SYNC.ENABLED === true,
  timeoutMs: CFG.SYNC.TIMEOUT_MS, maxTries: CFG.SYNC.MAX_TRIES, backoffMs: CFG.SYNC.BACKOFF_MS,
});

export const listHref = () => 'full-test.html';
export const examHref = (id, mode) => `full-test-exam.html?id=${encodeURIComponent(id)}${mode ? '&mode=' + encodeURIComponent(mode) : ''}`;
export const resultHref = (id, aid, session = false) => `full-test-result.html?id=${encodeURIComponent(id)}${aid ? '&a=' + encodeURIComponent(aid) : ''}${session ? '&tmp=1' : ''}`;
export const modeLabel = (m) => (m === 'mock' ? 'Mock Test' : m === 'retry' ? 'Luyện lại câu sai' : 'Practice');
export const pad2 = (n) => String(n).padStart(2, '0');
