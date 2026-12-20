/**
 * File: DataNormalizer.gs – chuyển một dòng của sheet nguồn thành bản ghi chuẩn (hàm thuần).
 *
 * Bản ghi chuẩn:
 *  { source_sheet, row_number, mapping_id, profile, submission_id, dedup_key, submitted_at (Date),
 *    student_name, normalized_name, class_label, course_id, course_name, skill, test_id, test_key, assignment_name,
 *    correct, total, pct, wrong[], blank[], attempt_no, mode, is_retry_mode, is_writing, graded, pending_count,
 *    essay, task_type, topic_id, topic, question_type, word_count, parent_submission_id, invalid_reason }
 *
 * Quy tắc: không quy đổi ô trống thành 0; không đoán tổng số câu; tổng = 0 → không chấm được.
 */

var SR_COURSES = {
  GRAMMAR_25: { name: 'Khóa 25 chuyên đề ngữ pháp', skill: 'Grammar' },
  TENSES_12: { name: 'Luyện 12 thì', skill: 'Grammar' },
  TOEIC_P1: { name: 'TOEIC Listening Part 1', skill: 'Listening' },
  TOEIC_P2: { name: 'TOEIC Listening Part 2', skill: 'Listening' },
  TOEIC_P3: { name: 'TOEIC Listening Part 3', skill: 'Listening' },
  TOEIC_P4: { name: 'TOEIC Listening Part 4', skill: 'Listening' },
  TOEIC_P5: { name: 'TOEIC Reading Part 5', skill: 'Reading' },
  TOEIC_P6: { name: 'TOEIC Reading Part 6', skill: 'Reading' },
  TOEIC_P7: { name: 'TOEIC Reading Part 7', skill: 'Reading' },
  IELTS_READING: { name: 'IELTS Reading', skill: 'Reading' },
  IELTS_LISTENING: { name: 'IELTS Listening', skill: 'Listening' },
  IELTS_WRITING_T1: { name: 'IELTS Writing Task 1', skill: 'Writing' },
  IELTS_WRITING_T2: { name: 'IELTS Writing Task 2', skill: 'Writing' },
  LISTENING_A1: { name: 'Listening A1', skill: 'Listening' },
  LISTENING_A2: { name: 'Listening A2', skill: 'Listening' },
  LISTENING_B1: { name: 'Listening B1', skill: 'Listening' },
  LISTENING_B2: { name: 'Listening B2', skill: 'Listening' }
};

var SR_SKILL_VI = { Grammar: 'Ngữ pháp', Listening: 'Nghe', Reading: 'Đọc', Writing: 'Viết', Other: 'Khác' };

/** Trường bắt buộc theo profile (để phát hiện sai cấu trúc cột). */
var SR_REQUIRED_FIELDS = {
  TONG_HOP: ['submitted_at', 'student_name', 'class', 'test_id', 'score_fraction'],
  TOEIC_CLASS: ['submitted_at', 'student_name', 'test_label', 'score_fraction'],
  IELTS_CLASS: ['submitted_at', 'student_name', 'skill', 'test_id', 'correct', 'total', 'submission_id'],
  LISTENING_A1B2: ['submitted_at', 'student_name', 'class', 'level', 'test_id', 'correct', 'total'],
  GENERIC: ['submitted_at', 'student_name']
};

/**
 * Chuẩn hóa một dòng. get(field) trả giá trị ô theo field_map (undefined nếu cột không có).
 * Trả về bản ghi (có thể có invalid_reason) hoặc null nếu dòng trống.
 */
