// Gửi MỘT bản kết quả tổng hợp cho mỗi lượt Full Test lên Google Sheets (dùng chung Listening / Reading Full Test).
// - Action riêng "ielts_full_test_submit" (Apps Script: apps-script/IeltsFullTest.gs). KHÔNG gửi thành 4 lượt Section.
// - Dùng hàng đợi chung assets/js/result-queue.mjs: chỉ coi là đã gửi khi đọc được {ok:true, attemptId:<đúng id>};
//   lỗi tạm thời → tự thử lại có giới hạn, GIỮ NGUYÊN attemptId để máy chủ chống ghi trùng.
// - URL /exec đọc từ assets/js/config.js (không có URL riêng). Cờ bật/tắt riêng của từng kỹ năng.
// - Chế độ khách, lượt chưa chấm, lượt luyện lại câu sai → không gửi.
import { createResultQueue, queueLabel } from '../../../assets/js/result-queue.mjs';

export const FULL_TEST_ACTION = 'ielts_full_test_submit';
const ANSWER_MAX = 80;

/**
 * Payload gọn (không gửi đề, transcript, audio). attempt: bản ghi lượt đã chấm của Full Test.
 * learner: hồ sơ TẠI THỜI ĐIỂM NỘP ({ name, classCode }).
 */
export function buildFullTestPayload(attempt, learner, { kind }) {
  const ans = Array.isArray(attempt.answerList) ? attempt.answerList.map((x) => String(x ?? '').slice(0, ANSWER_MAX)) : [];
  return {
    action: FULL_TEST_ACTION, v: 1, kind,
    attemptId: attempt.attemptId, submittedAt: attempt.submittedAt, startedAt: attempt.startedAt || null,
    name: learner.name, classCode: learner.classCode,
    skill: attempt.skill, testId: attempt.fullTestId, title: attempt.title || '', book: attempt.book, test: attempt.test,
    mode: attempt.mode, attemptNo: attempt.attemptNo || null,
    durationSec: Math.max(0, Math.round(attempt.durationSeconds || 0)),
    parts: (attempt.parts || []).map((p) => ({ part: p.part, correct: p.correct, total: p.max })),
    correct: attempt.rawScore, total: attempt.maxScore,
    band: attempt.bandScore, bandLabel: attempt.bandLabel,
    accuracy: Math.round((1000 * attempt.rawScore) / attempt.maxScore) / 10,
    wrongNumbers: (attempt.wrongNumbers || []).slice(), blankNumbers: (attempt.blankNumbers || []).slice(),
    multiResults: (attempt.multiResults || []).map((m) => `${m.from}–${m.to}: ${m.correct}/${m.max}`),
    answers: ans,
  };
}

/**
 * opts: { prefix (khóa localStorage riêng của hàng đợi), flagOn(), kind ('IELTS_LISTENING_FULL_TEST'…),
 *         timeoutMs, maxTries, backoffMs, endpoint?, fetchImpl?, extend?(attempt) → trường bổ sung }
 */
export function createFullTestSync(opts) {
  const queue = createResultQueue({
    prefix: opts.prefix, idField: 'attemptId', flagOn: opts.flagOn,
    timeoutMs: opts.timeoutMs, maxTries: opts.maxTries, backoffMs: opts.backoffMs,
    ...(opts.endpoint ? { endpoint: opts.endpoint } : {}), ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
  });
  return {
    flagOn: opts.flagOn,
    active: () => queue.active(),
    start: () => queue.start(),
    flush: () => queue.flush(),
    retryNow: (id) => queue.retryNow(id),
    onChange: (fn) => queue.onChange(fn),
    /** Đưa lượt vừa chấm vào hàng đợi. PHẢI await trước khi chuyển trang. */
    async enqueue(attempt, learner, { send = false } = {}) {
      if (!attempt || attempt.status !== 'scored' || !Number.isInteger(attempt.rawScore)) return { state: 'not_scored' };
      if (!learner || learner.guest || !learner.name || !learner.classCode) return { state: 'guest' };
      if (!opts.flagOn()) return { state: 'off' };
      // opts.extend(attempt): trường bổ sung riêng của từng kỹ năng (Reading: tổng câu từng Passage, thống kê dạng câu).
      // Listening không truyền extend → payload giữ nguyên như trước.
      const extra = typeof opts.extend === 'function' ? opts.extend(attempt) : null;
      try { return await queue.enqueue({ ...buildFullTestPayload(attempt, learner, { kind: opts.kind }), ...(extra || {}) }, { send }); }
      catch (e) { return { state: 'off' }; }
    },
    state(attemptId, learner) {
      const st = queue.state(attemptId);
      if (st.state !== 'none') return st;
      if (learner && learner.guest) return { state: 'guest' };
      return { state: opts.flagOn() ? 'local' : 'off' };
    },
    label(st) {
      if (st.state === 'guest') return { cls: 'is-local', text: 'Chế độ khách: kết quả chỉ lưu trên máy này, không gửi cho giáo viên.' };
      return queueLabel(st, { off: 'Đã lưu trên thiết bị này (chưa bật gửi kết quả Full Test lên Google Sheets).' });
    },
  };
}
