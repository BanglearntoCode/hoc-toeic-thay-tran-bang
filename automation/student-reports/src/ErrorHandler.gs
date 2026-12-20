/**
 * File: ErrorHandler.gs – lỗi có mã, ghi ERROR_LOG, thử lại có giới hạn (exponential backoff).
 */

function srError_(code, message) {
  var e = new Error(message);
  e.srCode = code;
  return e;
}

function srErrCode_(e) { return (e && e.srCode) || 'UNEXPECTED'; }

/** Thông điệp lỗi an toàn (cắt ngắn, không chứa nội dung bài). */
function srErrMsg_(e) { return String((e && e.message) || e || 'Lỗi không xác định').slice(0, 500); }

/** Ghi ERROR_LOG; nếu chính việc ghi lỗi thất bại thì chỉ ghi console (không ném tiếp). */
function srLogError_(where, e, context) {
  var code = srErrCode_(e), msg = srErrMsg_(e);
  console.error('[' + where + '] ' + code + ': ' + msg.slice(0, 200));
  try {
    srAppendObjects_(SR.SHEETS.ERROR_LOG, [{
      logged_at: srNowIso_(),
      where: where,
      error_code: code,
      error_message: msg,
      context: context ? String(context).slice(0, 300) : '',
      resolved: 'FALSE'
    }]);
  } catch (e2) {
    console.error('ERROR_LOG write failed');
  }
}

/** Các lỗi tạm thời đáng thử lại (mạng, quota theo phút, dịch vụ Google bận). */
function srIsTransient_(e) {
  var m = String((e && e.message) || '');
  return /timed out|timeout|Service invoked too many times|Rate Limit|try again|temporarily|Internal error|Service error|Address unavailable|503|500|429/i.test(m);
}

/** Gọi fn, thử lại tối đa `tries` lần khi lỗi tạm thời, chờ 1s, 2s, 4s… */
function srWithRetry_(fn, tries) {
  var n = tries || 3, wait = 1000;
  for (var i = 1; ; i++) {
    try {
      return fn();
    } catch (e) {
      if (i >= n || !srIsTransient_(e)) throw e;
      Utilities.sleep(wait);
      wait *= 2;
    }
  }
}

/** Thời điểm thử lại tiếp theo cho tác vụ trong hàng đợi: 2, 4, 8, … phút (tối đa 60). */
function srNextRetryAt_(retryCount) {
  var minutes = Math.min(60, Math.pow(2, Math.max(1, retryCount)));
  return new Date(Date.now() + minutes * 60000);
}
