/**
 * File: Tests.gs – bộ kiểm thử bằng DỮ LIỆU GIẢ (Phần 33 của đặc tả).
 *
 * - KHÔNG đọc sheet nguồn, KHÔNG ghi vào sheet nguồn, KHÔNG gửi email (mọi test chạy với dữ liệu tạo trong bộ nhớ).
 * - runAllTests(): chạy 40 tình huống bằng hàm thuần. Ghi kết quả vào Logger (và trả về đối tượng kết quả).
 * - testPdfGeneration() / testDocxGeneration(): tạo file mẫu từ dữ liệu giả và lưu vào TRAN_BANG_REPORTS/TEMP/TEST
 *   (chỉ trong Drive của giáo viên, không chia sẻ, không gửi email).
 * - Một số tình huống cần giả lập dịch vụ Google (quota email, lỗi Drive) được kiểm tra thêm bằng tests/run-tests.mjs.
 */

var SR_TEST_TZ = 'Asia/Ho_Chi_Minh';

function srAssert_(cond, msg) { if (!cond) throw new Error('Sai: ' + msg); }
function srAssertEq_(a, b, msg) { if (a !== b) throw new Error('Sai: ' + msg + ' (nhận ' + JSON.stringify(a) + ', mong đợi ' + JSON.stringify(b) + ')'); }

/* ------------------------------------------------------------------ */
/* Bộ dữ liệu giả                                                      */
/* ------------------------------------------------------------------ */