function srNormalizeRecord_(profile, get, ctx, tz) {
  var name = srCleanText_(get('student_name'), 120);
  var rawTime = get('submitted_at');
  if (!name && (rawTime === '' || rawTime === undefined || rawTime === null)) return null; // dòng trống

  var rec = {
    source_sheet: ctx.sheetName, row_number: ctx.rowNumber, mapping_id: ctx.mappingId, profile: profile,
    submission_id: srCleanText_(get('submission_id'), 80), submitted_at: srParseDate_(rawTime, tz),
    student_name: name, normalized_name: srNormalizeName_(name),
    class_label: srCleanText_(get('class'), 60) || '',
    course_id: '', course_name: '', skill: 'Other', test_id: '', assignment_name: srCleanText_(get('assignment_name'), 200),
    correct: null, total: null, pct: null, wrong: [], blank: [], attempt_no: srParseCount_(get('attempt')),
    mode: srCleanText_(get('mode'), 60), is_retry_mode: false, is_writing: false, graded: false, pending_count: null,
    essay: null, task_type: '', topic_id: '', topic: '', question_type: '', word_count: null, parent_submission_id: '',
    invalid_reason: ''
  };
  if (!rec.student_name) rec.invalid_reason = 'MISSING_NAME';
  if (!rec.submitted_at) rec.invalid_reason = rec.invalid_reason || 'BAD_TIME';
  if (ctx.classFrom === 'SHEET_NAME' || (!rec.class_label && ctx.classFrom !== 'FIXED')) rec.class_label = rec.class_label || ctx.sheetName;

  if (profile === 'TONG_HOP') srNormTongHop_(rec, get);
  else if (profile === 'TOEIC_CLASS') srNormToeic_(rec, get);
  else if (profile === 'IELTS_CLASS') srNormIelts_(rec, get);
  else if (profile === 'LISTENING_A1B2') srNormListening_(rec, get);
  else srNormGeneric_(rec, get, ctx);

  rec.test_key = rec.course_id + '|' + rec.test_id;
  if (rec.graded) rec.pct = srPct_(rec.correct, rec.total);
  if (rec.graded && rec.pct === null) { rec.graded = false; rec.invalid_reason = rec.invalid_reason || 'BAD_SCORE'; }
  rec.dedup_key = rec.submission_id
    ? ctx.mappingId + '|' + rec.submission_id
    : [ctx.sheetName, rec.normalized_name, rec.submitted_at ? rec.submitted_at.getTime() : String(rawTime), rec.test_key, rec.correct, rec.total].join('|');
  return rec;
}

function srSetScore_(rec, correct, total) {
  if (correct === null || total === null) { rec.graded = false; return; }
  rec.correct = correct;
  rec.total = total;
  if (total === 0) { rec.graded = false; rec.invalid_reason = 'TOTAL_ZERO'; return; }
  if (correct > total) { rec.graded = false; rec.invalid_reason = 'CORRECT_GT_TOTAL'; return; }
  rec.graded = true;
}

function srNormTongHop_(rec, get) {
  var cid = String(get('course_id') || '').trim();
  rec.course_id = cid === 'KHOA_LUYEN_12_THI' ? 'TENSES_12' : 'GRAMMAR_25';
  rec.course_name = SR_COURSES[rec.course_id].name;
  rec.skill = 'Grammar';
  rec.test_id = srCleanText_(get('test_id'), 40);
  var f = srParseFraction_(get('score_fraction'));
  if (f) srSetScore_(rec, f.correct, f.total);
  rec.pending_count = srParseCount_(get('pending_count'));
  rec.wrong = srParseList_(get('wrong'));
  rec.attempt_code = srCleanText_(get('attempt_code'), 40);
}

function srNormToeic_(rec, get) {
  var label = String(get('test_label') || '');
  var m = /Part\s*(\d)\s*[-–]\s*Test\s*(\d{1,2})/i.exec(label);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 7) {
    rec.course_id = 'TOEIC_P' + m[1];
    rec.test_id = 'P' + m[1] + '-T' + srPad2_(Number(m[2]));
    rec.assignment_name = 'Part ' + m[1] + ' - Test ' + srPad2_(Number(m[2]));
  } else {
    rec.course_id = 'TOEIC_UNKNOWN';
    rec.test_id = srCleanText_(label, 40);
    rec.assignment_name = rec.test_id;
    rec.invalid_reason = rec.invalid_reason || 'BAD_TEST_LABEL';
  }
  rec.course_name = SR_COURSES[rec.course_id] ? SR_COURSES[rec.course_id].name : 'TOEIC';
  rec.skill = SR_COURSES[rec.course_id] ? SR_COURSES[rec.course_id].skill : 'Other';
  var f = srParseFraction_(get('score_fraction'));
  if (f) srSetScore_(rec, f.correct, f.total);
  rec.wrong = srParseList_(get('wrong'));
}

