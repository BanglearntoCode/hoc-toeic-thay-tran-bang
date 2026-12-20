/**
 * File: DriveManager.gs – thư mục riêng tư TRAN_BANG_REPORTS và lưu file.
 * Không bật "Anyone with the link", không đổi quyền chia sẻ. Chỉ thay thế/xóa file do CHÍNH hệ thống tạo
 * (đánh dấu trong mô tả file bằng "SR_GENERATED"); không bao giờ xóa file của người dùng.
 */

var SR_FILE_MARK = 'SR_GENERATED';

function srRootFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(SR.PROP.ROOT_FOLDER_ID);
  if (id) {
    try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {}
  }
  var cfgId = '';
  try { cfgId = srCfgStr_('REPORT_FOLDER_ID'); } catch (e) {}
  if (cfgId) {
    try { var f2 = DriveApp.getFolderById(cfgId); props.setProperty(SR.PROP.ROOT_FOLDER_ID, f2.getId()); return f2; } catch (e) {}
  }
  var it = DriveApp.getRootFolder().getFoldersByName(SR.ROOT_FOLDER_NAME);
  var folder = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(SR.ROOT_FOLDER_NAME);
  props.setProperty(SR.PROP.ROOT_FOLDER_ID, folder.getId());
  return folder;
}

/** Lấy (hoặc tạo) thư mục theo đường dẫn tương đối, ví dụ ['DAILY','2026','12','2026-12-20']. Lưu ID để tái sử dụng. */
function srFolderPath_(parts) {
  var props = PropertiesService.getScriptProperties();
  var key = SR.PROP.FOLDER_PREFIX + srShortHash_(parts.join('/'), 16);
  var cached = props.getProperty(key);
  if (cached) {
    try { var c = DriveApp.getFolderById(cached); if (!c.isTrashed()) return c; } catch (e) {}
  }
  var folder = srRootFolder_();
  parts.forEach(function (p) {
    var name = String(p);
    var it = folder.getFoldersByName(name);
    folder = it.hasNext() ? it.next() : folder.createFolder(name);
  });
  props.setProperty(key, folder.getId());
  return folder;
}

/** Thư mục lưu báo cáo; DRY_RUN → TEMP/DRY_RUN/... */
function srReportFolder_(parts) {
  return srFolderPath_(srCfgBool_('DRY_RUN') ? ['TEMP', 'DRY_RUN'].concat(parts) : parts);
}

/** Lưu blob vào thư mục; file cùng tên do hệ thống tạo trước đó được chuyển vào thùng rác (tạo lại). */
function srSaveFile_(folder, blob, description) {
  var name = blob.getName();
  var it = folder.getFilesByName(name);
  while (it.hasNext()) {
    var old = it.next();
    if (String(old.getDescription() || '').indexOf(SR_FILE_MARK) >= 0) old.setTrashed(true);
  }
  var file = srWithRetry_(function () { return folder.createFile(blob); }, 3);
  file.setDescription(SR_FILE_MARK + (description ? ' · ' + description : ''));
  return file;
}

/** Đường dẫn Drive theo loại báo cáo (PHẦN 28). */
function srDailyFolderParts_(ymd) { var p = ymd.split('-'); return ['DAILY', p[0], p[1], ymd]; }
function srWeeklyFolderParts_(ymd) { return ['WEEKLY', ymd.split('-')[0], ymd]; }
function srMonthlyFolderParts_(ym, className) { var p = ym.split('-'); return ['MONTHLY', p[0], p[1], srClassSlug_(className)]; }
function srWritingFolderParts_(submittedAt, className, studentName, taskType) {
  return ['WRITING', srFmt_(submittedAt, 'yyyy'), srFmt_(submittedAt, 'MM'), srClassSlug_(className || 'CHUA_XAC_DINH_LOP'), srSlug_(studentName, 60), 'TASK_' + (taskType || '2')];
}

/** Dọn file trung gian trong TEMP do hệ thống tạo, cũ hơn `days` ngày (không đụng DRY_RUN của tuần này). */
function srCleanupTemp_(days) {
  var cutoff = Date.now() - (days || 14) * 86400000;
  var temp = srFolderPath_(['TEMP']);
  var n = 0;
  var it = temp.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (String(f.getDescription() || '').indexOf(SR_FILE_MARK) >= 0 && f.getDateCreated().getTime() < cutoff) { f.setTrashed(true); n++; }
  }
  return n;
}
