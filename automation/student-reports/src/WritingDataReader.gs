/**
 * File: WritingDataReader.gs – đọc bài IELTS Writing từ sheet nguồn (chỉ đọc) và tra đề bài.
 * Nguồn hiện tại: tab K1–K5, dòng có "Kỹ năng" = Writing (IeltsWriting.gs). Khóa mới: thêm mapping GENERIC có "_is_writing": "TRUE".
 */

var SR_CATALOG_CACHE_ = null;

/** Tất cả bản ghi Writing hợp lệ (mọi lớp, kể cả học sinh ngoài danh sách). */
function srWritingRecords_() {
  var src = srReadSource_();
  return src.records.filter(function (r) { return r.is_writing && r.invalid_reason !== 'MISSING_NAME'; });
}

/** Danh sách đề: ưu tiên bản công khai trên website, dự phòng bản sao trong mã nguồn (SR_WRITING_CATALOG). */
function srWritingCatalog_() {
  if (SR_CATALOG_CACHE_) return SR_CATALOG_CACHE_;
  var map = {};
  function addFrom(catalog) {
    (catalog.tasks || []).forEach(function (t) {
      (t.lessons || []).forEach(function (l) {
        map[l.id] = { topic_id: l.id, task_type: t.id === 'task-1' ? '1' : '2', title: l.title, topic: l.topic, type: l.type, prompt: l.prompt, image: l.image || null };
      });
    });
  }
  addFrom(SR_WRITING_CATALOG);
  try {
    var url = srCfgStr_('WRITING_CATALOG_URL');
    if (url && /^https:\/\//.test(url)) {
      var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (res.getResponseCode() === 200) addFrom(JSON.parse(res.getContentText('UTF-8')));
    }
  } catch (e) { /* dùng bản sao */ }
  SR_CATALOG_CACHE_ = map;
  return map;
}

/** Hàm thuần: số thứ tự lần nộp của từng bài theo (học sinh, đề) khi sheet không ghi "Lần làm". */
function srAssignAttemptNumbers_(records) {
  var groups = {};
  records.slice().sort(function (a, b) { return (a.submitted_at || 0) - (b.submitted_at || 0); }).forEach(function (r) {
    var k = r.normalized_name + '|' + r.topic_id;
    groups[k] = (groups[k] || 0) + 1;
    r.attempt_number = r.attempt_no || groups[k];
  });
  return records;
}
