/**
 * File: AssignmentManager.gs – bài tập bắt buộc được giao (ASSIGNMENTS).
 * course_id dùng mã chuẩn của hệ thống báo cáo (GRAMMAR_25, TENSES_12, TOEIC_P1…P7, IELTS_READING, IELTS_LISTENING,
 * LISTENING_A1…B2); test_id: mã chuyên đề (B03), "P3-T05" (TOEIC), mã đề IELTS/Listening. test_id trống = bất kỳ bài nào của khóa.
 */

function srLoadAssignments_() {
  return srReadTable_(SR.SHEETS.ASSIGNMENTS).map(function (r) {
    return {
      assignment_id: String(r.assignment_id || '').trim() || 'AS-' + r._row, class_id: String(r.class_id || '').trim(),
      course_id: String(r.course_id || '').trim(), test_id: String(r.test_id || '').trim(),
      assignment_name: srCleanText_(r.assignment_name, 200), assigned_at: srParseDate_(r.assigned_at), deadline: srParseDate_(r.deadline),
      required: srTruthy_(r.required), active: srTruthy_(r.active)
    };
  });
}

/** Bài bắt buộc thuộc phạm vi kỳ [from, to) của lớp (hàm thuần). */
function srAssignmentsInScope_(assignments, classId, from, to) {
  return assignments.filter(function (a) {
    if (!a.active || !a.required || a.class_id !== classId || !a.course_id) return false;
    if (a.assigned_at && to && a.assigned_at.getTime() >= to.getTime()) return false;
    if (a.deadline && from && a.deadline.getTime() < from.getTime()) return false;
    return true;
  });
}

/** Bản ghi có hoàn thành bài giao không (nộp sau khi giao, trước hết kỳ). */
function srRecordMatchesAssignment_(r, a, to) {
  if (r.is_writing || r.course_id !== a.course_id) return false;
  if (a.test_id && !srSameId_(r.test_id, a.test_id)) return false;
  var t = r.submitted_at ? r.submitted_at.getTime() : 0;
  if (a.assigned_at && t < a.assigned_at.getTime()) return false;
  if (to && t >= to.getTime()) return false;
  return true;
}

/** Danh sách bài còn thiếu của một học sinh (hàm thuần). */
function srMissingAssignments_(studentAllRecords, scope, to) {
  return scope.filter(function (a) {
    return !studentAllRecords.some(function (r) { return srRecordMatchesAssignment_(r, a, to); });
  });
}
