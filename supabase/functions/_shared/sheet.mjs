// Dựng lại ĐÚNG định dạng mà Apps Script hiện có đang nhận, từ kết quả do máy chủ chấm.
// Nhờ vậy các tab Google Sheets và trợ lý báo cáo cũ tiếp tục chạy mà không phải sửa Apps Script.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** b: dữ liệu svc_begin_submit; g: kết quả gradeExercise; req: yêu cầu của học sinh. Trả null nếu loại này không ghi Sheets. */
export function sheetPayload(b, g, req, now = new Date().toISOString()) {
  const ex = b.exercise, name = b.student.name, cls = b.class_name, id = req.client_id, dur = Math.max(0, Math.round(Number(req.duration) || 0)), docs = b.docs;
  if (!cls) return null;
  switch (ex.kind) {
    case 'toeic': {
      const m = /^P(\d)_T(\d+)$/.exec(ex.id);
      return { action: 'submit_toeic', courseId: 'KHOA_LUYEN_DE_TOEIC', submissionId: id, studentName: name, className: cls, part: +m[1], testNumber: +m[2], submittedAt: now, correctCount: g.correct, totalQuestions: g.total,
        wrongQuestions: [...g.wrong, ...g.blank].sort((x, y) => x - y) };   // quy ước cũ: bỏ trống tính là sai
    }
    case 'lesson':
      return uuid.test(id) ? { action: 'submit_lesson', submissionId: id, attemptCode: String(req.answers.attemptCode || ''), courseId: ex.module_id === 'grammar' ? 'KHOA_NGU_PHAP_25_BUOI' : 'KHOA_LUYEN_12_THI', lessonId: ex.id.split(':')[1], lessonTitle: ex.title,
        format: req.answers.format, student: { name, className: cls }, items: g.result.items.map((i) => ({ id: i.id, type: i.type, answer: i.answer })), flagged: [], startedAt: now, clientSubmittedAt: now } : null;
    case 'reading': {
      const l = docs.find((d) => d.role === 'reading').body;
      return { action: 'ielts_submit', v: 3, attemptId: id, submittedAt: now, name, classCode: cls, skill: 'reading', status: 'scored', passage: l.passageNumber || 1, lessonId: l.id, lessonTitle: l.title,
        ...(Number.isInteger(l.book) ? { book: l.book } : {}), ...(Number.isInteger(l.test) ? { test: l.test } : {}), mode: req.mode === 'mock' ? 'test' : 'practice', attemptNo: b.attempt_no, correct: g.correct, total: g.total, durationSec: dur, wrongNumbers: g.wrong, blankNumbers: g.blank };
    }
    case 'listening': {
      const q = docs.find((d) => d.role === 'questions').body;
      return { action: 'ielts_submit', v: 3, attemptId: id, submittedAt: now, name, classCode: cls, skill: 'listening', status: 'scored', mode: 'practice', attemptNo: b.attempt_no, testId: q.id, title: q.title, book: q.book, test: q.test, section: q.section,
        correct: g.correct, total: g.total, durationSec: dur, wrongNumbers: g.wrong.slice().sort((x, y) => x - y), blankNumbers: g.blank.slice().sort((x, y) => x - y) };
    }
    case 'reading_full': case 'listening_full': {
      const read = ex.kind === 'reading_full', m = /CAM(\d+)-T(\d+)/.exec(ex.id), parts = g.extra.parts;
      return { action: 'ielts_full_test_submit', v: 1, kind: read ? 'IELTS_READING_FULL_TEST' : 'IELTS_LISTENING_FULL_TEST', attemptId: id, submittedAt: now, startedAt: null, name, classCode: cls, skill: read ? 'reading' : 'listening', testId: m[0],
        title: read ? `IELTS Reading Full Test · Cambridge ${+m[1]} · Test ${+m[2]}` : ex.title, book: +m[1], test: +m[2], mode: req.mode === 'mock' ? 'mock' : 'practice', attemptNo: b.attempt_no, durationSec: dur,
        parts: parts.map((p) => ({ part: p.part, correct: p.correct, total: p.max })), correct: g.correct, total: g.total, band: g.band, bandLabel: g.extra.bandLabel, accuracy: Math.round((1000 * g.correct) / g.total) / 10, wrongNumbers: g.wrong, blankNumbers: g.blank,
        multiResults: g.extra.multi.map((x) => `${x.from}–${x.to}: ${x.correct}/${x.max}`), answers: g.extra.answerList.map((x) => String(x).slice(0, 200)),
        ...(read ? { passageTotals: parts.map((p) => ({ part: p.part, correct: p.correct, total: p.max, sourceId: p.sourceId || '' })), typeStats: g.extra.typeStats.map((t) => `${t.type}: ${t.correct}/${t.total}`).slice(0, 20) } : {}) };
    }
    case 'writing':
      return { action: 'ielts_writing_submit', v: 1, attemptId: id, parentAttemptId: null, studentId: b.student.code, name, classCode: cls, skill: 'Writing', task: g.writing.task, lessonId: ex.id, lessonTitle: g.extra.lesson.title, topic: g.extra.lesson.topic, questionType: g.extra.lesson.type,
        contentVersion: g.extra.contentVersion, attemptNo: b.attempt_no, essay: g.writing.essay, wordCount: g.writing.word_count, durationSec: dur, submittedAt: now, status: 'pending_review' };
    case 'nghe': {
      const l = docs.find((d) => d.role === 'nghe').body;
      return { action: 'listening_a1_b2_submit', v: 2, submissionId: id, submittedAt: now, name, classCode: cls, level: 'a1', unitId: l.id.slice(0, 6), unitNumber: +l.id.slice(4, 6), lessonId: l.id, lessonTitle: l.titleVi, version: l.version, mode: 'full', attempt: b.attempt_no,
        correct: g.correct, total: g.total, wrongLabels: g.wrong, blankLabels: g.blank, durationSec: dur, playCount: 0, mappingStatus: l.mappingStatus || '', officialScoring: l.officialScoring === true };
    }
    default: return null;
  }
}
/** Gửi một bản ghi. Chỉ coi là xong khi Apps Script xác nhận đúng mã. */
export async function sendToSheet(url, payload, fetchImpl = fetch) {
  const id = payload.submissionId || payload.attemptId;
  const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow', signal: AbortSignal.timeout(50000) });
  let j; try { j = JSON.parse(await res.text()); } catch { throw new Error('Apps Script trả về nội dung lạ (HTTP ' + res.status + ')'); }
  if (!(j && j.ok === true && (j.submissionId || j.attemptId) === id)) throw new Error(String((j && (j.message || j.code || j.error)) || 'Apps Script không xác nhận'));
}