function srNormIelts_(rec, get) {
  var skill = String(get('skill') || '').trim().toLowerCase();
  rec.test_id = srCleanText_(get('test_id'), 60);
  if (skill === 'writing') {
    rec.is_writing = true;
    rec.skill = 'Writing';
    var task = String(get('task') || '').trim();
    rec.task_type = /1/.test(task) ? '1' : '2';
    rec.course_id = rec.task_type === '1' ? 'IELTS_WRITING_T1' : 'IELTS_WRITING_T2';
    rec.course_name = SR_COURSES[rec.course_id].name;
    rec.topic_id = rec.test_id;
    rec.topic = srCleanText_(get('topic'), 120);
    rec.question_type = srCleanText_(get('question_type'), 120);
    rec.word_count = srParseCount_(get('word_count'));
    var essay = get('essay');
    rec.essay = essay === undefined || essay === null ? '' : String(essay); // GIỮ NGUYÊN 100%, không trim
    rec.parent_submission_id = srCleanText_(get('parent_submission_id'), 80);
    return; // Writing không có điểm trắc nghiệm
  }
  rec.course_id = skill === 'listening' ? 'IELTS_LISTENING' : skill === 'reading' ? 'IELTS_READING' : 'IELTS_OTHER';
  rec.course_name = SR_COURSES[rec.course_id] ? SR_COURSES[rec.course_id].name : 'IELTS';
  rec.skill = SR_COURSES[rec.course_id] ? SR_COURSES[rec.course_id].skill : 'Other';
  rec.is_retry_mode = /lại câu sai|lai cau sai/i.test(rec.mode);
  srSetScore_(rec, srParseCount_(get('correct')), srParseCount_(get('total')));
  rec.wrong = srParseList_(get('wrong'));
  rec.blank = srParseList_(get('blank'));
}

function srNormListening_(rec, get) {
  var level = String(get('level') || '').trim().toUpperCase();
  rec.course_id = /^(A1|A2|B1|B2)$/.test(level) ? 'LISTENING_' + level : 'LISTENING_OTHER';
  rec.course_name = SR_COURSES[rec.course_id] ? SR_COURSES[rec.course_id].name : 'Listening';
  rec.skill = 'Listening';
  rec.test_id = srCleanText_(get('test_id'), 60);
  rec.is_retry_mode = /câu sai|cau sai/i.test(rec.mode);
  srSetScore_(rec, srParseCount_(get('correct')), srParseCount_(get('total')));
  rec.wrong = srParseList_(get('wrong'));
  rec.blank = srParseList_(get('blank'));
}

/** Profile GENERIC cho khóa mới: field_map có thể khai báo hằng số _course_id, _course_name, _skill, _is_writing. */
function srNormGeneric_(rec, get, ctx) {
  var consts = ctx.constants || {};
  rec.course_id = String(consts._course_id || get('course_id') || 'CUSTOM').trim();
  rec.course_name = String(consts._course_name || get('course_name') || rec.course_id);
  rec.skill = String(consts._skill || get('skill') || 'Other');
  rec.test_id = srCleanText_(get('test_id'), 60);
  if (String(consts._is_writing || '').toUpperCase() === 'TRUE') {
    rec.is_writing = true;
    rec.skill = 'Writing';
    rec.task_type = /1/.test(String(get('task') || consts._task || '2')) ? '1' : '2';
    rec.topic_id = rec.test_id;
    rec.topic = srCleanText_(get('topic'), 120);
    rec.word_count = srParseCount_(get('word_count'));
    rec.essay = get('essay') === undefined ? '' : String(get('essay'));
    return;
  }
  var f = srParseFraction_(get('score_fraction'));
  if (f) srSetScore_(rec, f.correct, f.total);
  else srSetScore_(rec, srParseCount_(get('correct')), srParseCount_(get('total')));
  rec.wrong = srParseList_(get('wrong'));
  rec.blank = srParseList_(get('blank'));
}

/** Loại bản ghi trùng (hệ thống gửi lại cùng submission). Giữ bản xuất hiện đầu tiên. */
function srDedupe_(records) {
  var seen = {}, out = [], dup = 0;
  records.forEach(function (r) {
    if (seen[r.dedup_key]) { dup++; return; }
    seen[r.dedup_key] = true;
    out.push(r);
  });
  return { records: out, duplicates: dup };
}