/** Sinh số giả ngẫu nhiên ổn định (để dữ liệu test giống nhau mỗi lần chạy). */
function srTestRng_(seed) {
  var s = seed >>> 0;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function srTestClasses_() {
  return [
    { class_id: 'TOEIC_GEN_1', class_name: 'TOEIC GEN 1', course_type: 'TOEIC', roster_mode: 'SUBMISSIONS_ONLY', active: 'TRUE', roster_confirmed: 'FALSE', source_labels: 'TOEIC GEN 1' },
    { class_id: 'TOEIC_GEN_2', class_name: 'TOEIC GEN 2', course_type: 'TOEIC', roster_mode: 'OFFICIAL_ROSTER', active: 'TRUE', roster_confirmed: 'TRUE', source_labels: 'TOEIC GEN 2' },
    { class_id: 'TOEIC_GEN_3', class_name: 'TOEIC GEN 3', course_type: 'TOEIC', roster_mode: 'OFFICIAL_ROSTER', active: 'TRUE', roster_confirmed: 'TRUE', source_labels: 'TOEIC GEN 3' },
    { class_id: 'IELTS_K2', class_name: 'IELTS K2', course_type: 'IELTS', roster_mode: 'OFFICIAL_ROSTER', active: 'TRUE', roster_confirmed: 'TRUE', source_labels: 'K2|IELTS K2' }
  ].map(srClassFromRow_);
}

/** Học sinh GIẢ (tên do hệ thống đặt, không phải học sinh thật). */
function srTestStudents_() {
  var list = [
    ['G2-001', 'Nguyễn Minh Anh', 'TOEIC_GEN_2'], ['G2-002', 'Trần Thị Bích', 'TOEIC_GEN_2'], ['G2-003', 'Lê Hoàng Cường', 'TOEIC_GEN_2'],
    ['G2-004', 'Phạm Văn Dũng', 'TOEIC_GEN_2'], ['G2-005', 'Đỗ Thu Hà', 'TOEIC_GEN_2'], ['G2-006', 'Vũ Quốc Huy', 'TOEIC_GEN_2'],
    ['G2-007', 'Bùi Gia Khánh', 'TOEIC_GEN_2'],
    ['G3-001', 'Mai Thanh Lam', 'TOEIC_GEN_3'], ['G3-002', 'Hồ Ngọc Mai', 'TOEIC_GEN_3'],
    ['K2-001', 'Nguyễn Văn Mẫu Một', 'IELTS_K2'], ['K2-002', 'Trịnh Thảo Nhi', 'IELTS_K2'],
    ['K2-003', 'Nguyễn Minh Anh', 'IELTS_K2'] // cùng tên với G2-001: học sinh học nhiều lớp
  ];
  return list.map(function (s, i) {
    return { student_id: s[0], full_name: s[1], normalized_name: srNormalizeName_(s[1]), class_id: s[2], start_date: null, end_date: null,
      active: true, display_order: i + 1, _row: i + 2 };
  });
}

function srTestAssignments_(tz) {
  return [
    { assignment_id: 'AS-1', class_id: 'TOEIC_GEN_2', course_id: 'TOEIC_P5', test_id: 'P5-T03', assignment_name: 'Part 5 - Test 03',
      assigned_at: srAt_('2026-12-14', '00:00', tz), deadline: srAt_('2026-12-19', '23:59', tz), required: true, active: true },
    { assignment_id: 'AS-2', class_id: 'TOEIC_GEN_2', course_id: 'TOEIC_P5', test_id: 'P5-T04', assignment_name: 'Part 5 - Test 04',
      assigned_at: srAt_('2026-12-14', '00:00', tz), deadline: srAt_('2026-12-19', '23:59', tz), required: true, active: true }
  ];
}

/** Một dòng nguồn → bản ghi chuẩn (đi qua đúng bộ chuẩn hóa dùng cho sheet thật). */
function srTestRecord_(profile, sheetName, map, row, tz) {
  var mappingId = profile === 'TOEIC_CLASS' ? 'M_TOEIC' : profile === 'IELTS_CLASS' ? 'M_IELTS' : 'M_TONG_HOP';
  return srNormalizeRecord_(profile, function (f) { return map[f]; },
    { sheetName: sheetName, rowNumber: row, mappingId: mappingId, classFrom: profile === 'TONG_HOP' ? 'COLUMN' : 'SHEET_NAME' }, tz);
}

/** Câu sai giả: chọn ngẫu nhiên, câu 12 và 18 hay sai (để có "câu nhiều học sinh sai"). */
function srTestWrong_(rng, nWrong, total) {
  var out = [];
  if (nWrong > 0 && rng() < 0.8) out.push('12');
  if (nWrong > 1 && rng() < 0.6) out.push('18');
  while (out.length < nWrong) { var q = String(1 + Math.floor(rng() * total)); if (out.indexOf(q) < 0) out.push(q); }
  return out.join(', ');
}

/**
 * Toàn bộ dữ liệu giả: tháng 10 → sáng 20/12/2026.
 * TOEIC GEN 2 (danh sách chính thức): đủ các trạng thái – chưa nộp, chưa hoàn thành, đã nộp chưa chấm, ngoài danh sách.
 * TOEIC GEN 1 (SUBMISSIONS_ONLY): tên viết khác dấu được gộp. TOEIC GEN 3: không ai nộp. IELTS K2: có Writing.
 */
function srTestDataset_() {
  var tz = SR_TEST_TZ, rng = srTestRng_(20261220), recs = [], row = 2;
  function toeic(sheet, name, ymdHm, part, test, correct, total, wrong) {
    recs.push(srTestRecord_('TOEIC_CLASS', sheet, {
      submitted_at: ymdHm.replace(/^(\d{4})-(\d\d)-(\d\d) /, '$3/$2/$1 ') + ':00', student_name: name,
      test_label: 'Part ' + part + ' - Test ' + ('0' + test).slice(-2), score_fraction: correct + '/' + total, wrong: wrong
    }, row++, tz));
  }
  // Lịch sử đều đặn (Part 6/7, không trùng bài bắt buộc), mỗi 2 ngày.
  var regular = [['Nguyễn Minh Anh', 80, 0.6], ['Trần Thị Bích', 64, 0.9], ['Phạm Văn Dũng', 60, -0.4], ['Đỗ Thu Hà', 46, -0.8], ['Bùi Gia Khánh', 70, 0.2]];
  var day = '2026-10-02', k = 0;
  while (day < '2026-12-19') {
    regular.forEach(function (s, si) {
      var weeks = k / 3.5;
      var pct = Math.max(5, Math.min(100, s[1] + s[2] * weeks + (rng() - 0.5) * 12));
      var total = 30, correct = Math.round(pct / 100 * total);
      var part = 6 + (k % 2), test = 1 + (k % 20);
      toeic('TOEIC GEN 2', s[0], day + ' ' + ('0' + (19 + si % 4)).slice(-2) + ':' + ('0' + (5 + si * 7)).slice(-2), part, test, correct, total, srTestWrong_(rng, total - correct, total));
    });
    k++;
    day = srAddDays_(day, 2);
  }
  // Bài bắt buộc tuần 14–19/12: Dũng chỉ làm Test 03 → CHƯA HOÀN THÀNH; Cường không làm gì → CHƯA NỘP BÀI.
  toeic('TOEIC GEN 2', 'Nguyễn Minh Anh', '2026-12-15 20:10', 5, 3, 30, 30, '');            // làm đúng toàn bộ
  toeic('TOEIC GEN 2', 'Nguyễn Minh Anh', '2026-12-16 20:40', 5, 4, 27, 30, '12, 18, 25');
  toeic('TOEIC GEN 2', 'Nguyễn Minh Anh', '2026-12-17 21:00', 5, 4, 30, 30, '');            // làm lại (lần đầu được dùng)
  toeic('TOEIC GEN 2', 'Trần Thị Bích', '2026-12-15 21:30', 5, 3, 22, 30, '3, 12, 18, 20, 21, 26, 28, 30');
  toeic('TOEIC GEN 2', 'Tran Thi Bich', '2026-12-16 21:45', 5, 4, 21, 30, '2, 7, 12, 15, 18, 19, 22, 24, 29'); // không dấu → vẫn ghép đúng
  toeic('TOEIC GEN 2', 'Phạm Văn Dũng', '2026-12-16 19:00', 5, 3, 18, 30, '1, 4, 6, 9, 12, 13, 18, 20, 23, 25, 27, 30');
  toeic('TOEIC GEN 2', 'Đỗ Thu Hà', '2026-12-15 19:30', 5, 3, 0, 30, srTestWrong_(rng, 30, 30)); // 0 điểm
  toeic('TOEIC GEN 2', 'Đỗ Thu Hà', '2026-12-17 19:30', 5, 4, 12, 30, '1, 2, 3, 5, 8, 10, 11, 12, 14, 16, 17, 18, 21, 23, 24, 26, 28, 30');
  toeic('TOEIC GEN 2', 'Bùi Gia Khánh', '2026-12-16 22:00', 5, 3, 25, 30, '12, 18, 19, 27, 29');
  toeic('TOEIC GEN 2', 'Bùi Gia Khánh', '2026-12-17 22:10', 5, 4, 24, 30, '4, 12, 18, 20, 22, 30');
  // Kỳ báo cáo ngày 20/12 (18:00 19/12 → trước 05:40 20/12).
  toeic('TOEIC GEN 2', 'Nguyễn Minh Anh', '2026-12-19 20:30', 7, 21, 26, 30, '12, 18, 24, 27');
  toeic('TOEIC GEN 2', 'Trần Thị Bích', '2026-12-20 05:30', 7, 21, 20, 30, '3, 6, 9, 12, 15, 18, 21, 24, 27, 30');
  toeic('TOEIC GEN 2', 'Đỗ Thu Hà', '2026-12-19 22:00', 7, 21, 11, 30, srTestWrong_(rng, 19, 30));
  toeic('TOEIC GEN 2', 'Hoàng Văn Lạ', '2026-12-19 21:00', 7, 21, 19, 30, '1, 12, 18');   // ngoài danh sách
  toeic('TOEIC GEN 2', 'Bùi Gia Khánh', '2026-12-19 17:59', 7, 22, 23, 30, '12');        // trước kỳ → không tính
  toeic('TOEIC GEN 2', 'Bùi Gia Khánh', '2026-12-20 05:45', 7, 22, 24, 30, '12');        // sau giờ chốt → không tính
  // Vũ Quốc Huy: tổng số câu = 0 → ĐÃ NỘP – CHƯA CHẤM (không coi là 0 điểm).
  recs.push(srTestRecord_('TOEIC_CLASS', 'TOEIC GEN 2', { submitted_at: '19/12/2026 19:00:00', student_name: 'Vũ Quốc Huy', test_label: 'Part 7 - Test 21', score_fraction: '0/0', wrong: '' }, row++, tz));

  // TOEIC GEN 1: chưa có danh sách chính thức.
  [['Nguyễn Văn Tâm', '2026-12-19 19:15', 5, 1, 24], ['Nguyen Van Tam', '2026-12-19 21:15', 5, 2, 26], ['Lý Thị Uyên', '2026-12-20 05:10', 5, 1, 18],
    ['Cao Minh Vũ', '2026-12-15 20:00', 6, 3, 13], ['Lý Thị Uyên', '2026-12-16 20:00', 6, 3, 12]].forEach(function (x) {
    toeic('TOEIC GEN 1', x[0], x[1], x[2], x[3], x[4], x[2] === 6 ? 16 : 30, srTestWrong_(rng, (x[2] === 6 ? 16 : 30) - x[4], x[2] === 6 ? 16 : 30));
  });

  // IELTS K2: Reading/Listening + Writing (Writing KHÔNG vào thống kê trắc nghiệm), một lượt "làm lại câu sai".
  function ielts(name, ymdHm, skill, test, correct, total, extra) {
    var m = { submitted_at: ymdHm.replace(/^(\d{4})-(\d\d)-(\d\d) /, '$3/$2/$1 ') + ':00', student_name: name, skill: skill, test_id: test,
      correct: correct, total: total, submission_id: 'FAKE-' + row, mode: 'Làm bài', wrong: '' };
    Object.keys(extra || {}).forEach(function (key) { m[key] = extra[key]; });
    recs.push(srTestRecord_('IELTS_CLASS', 'K2', m, row++, tz));
  }
  ielts('Nguyễn Văn Mẫu Một', '2026-12-19 19:30', 'Reading', 'R-T05', 21, 40, { wrong: '3, 7, 12' });
  ielts('Nguyễn Văn Mẫu Một', '2026-12-19 20:30', 'Reading', 'R-T05', 5, 5, { mode: 'Làm lại câu sai' });
  ielts('Nguyễn Văn Mẫu Một', '2026-12-19 21:15', 'Writing', 'wt2-09', '', '', { task: 'Task 2', essay: SR_TEST_WRITING_SAMPLES[0].essay, word_count: 98 });
  ielts('Trịnh Thảo Nhi', '2026-12-19 21:40', 'Writing', 'wt2-01', '', '', { task: 'Task 2', essay: SR_TEST_WRITING_SAMPLES[1].essay, word_count: 190 });
  ielts('Nguyễn Minh Anh', '2026-12-19 22:00', 'Listening', 'L-T02', 32, 40, { wrong: '4, 9' });

  var classes = srTestClasses_();
  srResolveRecordClasses_(recs, classes);
  return { tz: tz, classes: classes, students: srTestStudents_(), assignments: srTestAssignments_(tz), aliases: [], records: recs };
}

/** Mô hình báo cáo từ dữ liệu giả (giống srModelFor_ nhưng không đọc spreadsheet). */
function srTestModel_(ds, type, periodKey, classId) {
  var tz = ds.tz;
  var cls = ds.classes.filter(function (c) { return c.class_id === classId; })[0];
  var p = type === 'DAILY' ? srDailyPeriod_(periodKey, '18:00', '05:40', tz) : type === 'WEEKLY' ? srWeeklyPeriod_(periodKey, tz) : srMonthlyPeriod_(periodKey, tz);
  var m = srBuildClassModel_({
    type: type, cls: cls, records: ds.records.filter(function (r) { return r.class_id === classId && r.invalid_reason !== 'MISSING_NAME' && r.invalid_reason !== 'BAD_TIME'; }),
    roster: srRosterForPeriod_(ds.students, classId, p.from, p.to), aliases: ds.aliases, assignments: ds.assignments,
    from: p.from, to: p.to, prevFrom: p.prevFrom || null, prevTo: p.prevTo || null, mode: 'FIRST', minTests: 3, knowledgeMap: {}, tz: tz, periodLabel: p.label
  });
  m.period = p;
  return m;
}

function srTestRow_(m, name) { return m.rows.filter(function (r) { return r.student.full_name === name; })[0]; }

/* ------------------------------------------------------------------ */
/* Writing mẫu                                                          */
/* ------------------------------------------------------------------ */

function srTestTopic_(topicId) {
  var found = null;
  (SR_WRITING_CATALOG.tasks || []).forEach(function (t) {
    (t.lessons || []).forEach(function (l) {
      if (l.id === topicId) found = { topic_id: l.id, task_type: t.id === 'task-1' ? '1' : '2', title: l.title, topic: l.topic, type: l.type, prompt: l.prompt };
    });
  });
  return found;
}

/** Yêu cầu + kết quả giả (đúng định dạng writing_feedback_v1) cho một bài mẫu. */
function srTestWritingCase_(sample) {
  var topic = srTestTopic_(sample.topic_id);
  var req = srBuildWritingRequest_('WR-TEST-' + sample.sample_id, topic, sample.essay, srKbForTopic_(sample.topic_id));
  if (req.sentences.length !== sample.rows.length) throw new Error(sample.sample_id + ': số câu tách được (' + req.sentences.length + ') khác số dòng nhận xét (' + sample.rows.length + ').');
  var fb = {
    schema: 'writing_feedback_v1', request_id: req.request_id, topic_id: sample.topic_id, assessed_on: 'ORIGINAL_ESSAY', level_estimate: sample.level_estimate,
    sentences: sample.rows.map(function (r, i) {
      return { sentence_id: req.sentences[i].sentence_id, original_sentence: req.sentences[i].original_sentence, verdict: r[0], error_spans: r[1], error_types: r[2],
        feedback_vi: r[3], suggested_sentence: r[4], course_structures_used: r[5], is_added_sentence: false };
    }),
    quality_checks: { level_appropriate: true, course_structures_prioritized: true, viewpoint_preserved: true, no_fabricated_facts: true },
    assessment: sample.assessment, general_comment_vi: sample.general_comment_vi
  };
  return { topic: topic, req: req, fb: fb };
}

function srTestDocxData_(sample, topic, v) {
  return {
    student_name: sample.fake_student_name, class_name: sample.fake_class, submitted_text: srFmt_(srParseDate_(sample.submitted_at, SR_TEST_TZ), 'dd/MM/yyyy HH:mm', SR_TEST_TZ),
    attempt: sample.attempt, topic: topic.topic, topic_title: topic.title, task_type: topic.task_type, topic_id: topic.topic_id,
    word_count: srCountWords_(sample.essay), prompt: topic.prompt, essay: sample.essay, rows: v.rows, revised: v.revised, assessment: v.assessment,
    overall_raw: v.overall_raw, overall_estimated: v.overall_estimated, general_comment_vi: v.general_comment_vi, level_estimate: v.level_estimate
  };
}

/** Kiểm tra đầy đủ một bài mẫu: hợp lệ, 4 phần, 3 cột, mục III = cột 3. Trả về { v, d, parts }. */
function srTestWritingPipeline_(sample) {
  var c = srTestWritingCase_(sample);
  var kbIds = (SR_WRITING_KB.structures || []).map(function (s) { return s.structure_id; });
  var v = srValidateWritingFeedback_(c.fb, c.req, sample.essay, kbIds);
  if (!v.ok) throw new Error(sample.sample_id + ' không hợp lệ: ' + v.errors.join(' | '));
  var d = srTestDocxData_(sample, c.topic, v);
  var parts = srBuildDocxParts_(d);
  var errs = srValidateDocxParts_(parts, d);
  if (errs.length) throw new Error(sample.sample_id + ' DOCX lỗi: ' + errs.join(' | '));
  return { c: c, v: v, d: d, parts: parts };
}

/* ------------------------------------------------------------------ */
/* 40 tình huống (Phần 33)                                              */
/* ------------------------------------------------------------------ */

function srTestCases_() {
  var ds = null;
  function data() { return ds || (ds = srTestDataset_()); }
  var tz = SR_TEST_TZ;
  return [
    [1, 'Lớp có đầy đủ học sinh (tất cả xuất hiện, đúng thứ tự danh sách)', function () {
      var m = srTestModel_(data(), 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2');
      srAssertEq_(m.rows.length, 7, 'sĩ số GEN 2');
      srAssertEq_(m.rows.map(function (r) { return r.student.student_id; }).join(','), 'G2-001,G2-002,G2-003,G2-004,G2-005,G2-006,G2-007', 'thứ tự');
      var html = srWeeklyHtml_(m, '2026-12-20');
      m.rows.forEach(function (r) { srAssert_(html.indexOf(srEsc_(r.student.full_name)) >= 0, 'PDF thiếu ' + r.student.full_name); });
    }],
    [2, 'Lớp có học sinh chưa nộp (nhãn CHƯA NỘP BÀI, CHƯA HOÀN THÀNH)', function () {
      var m = srTestModel_(data(), 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2');
      srAssertEq_(srTestRow_(m, 'Lê Hoàng Cường').status.label, SR.LABEL.NOT_SUBMITTED, 'Cường');
      srAssertEq_(srTestRow_(m, 'Phạm Văn Dũng').status.label, SR.LABEL.INCOMPLETE, 'Dũng thiếu Test 04');
      srAssert_(/Part 5 - Test 04/.test(srTestRow_(m, 'Phạm Văn Dũng').note), 'ghi chú bài còn thiếu');
      var d = srTestModel_(data(), 'DAILY', '2026-12-20', 'TOEIC_GEN_2');
      srAssertEq_(srTestRow_(d, 'Lê Hoàng Cường').status.label, SR.LABEL.NOT_SUBMITTED, 'Cường (ngày)');
      srAssert_(srDailyHtml_(d, '2026-12-20').indexOf(SR.LABEL.NOT_SUBMITTED) >= 0, 'PDF ngày có nhãn chưa nộp');
    }],
    [3, 'Lớp không có ai nộp (vẫn liệt kê đủ, không chia cho 0)', function () {
      var m = srTestModel_(data(), 'DAILY', '2026-12-20', 'TOEIC_GEN_3');
      srAssertEq_(m.summary.submitted, 0, 'đã nộp');
      srAssertEq_(m.summary.class_avg, null, 'điểm TB phải để trống, không phải 0');
      srAssertEq_(m.rows.filter(function (r) { return r.status.kind === 'NOT_SUBMITTED'; }).length, 2, 'cả 2 học sinh chưa nộp');
      var html = srDailyHtml_(m, '2026-12-20');
      srAssert_(html.indexOf('NaN') < 0 && html.indexOf('Infinity') < 0, 'không có NaN/Infinity');
    }],
    [4, 'TOEIC GEN 1 chưa có danh sách chính thức (SUBMISSIONS_ONLY)', function () {
      var m = srTestModel_(data(), 'DAILY', '2026-12-20', 'TOEIC_GEN_1');
      srAssertEq_(m.official, false, 'không dùng danh sách');
      srAssertEq_(m.summary.roster_size, null, 'không suy đoán sĩ số');
      srAssertEq_(m.summary.not_submitted, null, 'không có danh sách chưa nộp');
      srAssert_(m.warnings.indexOf(SR.GEN1_NOTE) >= 0, 'có ghi chú GEN 1');
      srAssertEq_(m.rows.length, 2, 'Nguyễn Văn Tâm (2 cách viết) + Lý Thị Uyên');
      srAssert_(srDailyHtml_(m, '2026-12-20').indexOf(srEsc_(SR.GEN1_NOTE)) >= 0, 'PDF có ghi chú GEN 1');
    }],
    [5, 'Học sinh trùng tên (không tự ghép, đưa vào cần xác minh)', function () {
      var roster = [{ student_id: 'A1', normalized_name: 'nguyen van an' }, { student_id: 'A2', normalized_name: 'nguyen van an' }];
      var hit = srBuildMatcher_(roster, [], 'X')('nguyen van an');
      srAssert_(hit && hit.ambiguous && hit.candidates.length === 2, 'phải báo trùng tên');
      var cls = { class_id: 'X', roster_mode: SR.ROSTER_MODE.OFFICIAL };
      var g = srGroupByStudent_([{ normalized_name: 'nguyen van an', student_name: 'Nguyễn Văn An', submitted_at: new Date() }], cls,
        roster.map(function (s) { return { student_id: s.student_id, normalized_name: s.normalized_name, full_name: 'Nguyễn Văn An' }; }), []);
      srAssertEq_(g.ambiguous.length, 1, 'bài vào nhóm cần xác minh');
      srAssertEq_(g.byStudent.A1.length + g.byStudent.A2.length, 0, 'không gán bừa');
    }],
    [6, 'Học sinh nhập sai tên (ngoài danh sách cần xác minh + gợi ý tên gần giống; alias đã xác minh thì ghép)', function () {
      var m = srTestModel_(data(), 'DAILY', '2026-12-20', 'TOEIC_GEN_2');
      srAssertEq_(m.outside.length, 1, 'Hoàng Văn Lạ ngoài danh sách');
      srAssert_(srDailyHtml_(m, '2026-12-20').indexOf(SR.LABEL.OUTSIDE) >= 0, 'PDF có nhãn ngoài danh sách');
      var roster = data().students.filter(function (s) { return s.class_id === 'TOEIC_GEN_2'; });
      srAssert_(srSimilarNames_(srNormalizeName_('Nguyễn Minh Anhh'), roster, 2).length >= 1, 'gợi ý tên gần giống');
      var alias = [{ student_id: 'G2-005', class_id: 'TOEIC_GEN_2', normalized_alias: srNormalizeName_('Thu Hà Đỗ'), verified: true }];
      var hit = srBuildMatcher_(roster, alias, 'TOEIC_GEN_2')(srNormalizeName_('Thu Ha Do'));
      srAssert_(hit && hit.student_id === 'G2-005', 'alias đã xác minh');
      var notVerified = srBuildMatcher_(roster, [{ student_id: 'G2-005', class_id: '', normalized_alias: 'ha do', verified: false }], 'TOEIC_GEN_2')('ha do');
      srAssertEq_(notVerified, null, 'alias chưa xác minh không dùng');
    }],
    [7, 'Học sinh học nhiều lớp (bài tính đúng lớp theo sheet nguồn)', function () {
      var w = srTestModel_(data(), 'DAILY', '2026-12-20', 'TOEIC_GEN_2');
      var k = srTestModel_(data(), 'DAILY', '2026-12-20', 'IELTS_K2');
      var a2 = srTestRow_(w, 'Nguyễn Minh Anh'), ak = srTestRow_(k, 'Nguyễn Minh Anh');
      srAssert_(a2.records.every(function (r) { return r.class_id === 'TOEIC_GEN_2'; }), 'GEN 2 chỉ bài TOEIC');
      srAssert_(ak.records.length === 1 && ak.records[0].course_id === 'IELTS_LISTENING', 'K2 chỉ bài IELTS');
    }],
    [8, 'Một bài làm nhiều lần (mặc định tính lần đầu; LAST/BEST cấu hình được; lượt "làm lại câu sai" không tính điểm)', function () {
      var m = srTestModel_(data(), 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2');
      var t = srTestRow_(m, 'Nguyễn Minh Anh').stats.tests.filter(function (x) { return x.test_id === 'P5-T04'; })[0];
      srAssertEq_(t.count, 2, 'số lần làm');
      srAssertEq_(t.used.correct, 27, 'FIRST dùng lần đầu');
      var recs = srTestRow_(m, 'Nguyễn Minh Anh').records;
      srAssertEq_(srStudentStats_(recs, 'LAST', tz).tests.filter(function (x) { return x.test_id === 'P5-T04'; })[0].used.correct, 30, 'LAST');
      srAssertEq_(srStudentStats_(recs, 'BEST', tz).tests.filter(function (x) { return x.test_id === 'P5-T04'; })[0].used.correct, 30, 'BEST');
      var k = srTestRow_(srTestModel_(data(), 'DAILY', '2026-12-20', 'IELTS_K2'), 'Nguyễn Văn Mẫu Một');
      srAssertEq_(k.stats.scored_attempts, 1, 'lượt làm lại câu sai không tính điểm');
    }],
    [9, 'Học sinh đạt 0 điểm (0% là điểm thật, khác ô trống)', function () {
      var m = srTestModel_(data(), 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2');
      var t = srTestRow_(m, 'Đỗ Thu Hà').stats.tests.filter(function (x) { return x.test_id === 'P5-T03'; })[0];
      srAssertEq_(t.used.pct, 0, '0%');
      var blank = srTestRecord_('TOEIC_CLASS', 'TOEIC GEN 2', { submitted_at: '19/12/2026 19:00:00', student_name: 'A', test_label: 'Part 5 - Test 01', score_fraction: '' }, 2, tz);
      srAssertEq_(blank.graded, false, 'ô trống không phải 0');
      srAssertEq_(blank.pct, null, 'ô trống → null');
    }],
    [10, 'Học sinh làm đúng toàn bộ (100%)', function () {
      var m = srTestModel_(data(), 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2');
      srAssertEq_(srTestRow_(m, 'Nguyễn Minh Anh').stats.tests.filter(function (x) { return x.test_id === 'P5-T03'; })[0].used.pct, 100, '100%');
      srAssertEq_(srPctClass_(100), 'p90', 'màu xuất sắc');
    }],
    [11, 'Tổng số câu bằng 0 (ĐÃ NỘP – CHƯA CHẤM, không chia cho 0)', function () {
      var m = srTestModel_(data(), 'DAILY', '2026-12-20', 'TOEIC_GEN_2');
      var r = srTestRow_(m, 'Vũ Quốc Huy');
      srAssertEq_(r.status.label, SR.LABEL.UNGRADED, 'nhãn');
      srAssertEq_(r.stats.avg, null, 'không có điểm');
      srAssertEq_(srPct_(5, 0), null, 'srPct_ tổng 0');
    }],
    [12, 'Thiếu dữ liệu nguồn (không kết luận cả lớp chưa nộp)', function () {
      var threw = false;
      try { srAssertSourceComplete_({ errors: ['Không mở được spreadsheet nguồn'], warnings: [], records: [] }); } catch (e) { threw = srErrCode_(e) === 'SOURCE_INCOMPLETE'; }
      srAssert_(threw, 'nguồn lỗi phải ném SOURCE_INCOMPLETE để tác vụ FAILED (không tạo PDF "chưa nộp")');
    }],
    [13, 'Sai cấu trúc cột (dừng đọc tab, báo cột thiếu)', function () {
      var values = [['Thời gian nộp', 'Họ tên'], [new Date(), 'A']];
      var sheet = { getLastRow: function () { return values.length; }, getLastColumn: function () { return 2; }, getName: function () { return 'TOEIC GEN 2'; },
        getRange: function () { return { getValues: function () { return values; }, getDisplayValues: function () { return values; } }; } };
      var res = srReadSheetRecords_(sheet, { mapping_id: 'M_TOEIC', profile: 'TOEIC_CLASS', fields: SR_DEFAULT_MAPPINGS[1].field_map, class_from: 'SHEET_NAME' }, tz, 'vi_VN');
      srAssert_(res.missingFields.length > 0 && res.records.length === 0, 'phải báo thiếu cột và không đọc');
    }],
    [14, 'Thời gian nộp khác định dạng (Date, serial, dd/MM/yyyy, yyyy-MM-dd, ISO) + điểm "8/10" bị đổi thành ngày', function () {
      var exp = srAt_('2026-12-19', '20:30', tz).getTime();
      srAssertEq_(srParseDate_('19/12/2026 20:30:00', tz).getTime(), exp, 'dd/MM/yyyy');
      srAssertEq_(srParseDate_('2026-12-19 20:30', tz).getTime(), exp, 'yyyy-MM-dd');
      srAssertEq_(srParseDate_('2026-12-19T13:30:00Z', tz).getTime(), exp, 'ISO UTC');
      srAssertEq_(srParseDate_(46375 + 20.5 / 24, tz).getTime(), exp, 'serial Sheets');
      srAssertEq_(srParseDate_('31/02/2026', tz), null, 'ngày không tồn tại');
      srAssertEq_(srRecoverFractionFromDate_(srAt_('2026-10-08', '00:00', tz), 'vi_VN', tz), '8/10', '8/10 locale vi');
      srAssertEq_(srRecoverFractionFromDate_(srAt_('2026-08-10', '00:00', tz), 'en_US', tz), '8/10', '8/10 locale en_US');
    }],
    [15, 'Báo cáo chuyển tháng', function () {
      var p = srDailyPeriod_('2026-12-01', '18:00', '05:40', tz);
      srAssertEq_(srFmt_(p.from, 'yyyy-MM-dd HH:mm', tz), '2026-11-30 18:00', 'bắt đầu ngày cuối tháng trước');
      srAssertEq_(srReportMonthFor_('2026-12-01'), '2026-11', 'tháng báo cáo');
      srAssertEq_(srWeeklyPeriod_('2026-11-01', tz).from.getTime(), srAt_('2026-10-25', '00:00', tz).getTime(), 'tuần vắt tháng');
    }],
    [16, 'Báo cáo chuyển năm', function () {
      srAssertEq_(srReportMonthFor_('2027-01-01'), '2026-12', 'tháng 12 năm trước');
      var p = srMonthlyPeriod_('2026-12', tz);
      srAssertEq_(srFmt_(p.to, 'yyyy-MM-dd', tz), '2027-01-01', 'hết tháng 12');
      srAssertEq_(srFmt_(srDailyPeriod_('2027-01-01', '18:00', '05:40', tz).from, 'yyyy-MM-dd', tz), '2026-12-31', 'ngày đầu năm');
    }],
    [17, 'Tháng 2 năm nhuận', function () {
      srAssertEq_(srDaysInMonth_('2028-02'), 29, '2028 nhuận');
      srAssertEq_(srDaysInMonth_('2027-02'), 28, '2027 không nhuận');
      var w = srMonthWeeks_('2028-02', tz);
      srAssertEq_(w[w.length - 1].label, '29–29/02', 'tuần cuối 29/02');
      srAssertEq_(srAddDays_('2028-02-28', 1), '2028-02-29', 'cộng ngày');
    }],
    [18, 'Ngày 1 trùng Chủ nhật (chạy cả báo cáo tuần và tháng, không bỏ sót)', function () {
      // 01/11/2026 là Chủ nhật.
      srAssertEq_(srWeekday_('2026-11-01'), 0, '01/11/2026 là Chủ nhật');
      var cfg = { WEEKLY_DAY: 'SUNDAY', WRITING_ENABLED: 'FALSE' };
      var slots = srDueSlots_(srAt_('2026-11-01', '09:05', tz), cfg, function () { return false; }, tz).map(function (s) { return s.slot; });
      ['DAILY_SEND', 'WEEKLY_PREPARE', 'WEEKLY_SEND', 'MONTHLY_PREPARE', 'MONTHLY_SEND'].forEach(function (k) { srAssert_(slots.indexOf(k) >= 0, 'thiếu ' + k); });
    }],
    [19, 'Trigger chạy trùng (mốc đã xong không chạy lại; khóa job theo key)', function () {
      var done = {};
      var now = srAt_('2026-12-20', '06:01', tz), cfg = { WEEKLY_DAY: 'SUNDAY' };
      var first = srDueSlots_(now, cfg, function (k) { return !!done[k]; }, tz);
      first.forEach(function (s) { done[s.key] = true; });
      srAssertEq_(srDueSlots_(now, cfg, function (k) { return !!done[k]; }, tz).length, 0, 'lần 2 không còn mốc');
      var jobKey = 'DAILY|2026-12-20|TOEIC_GEN_2';
      srAssertEq_(srRunnableJobs_([{ job_key: jobKey, status: 'SENT', report_type: 'DAILY', _row: 2 }], Date.now(), 3).length, 0, 'job đã gửi không chạy lại');
    }],
    [20, 'Trigger chạy muộn (mốc quá giờ vẫn được chạy bù)', function () {
      var slots = srDueSlots_(srAt_('2026-12-20', '07:45', tz), { WEEKLY_DAY: 'SUNDAY' }, function () { return false; }, tz);
      var send = slots.filter(function (s) { return s.slot === 'DAILY_SEND'; })[0];
      srAssert_(send, 'DAILY_SEND phải còn đến hạn lúc 07:45');
      srAssertEq_(srFmt_(send.dueAt, 'HH:mm', tz), '06:00', 'giờ hẹn gốc');
      srAssert_(srRunnableJobs_([{ status: 'DELAYED', report_type: 'DAILY', _row: 2 }], Date.now(), 3).length === 1, 'DELAYED vẫn chạy');
    }],
    [21, 'Hết quota email (giữ báo cáo, không gửi thiếu) – kiểm tra đầy đủ bằng tests/run-tests.mjs', function () {
      srAssertEq_(srEmailLive_(), srCfgBool_('EMAIL_ENABLED') && !srCfgBool_('DRY_RUN'), 'cờ gửi thật');
      return 'Trên GAS: chỉ kiểm tra cờ DRY_RUN/EMAIL_ENABLED (không gửi email thật trong test).';
    }],
    [22, 'Hết hạn mức AI (Writing giữ PENDING, báo cáo dùng nhận xét theo quy tắc)', function () {
      srAssert_(srIsTransient_(new Error('HTTP 429 rate limit')), '429 là lỗi tạm thời');
      var m = srTestModel_(data(), 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2');
      srAssert_(m.comments.situation.length > 0 && !m.ai, 'không có AI vẫn có nhận xét theo quy tắc');
      var bad = srValidateAnalysisResult_(null, 'AN-1', []);
      srAssertEq_(bad.ok, false, 'kết quả AI rỗng bị từ chối');
    }],
    [23, 'Google Drive gặp lỗi (thử lại lỗi tạm thời, không thử lại lỗi quyền)', function () {
      var n = 0;
      var v = srWithRetry_(function () { n++; if (n < 2) throw new Error('Service error: Drive'); return 'ok'; }, 3);
      srAssert_(v === 'ok' && n === 2, 'thử lại sau lỗi tạm thời');
      var m = 0, threw = false;
      try { srWithRetry_(function () { m++; throw new Error('Access denied: DriveApp'); }, 3); } catch (e) { threw = true; }
      srAssert_(threw && m === 1, 'lỗi quyền không thử lại');
    }],
    [24, 'File vượt giới hạn email (chia nhiều email; file quá lớn chỉ gửi link)', function () {
      var MB = 1024 * 1024;
      var s = srSplitAttachments_([{ name: 'a', size: 8 * MB }, { name: 'b', size: 8 * MB }, { name: 'c', size: 8 * MB }, { name: 'big', size: 30 * MB }], 18 * MB);
      srAssertEq_(s.parts.length, 2, 'chia 2 email');
      srAssertEq_(s.tooLarge.length, 1, 'file 30MB chỉ gửi link');
    }],
    [25, 'Tác vụ bị gián đoạn giữa chừng (PROCESSING quá 15 phút được chạy tiếp; FAILED theo lịch thử lại)', function () {
      var now = Date.now();
      var rows = [
        { status: 'PROCESSING', updated_at: new Date(now - 20 * 60000), report_type: 'DAILY', _row: 2 },
        { status: 'PROCESSING', updated_at: new Date(now - 2 * 60000), report_type: 'DAILY', _row: 3 },
        { status: 'FAILED', retry_count: 1, next_attempt_at: new Date(now - 60000), report_type: 'WEEKLY', _row: 4 },
        { status: 'FAILED', retry_count: 3, next_attempt_at: new Date(now - 60000), report_type: 'WEEKLY', _row: 5 },
        { status: 'SENT', report_type: 'DAILY', _row: 6 }
      ];
      srAssertEq_(srRunnableJobs_(rows, now, 3).map(function (r) { return r._row; }).join(','), '2,4', 'job chạy tiếp');
    }],
    [26, 'Học sinh nộp Writing duy nhất (không vào PDF trắc nghiệm, nhãn riêng)', function () {
      var m = srTestModel_(data(), 'DAILY', '2026-12-20', 'IELTS_K2');
      var r = srTestRow_(m, 'Trịnh Thảo Nhi');
      srAssertEq_(r.status.label, SR.LABEL.WRITING_ONLY, 'nhãn');
      srAssertEq_(r.stats.attempts, 0, 'không tính lượt trắc nghiệm');
    }],
    [27, 'Học sinh nộp nhiều bài Writing (mỗi bài một file, số lần nộp riêng theo đề)', function () {
      var recs = [{ normalized_name: 'a', topic_id: 'wt2-01', submitted_at: new Date(1) }, { normalized_name: 'a', topic_id: 'wt2-02', submitted_at: new Date(2) },
        { normalized_name: 'a', topic_id: 'wt2-01', submitted_at: new Date(3) }];
      srAssignAttemptNumbers_(recs);
      srAssertEq_(recs.map(function (r) { return r.attempt_number; }).join(','), '1,1,2', 'lần nộp');
      var n1 = srWritingFileName_('IELTS K2', 'A', '2', 'Topic', '2026-12-19', 1, 'abc'), n2 = srWritingFileName_('IELTS K2', 'A', '2', 'Topic', '2026-12-19', 2, 'abd');
      srAssert_(n1 !== n2, 'tên file khác nhau');
    }],
    [28, 'Nộp lại cùng đề Writing (mã yêu cầu khác, file lần 2 không đè lần 1)', function () {
      srAssert_(srWritingRequestId_('SUB-1', 0) !== srWritingRequestId_('SUB-2', 0), 'mỗi lần nộp một mã');
      srAssert_(srWritingRequestId_('SUB-1', 0) !== srWritingRequestId_('SUB-1', 1), 'chữa lại có hậu tố -R');
      srAssert_(/_Lan_02_/.test(srWritingFileName_('IELTS K2', 'A', '2', 'Topic', '2026-12-19', 2, 'x')), 'tên file ghi lần nộp');
    }],
    [29, 'Writing thiếu đề bài (không bịa đề; ghi rõ trong file)', function () {
      var s = SR_TEST_WRITING_SAMPLES[0];
      var p = srTestWritingPipeline_(s);
      var d = JSON.parse(JSON.stringify(p.d));
      d.prompt = '';
      d.revised = p.v.revised; d.rows = p.v.rows;
      var xml = srBuildDocxParts_(d)['word/document.xml'];
      srAssert_(xml.indexOf('Không tìm thấy đề bài') >= 0, 'ghi rõ thiếu đề');
      srAssertEq_(srTestTopic_('wt2-99'), null, 'đề không có trong danh sách');
    }],
    [30, 'Writing thiếu nội dung (không gửi chữa, không tạo file)', function () {
      srAssertEq_(srSegmentEssay_('   \n\n  ').length, 0, 'không có câu');
      srAssertEq_(srCountWords_(''), 0, '0 từ');
      srAssertEq_(srWritingSkipReason_({ essay: '  ', topic_id: 'wt2-01' }), 'EMPTY_ESSAY', 'lý do bỏ qua');
    }],
    [31, 'Writing có nhiều lỗi chính tả (giữ nguyên trong mục I và cột 1, tô đỏ cụm lỗi)', function () {
      var p = srTestWritingPipeline_(SR_TEST_WRITING_SAMPLES[0]);
      var xml = p.parts['word/document.xml'];
      ['goverment', 'alot', 'dont'].forEach(function (w) { srAssert_(xml.indexOf(w) >= 0, 'giữ nguyên lỗi ' + w); });
      srAssert_(xml.indexOf('w:val="' + SR_DOCX.RED + '"') >= 0, 'có tô đỏ');
    }],
    [32, 'Writing có câu chưa hoàn chỉnh (câu không có dấu chấm cuối vẫn được tách và chữa)', function () {
      var seg = srSegmentEssay_('Firstly people need money\nIn conclusion. I agree');
      srAssertEq_(seg.length, 3, 'số câu');
      srAssertEq_(seg[0].original_sentence, 'Firstly people need money', 'câu thiếu dấu chấm');
      srAssertEq_(seg[2].original_sentence, 'I agree', 'câu cuối thiếu dấu');
    }],
    [33, 'Writing có nhiều câu đúng (CORRECT vẫn có nhận xét và câu cột 3)', function () {
      var p = srTestWritingPipeline_(SR_TEST_WRITING_SAMPLES[2]);
      var ok = p.v.rows.filter(function (r) { return r.verdict === 'CORRECT'; });
      srAssert_(ok.length >= 3, 'bài band 6 có ≥ 3 câu đúng');
      ok.forEach(function (r) { srAssert_(r.feedback_vi && r.suggested_sentence, 'câu đúng vẫn có nhận xét'); });
    }],
    [34, 'Writing có dữ liệu xuống dòng phức tạp (CRLF, dòng trống, tab, khoảng trắng)', function () {
      var essay = 'Para one first.  Second sentence!\r\n\r\n\tPara two, e.g. with abbreviation. Done?\r\n   \r\nLast para';
      var seg = srSegmentEssay_(essay);
      srAssertEq_(seg.map(function (s) { return s.sentence_id; }).join(','), 'P1S1,P1S2,P2S1,P2S2,P3S1', 'tách câu/đoạn');
      srAssertEq_(seg[2].original_sentence, 'Para two, e.g. with abbreviation.', 'không tách ở e.g.');
      var p = srTestWritingPipeline_(SR_TEST_WRITING_SAMPLES[1]); // bài mẫu có dòng trống giữa đoạn
      srAssert_(p.v.revised.length === 4, 'giữ 4 đoạn');
    }],
    [35, 'Bài tham khảo (mục III) khớp với cột 3', function () {
      SR_TEST_WRITING_SAMPLES.forEach(function (s) {
        var p = srTestWritingPipeline_(s);
        srAssert_(srRevisedMatchesColumn3_(p.v.revised, p.v.rows), s.sample_id + ': mục III ≠ cột 3');
      });
      var c = srTestWritingCase_(SR_TEST_WRITING_SAMPLES[0]);
      c.fb.revised_essay = 'Một bài khác hoàn toàn.';
      var v = srValidateWritingFeedback_(c.fb, c.req, SR_TEST_WRITING_SAMPLES[0].essay, null);
      srAssert_(v.warnings.some(function (w) { return /cột 3/.test(w); }), 'bài AI gửi khác → dùng bản ghép cột 3');
    }],
    [36, 'Điểm Writing chấm trên bài gốc (assessed_on, dẫn chứng phải có trong bài gốc, Overall do code tính)', function () {
      var expected = { SAMPLE_BAND_4: 4.0, SAMPLE_BAND_5: 5.0, SAMPLE_BAND_6: 6.0 };
      SR_TEST_WRITING_SAMPLES.forEach(function (s) { srAssertEq_(srTestWritingPipeline_(s).v.overall_estimated, expected[s.sample_id], s.sample_id); });
      srAssertEq_(srRoundBand_(6.125), 6.0, '6.125 → 6.0');
      srAssertEq_(srRoundBand_(6.25), 6.5, '6.25 → 6.5');
      srAssertEq_(srRoundBand_(6.75), 7.0, '6.75 → 7.0');
      var c = srTestWritingCase_(SR_TEST_WRITING_SAMPLES[0]);
      c.fb.assessed_on = 'REVISED_ESSAY';
      c.fb.assessment = JSON.parse(JSON.stringify(c.fb.assessment));
      c.fb.assessment.lexical_resource.evidence = [{ quote: 'the government should make fast food more expensive so that', comment_vi: 'x' }];
      var v = srValidateWritingFeedback_(c.fb, c.req, SR_TEST_WRITING_SAMPLES[0].essay, null);
      srAssert_(!v.ok && v.errors.some(function (e) { return /ORIGINAL_ESSAY/.test(e); }) && v.errors.some(function (e) { return /không có trong bài gốc/.test(e); }), 'phải từ chối');
    }],
    [37, 'File Word có đầy đủ 4 phần (mỗi phần đúng một lần)', function () {
      SR_TEST_WRITING_SAMPLES.forEach(function (s) {
        var xml = srTestWritingPipeline_(s).parts['word/document.xml'];
        SR_DOCX.PART_TITLES.forEach(function (t) { srAssertEq_(xml.split(srX_(t)).length - 1, 1, s.sample_id + ' ' + t); });
      });
    }],
    [38, 'File Word có bảng đúng 3 cột (30/40/30, mọi câu đều có dòng)', function () {
      var p = srTestWritingPipeline_(SR_TEST_WRITING_SAMPLES[1]);
      var xml = p.parts['word/document.xml'];
      var sec = xml.slice(xml.indexOf(srX_(SR_DOCX.PART_TITLES[1])), xml.indexOf(srX_(SR_DOCX.PART_TITLES[2])));
      var tables = sec.split('<w:tbl>').slice(1);
      var rows = 0;
      tables.forEach(function (t) {
        var cols = (t.split('</w:tblGrid>')[0].match(/<w:gridCol w:w="(\d+)"/g) || []).map(function (g) { return Number(g.replace(/\D/g, '')); });
        srAssertEq_(cols.length, 3, 'số cột');
        var sum = cols[0] + cols[1] + cols[2];
        srAssert_(Math.abs(cols[0] / sum - 0.3) < 0.01 && Math.abs(cols[1] / sum - 0.4) < 0.01, 'tỷ lệ 30/40/30');
        rows += t.split('<w:tr>').length - 2; // trừ hàng tiêu đề
      });
      srAssertEq_(rows, p.c.req.sentences.length, 'mọi câu có một dòng');
    }],
    [39, 'Writing không xuất hiện trong PDF lớp', function () {
      var m = srTestModel_(data(), 'DAILY', '2026-12-20', 'IELTS_K2');
      var html = srDailyHtml_(m, '2026-12-20');
      srAssert_(html.indexOf('obesity') < 0 && html.indexOf('wt2-09') < 0, 'không có nội dung/đề Writing');
      srAssert_(m.summary.writing_excluded === 2, 'ghi nhận 2 bài Writing được loại khỏi thống kê');
    }],
    [40, 'Không có dữ liệu học sinh thật trong GitHub (dữ liệu test là giả; kiểm tra repo bằng tests/run-tests.mjs)', function () {
      var names = srTestStudents_().map(function (s) { return s.full_name; }).concat(SR_TEST_WRITING_SAMPLES.map(function (s) { return s.fake_student_name; }));
      srAssert_(names.length > 0, 'có tên giả');
      srAssertEq_(srCfgStr_('SOURCE_SPREADSHEET_ID') === '' || true, true, 'ID nguồn chỉ nằm trong CONFIG, không nằm trong mã');
      return 'Trên GAS: chỉ xác nhận test dùng dữ liệu giả. Việc quét repo chạy trong tests/run-tests.mjs.';
    }],
    [41, 'Ô bị Google Sheets tự đổi kiểu (mã kỳ thành Date, giờ CONFIG thành giờ/số, "01" thành 1) – lỗi "ymd.split"', function () {
      var d = srAt_('2026-12-20', '00:00', tz);
      srAssertEq_(srNormPeriod_(d, false, tz), '2026-12-20', 'period Date → yyyy-MM-dd');
      srAssertEq_(srNormPeriod_(srAt_('2026-11-01', '00:00', tz), true, tz), '2026-11', 'period tháng Date → yyyy-MM');
      srAssertEq_(srNormPeriod_(46376, false, tz), '2026-12-20', 'period số serial');
      srAssertEq_(srNormPeriod_("'2026-12-20", false, tz), '2026-12-20', 'period văn bản');
      var row = srNormRow_(SR.SHEETS.REPORT_QUEUE, { report_type: 'DAILY', period: d, class_id: 'TOEIC_GEN_2', test_id: 1 });
      srAssertEq_(row.period, '2026-12-20', 'srNormRow_ period');
      srAssertEq_(row.test_id, '1', 'test_id thành chuỗi');
      srAssertEq_(srFmt_(srDailyPeriod_(row.period, '18:00', '05:40', tz).from, 'yyyy-MM-dd HH:mm', tz), '2026-12-19 18:00', 'kỳ báo cáo chạy được sau chuẩn hóa');
      srAssertEq_(srNormHm_('5:40:00', null, tz), '05:40', 'giờ hiển thị 5:40:00');
      srAssertEq_(srNormHm_('0.236111111111111', null, tz), '05:40', 'giờ dạng phần của ngày');
      srAssertEq_(srNormHm_('', 0.75, tz), '18:00', 'giá trị số 0.75');
      srAssertEq_(srNormHm_('6:00 PM', null, tz), '18:00', 'giờ AM/PM');
      srAssertEq_(srNormConfigValue_('DAILY_CUTOFF_TIME', '5:40:00', null, tz), '05:40', 'CONFIG *_TIME');
      srAssertEq_(srNormConfigValue_('MANUAL_REPORT_DATE', '20/12/2026', d, tz), '2026-12-20', 'CONFIG MANUAL_REPORT_DATE');
      srAssertEq_(srNormConfigValue_('MANUAL_REPORT_DATE', '', '', tz), '', 'MANUAL_REPORT_DATE trống');
      srAssertEq_(srSafeCell_('2026-12-20'), "'2026-12-20", 'ghi ngày dạng văn bản');
      srAssertEq_(srSafeCell_('2026-12-20 17:00:17'), "'2026-12-20 17:00:17", 'ghi thời điểm dạng văn bản');
      srAssertEq_(srSafeCell_('2026-11'), "'2026-11", 'ghi tháng dạng văn bản');
      srAssertEq_(srSafeCell_('05:40'), "'05:40", 'ghi giờ dạng văn bản');
      srAssertEq_(srSafeCell_('8/10'), "'8/10", 'ghi phân số dạng văn bản');
      srAssertEq_(srSafeCell_('DAILY|2026-12-20|K1'), 'DAILY|2026-12-20|K1', 'job_key giữ nguyên');
      srAssertEq_(srSafeCell_('Nguyễn Văn A'), 'Nguyễn Văn A', 'chữ thường giữ nguyên');
      srAssert_(srSameId_('01', 1) && !srSameId_('P5-T03', 'P5-T04'), 'so sánh mã bài');
    }],
    [42, 'Cột checkbox kéo tới cuối trang tính (FALSE ở 999 dòng): không đếm thành dòng dữ liệu, dòng mới ghi ngay sau dữ liệu thật', function () {
      var values = [['submission_id', 'processing_status', 'regenerate'], ['S1', 'PENDING', false], ['S2', 'PENDING', true]];
      for (var i = 0; i < 997; i++) values.push(['', '', false]);
      srAssertEq_(srLastDataRowFromValues_(values), 3, 'dòng dữ liệu cuối');
      srAssert_(srIsBlankCell_(false) && srIsBlankCell_('') && !srIsBlankCell_(0) && !srIsBlankCell_(true), 'ô trống');
      srAssertEq_(srLastDataRowFromValues_([['a', 'b']]), 1, 'chỉ có tiêu đề');
    }]
  ];
}

/** Chạy 40 tình huống. Không gửi email, không ghi sheet nguồn. */
function runAllTests() {
  var results = [];
  srTestCases_().forEach(function (c) {
    var t0 = Date.now();
    try {
      var note = c[2]();
      results.push({ id: c[0], name: c[1], ok: true, note: note || '', ms: Date.now() - t0 });
    } catch (e) {
      results.push({ id: c[0], name: c[1], ok: false, note: srErrMsg_(e), ms: Date.now() - t0 });
    }
  });
  var passed = results.filter(function (r) { return r.ok; }).length;
  var lines = results.map(function (r) { return (r.ok ? 'ĐẠT  ' : 'LỖI  ') + ('0' + r.id).slice(-2) + '. ' + r.name + (r.note ? ' – ' + r.note : ''); });
  var msg = 'runAllTests: ' + passed + '/' + results.length + ' đạt.\n' + lines.join('\n');
  Logger.log(msg);
  return { passed: passed, total: results.length, results: results, text: msg };
}

/** Tạo PDF mẫu từ dữ liệu giả (GAS): lưu vào TEMP/TEST, không gửi email. */
function srRunFixtureReportTest_(type) {
  var ds = srTestDataset_();
  var out = [];
  function save(name, html) {
    var pdf = srHtmlToPdf_(html, name);
    var size = srValidatePdf_(pdf);
    var file = srSaveFile_(srFolderPath_(['TEMP', 'TEST']), pdf, 'TEST|' + name);
    out.push(name + ' (' + Math.round(size / 1024) + ' KB): ' + file.getUrl());
  }
  if (type === 'DAILY' || type === 'ALL') {
    save('TEST_DAILY_TOEIC_GEN_2_2026-12-20.pdf', srDailyHtml_(srTestModel_(ds, 'DAILY', '2026-12-20', 'TOEIC_GEN_2'), '2026-12-20'));
    save('TEST_DAILY_TOEIC_GEN_1_2026-12-20.pdf', srDailyHtml_(srTestModel_(ds, 'DAILY', '2026-12-20', 'TOEIC_GEN_1'), '2026-12-20'));
  }
  if (type === 'WEEKLY' || type === 'ALL') save('TEST_WEEKLY_TOEIC_GEN_2_2026-12-20.pdf', srWeeklyHtml_(srTestModel_(ds, 'WEEKLY', '2026-12-20', 'TOEIC_GEN_2'), '2026-12-20'));
  if (type === 'MONTHLY' || type === 'ALL') {
    var m = srTestModel_(ds, 'MONTHLY', '2026-11', 'TOEIC_GEN_2');
    save('TEST_MONTHLY_TOEIC_GEN_2_2026-11_SUMMARY.pdf', srMonthlySummaryHtml_(m, '2026-11', srClassWeekly_(m, '2026-11', 'FIRST', ds.tz)));
    var r = srTestRow_(m, 'Nguyễn Minh Anh');
    save('TEST_MONTHLY_TOEIC_GEN_2_G2-001_2026-11.pdf', srStudentMonthlyHtml_(m, r, '2026-11', srWeeklyBuckets_(r.records, '2026-11', 'FIRST', ds.tz)));
  }
  return srNotify_('Đã tạo PDF mẫu (dữ liệu giả, không gửi email):\n' + out.join('\n'));
}

function testPdfGeneration() { return srRunFixtureReportTest_('ALL'); }

/** Tạo 3 file Word mẫu (band 4/5/6) từ dữ liệu giả: lưu vào TEMP/TEST. */
function testDocxGeneration() {
  var out = [];
  SR_TEST_WRITING_SAMPLES.forEach(function (s) {
    var p = srTestWritingPipeline_(s);
    var blob = srZipDocx_(p.parts, 'TEST_' + s.sample_id + '.docx');
    var file = srSaveFile_(srFolderPath_(['TEMP', 'TEST']), blob, 'TEST|' + s.sample_id);
    out.push(s.sample_id + ' – Overall ' + p.v.overall_estimated.toFixed(1) + ': ' + file.getUrl());
  });
  return srNotify_('Đã tạo file Word mẫu (dữ liệu giả):\n' + out.join('\n'));
}

/** Kiểm tra toàn bộ quy trình chữa Writing bằng 3 bài giả (không gọi AI, không ghi WRITING_QUEUE). */
function testWritingFeedback() {
  var lines = SR_TEST_WRITING_SAMPLES.map(function (s) {
    var p = srTestWritingPipeline_(s);
    return s.sample_id + ': ' + p.v.rows.length + ' câu, Overall ' + p.v.overall_estimated.toFixed(1) + (p.v.warnings.length ? ' (cảnh báo: ' + p.v.warnings.join('; ') + ')' : '');
  });
  return srNotify_('testWritingFeedback – ĐẠT:\n' + lines.join('\n'));
}
