/**
 * File: ClassManager.gs – danh sách lớp, nhận diện tên lớp trong dữ liệu nguồn.
 * Lớp ≠ khóa học: một lớp làm nhiều khóa, một học sinh có thể học nhiều lớp.
 */

function srLoadClasses_() {
  return srReadTable_(SR.SHEETS.CLASSES).map(srClassFromRow_).filter(function (c) { return c.class_id; });
}

function srClassFromRow_(r) {
  return {
    class_id: String(r.class_id || '').trim(),
    class_name: String(r.class_name || r.class_id || '').trim(),
    course_type: String(r.course_type || '').trim(),
    roster_mode: String(r.roster_mode || '').trim() === SR.ROSTER_MODE.SUBMISSIONS_ONLY ? SR.ROSTER_MODE.SUBMISSIONS_ONLY : SR.ROSTER_MODE.OFFICIAL,
    active: srTruthy_(r.active),
    roster_confirmed: srTruthy_(r.roster_confirmed),
    start_date: srParseDate_(r.start_date),
    end_date: srParseDate_(r.end_date),
    labels: srUnique_([String(r.class_name || '')].concat(String(r.source_labels || '').split('|'))
      .map(srNormalizeLabel_).filter(String))
  };
}

/** Hàm thuần: label lớp trong sheet nguồn → class_id (hoặc '' nếu không nhận diện được). */
function srBuildClassResolver_(classes) {
  var map = {};
  classes.forEach(function (c) {
    c.labels.concat([srNormalizeLabel_(c.class_id)]).forEach(function (l) { if (l && !map[l]) map[l] = c.class_id; });
  });
  return function (label) { return map[srNormalizeLabel_(label)] || ''; };
}

/** Lớp đang hoạt động trong kỳ [from, to). */
function srActiveClasses_(classes, from, to) {
  return classes.filter(function (c) {
    if (!c.active) return false;
    if (c.start_date && to && c.start_date.getTime() >= to.getTime()) return false;
    if (c.end_date && from && c.end_date.getTime() < from.getTime()) return false;
    return true;
  });
}

/** Gán class_id cho mọi bản ghi (hàm thuần, sửa tại chỗ). */
function srResolveRecordClasses_(records, classes) {
  var resolve = srBuildClassResolver_(classes);
  records.forEach(function (r) { r.class_id = r.fixed_class_id || resolve(r.class_label); });
  return records;
}
