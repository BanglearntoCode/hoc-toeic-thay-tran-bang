/**
 * File: ChartGenerator.gs – biểu đồ bằng HTML/CSS thuần (không cần dịch vụ ngoài, in được trong PDF).
 * Mỗi biểu đồ có nhãn, giá trị bằng chữ và chú thích; không chỉ dựa vào màu.
 */

/** Biểu đồ cột ngang. items: [{ label, value (0–100 hoặc null), value2 (tùy chọn) }]. */
function srBarChartHtml_(title, items, opts) {
  opts = opts || {};
  var legend1 = opts.legend1 || 'Kỳ này', legend2 = opts.legend2 || 'Kỳ trước';
  var two = items.some(function (it) { return it.value2 !== undefined; });
  var h = '<div class="chart"><div class="chart-title">' + srEsc_(title) + '</div>';
  if (!items.length) return h + '<div class="muted">Chưa có dữ liệu để vẽ biểu đồ.</div></div>';
  h += '<table class="chart-table">';
  items.forEach(function (it) {
    h += '<tr><td class="chart-label">' + srEsc_(it.label) + '</td><td class="chart-bars">';
    h += srBar_(it.value, '#2E75B6', two ? legend1 : '');
    if (two) h += srBar_(it.value2, '#9DB7D5', legend2);
    h += '</td></tr>';
  });
  h += '</table>';
  if (two) {
    h += '<div class="chart-legend"><span class="sw" style="background:#2E75B6"></span> ' + srEsc_(legend1) +
      ' &nbsp; <span class="sw" style="background:#9DB7D5"></span> ' + srEsc_(legend2) + '</div>';
  }
  h += '<div class="chart-note">Đơn vị: tỷ lệ đúng (%). "–" = không có dữ liệu.</div></div>';
  return h;
}

function srBar_(value, color, legend) {
  // Dùng bảng lồng nhau thay vì CSS flex/inline-block để bộ chuyển HTML→PDF của Google hiển thị đúng.
  var ok = value !== null && value !== undefined && isFinite(value);
  var w = ok ? Math.max(1, Math.min(100, Math.round(value))) : 0;
  var track = '<table class="bar-track" cellspacing="0" cellpadding="0"><tr>' +
    (w > 0 ? '<td style="width:' + w + '%;background:' + color + '">&nbsp;</td>' : '') +
    (w < 100 ? '<td style="width:' + (100 - w) + '%;background:#EEF2F7">&nbsp;</td>' : '') + '</tr></table>';
  return '<table class="bar-row" cellspacing="0" cellpadding="0"><tr>' +
    (legend ? '<td class="bar-leg">' + srEsc_(legend) + '</td>' : '') +
    '<td class="bar-cell">' + track + '</td><td class="bar-val">' + srPctText_(ok ? value : null) + '</td></tr></table>';
}
