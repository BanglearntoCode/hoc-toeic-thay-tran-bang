// Lớp gửi kết quả IELTS Listening lên Google Sheets – CHUẨN BỊ SẴN, MẶC ĐỊNH TẮT.
// Không dùng endpoint của khóa ngữ pháp, 12 thì hay TOEIC. Khi chưa bật: không tạo bất kỳ request nào.
import { LISTENING_CONFIG as CFG } from './config.js';

const ENDPOINT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

export function syncEnabled(cfg = CFG.SYNC) {
  return cfg.ENABLED === true && ENDPOINT_RE.test(cfg.ENDPOINT || '');
}

/** Payload dự kiến cho Apps Script (không chứa đáp án của học sinh ngoài số câu sai/bỏ trống). */
export function buildPayload(attempt, learner) {
  return {
    studentName: (learner && !learner.guest && learner.name) || '',
    studentClass: (learner && !learner.guest && learner.classCode) || '',
    course: 'IELTS',
    skill: 'Listening',
    section: attempt.section,
    book: attempt.book,
    test: attempt.test,
    testId: attempt.testId,
    submittedAt: attempt.submittedAt,
    correctCount: attempt.correctCount,
    maxScore: attempt.maxScore,
    percentage: attempt.percentage,
    wrongQuestions: (attempt.wrongQuestions || []).slice(),
    unansweredQuestions: (attempt.unansweredQuestions || []).slice(),
    durationSeconds: attempt.durationSeconds,
  };
}

/**
 * Gửi kết quả. Trả về { sent:false, reason:'disabled' } khi chưa bật (mặc định).
 * opts.config / opts.fetchImpl dùng cho kiểm thử (mock), không cần khi chạy thật.
 */
export async function submitIeltsListeningResult(payload, opts = {}) {
  const cfg = opts.config || CFG.SYNC;
  if (!syncEnabled(cfg)) return { sent: false, reason: 'disabled' };
  if (!payload || payload.correctCount == null) return { sent: false, reason: 'not_scored' };
  const f = opts.fetchImpl || fetch;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => ctrl.abort(), cfg.TIMEOUT_MS || 20000) : 0;
  try {
    const res = await f(cfg.ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // tránh preflight CORS của Apps Script
      body: JSON.stringify({ action: 'submit_ielts_listening', payload }),
      signal: ctrl ? ctrl.signal : undefined,
    });
    if (!res.ok) return { sent: false, reason: 'http_' + res.status };
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: 'network' };
  } finally { if (t) clearTimeout(t); }
}
