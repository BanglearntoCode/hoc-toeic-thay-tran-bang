/**
 * File: WritingDocxGenerator.gs – tạo file Word .docx (OOXML) chỉnh sửa được, KHÔNG cần Google Docs.
 * Dựng XML bằng hàm thuần (srBuildDocxParts_) rồi nén bằng Utilities.zip.
 *
 * Định dạng: A4; Times New Roman; nội dung 13pt; bảng 11pt; giãn dòng 1.3; tiêu đề chính 16pt đậm; tiêu đề mục 14pt đậm;
 * màu navy; số trang ở chân trang; bảng Word thật, lặp hàng tiêu đề khi sang trang; mục II đặt trên trang A4 NGANG.
 * File có ĐÚNG 4 phần chính: I. Bài viết gốc · II. Bảng chữa từng câu (3 cột) · III. Bài tham khảo (ghép từ cột 3) · IV. Đánh giá 4 tiêu chí.
 */

var SR_DOCX = {
  NAVY: '1F3864', RED: 'C00000', GREY: '595959', HEADER_FILL: '1F3864', LIGHT_FILL: 'EAF1FB',
  FONT: 'Times New Roman', BODY_SZ: 26, TABLE_SZ: 22, TITLE_SZ: 32, HEADING_SZ: 28, LINE: 312,
  PORTRAIT: { w: 11906, h: 16838 }, MARGIN: 1134,
  PART_TITLES: [
    'I. BÀI VIẾT GỐC CỦA HỌC SINH – ORIGINAL ESSAY',
    'II. BẢNG CHỮA BÀI CHI TIẾT TỪNG CÂU – SENTENCE-BY-SENTENCE CORRECTION',
    'III. BÀI VIẾT THAM KHẢO SAU KHI CHỮA – REVISED MODEL ESSAY',
    'IV. ĐÁNH GIÁ CHI TIẾT THEO 4 TIÊU CHÍ – IELTS WRITING BAND ASSESSMENT'
  ],
  COL_HEADERS: ['CÂU GỐC CỦA HỌC SINH\nORIGINAL SENTENCE', 'NHẬN XÉT – ĐÁNH GIÁ – CHỮA LỖI\nFEEDBACK AND CORRECTION', 'CÂU MẪU THAY THẾ\nSUGGESTED SENTENCE'],
  VERDICT: { MUST_FIX: 'Lỗi cần sửa', IMPROVE: 'Gợi ý cải thiện', CORRECT: 'Câu đúng – có thể giữ nguyên' }
};

/** Escape XML + bỏ ký tự điều khiển không hợp lệ trong XML (tab, xuống dòng xử lý riêng). */
function srX_(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function srRun_(text, o) {
  o = o || {};
  var rpr = '';
  if (o.bold) rpr += '<w:b/><w:bCs/>';
  if (o.italic) rpr += '<w:i/><w:iCs/>';
  if (o.color) rpr += '<w:color w:val="' + o.color + '"/>';
  if (o.sz) rpr += '<w:sz w:val="' + o.sz + '"/><w:szCs w:val="' + o.sz + '"/>';
  // Tab giữ nguyên dạng tab (bài gốc phải giữ nguyên 100%).
  var parts = String(text).split('\t');
  return parts.map(function (p, i) {
    return (i ? '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:tab/></w:r>' : '') +
      (p.length ? '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + srX_(p) + '</w:t></w:r>' : '');
  }).join('');
}

function srPara_(runs, o) {
  o = o || {};
  var ppr = '';
  if (o.style) ppr += '<w:pStyle w:val="' + o.style + '"/>';
  if (o.keepNext) ppr += '<w:keepNext/>';
  // Thứ tự phần tử theo schema OOXML: spacing trước jc, sectPr cuối cùng.
  if (o.after !== undefined || o.before !== undefined) ppr += '<w:spacing' + (o.before !== undefined ? ' w:before="' + o.before + '"' : '') + (o.after !== undefined ? ' w:after="' + o.after + '"' : '') + '/>';
  if (o.align) ppr += '<w:jc w:val="' + o.align + '"/>';
  if (o.sectPr) ppr += o.sectPr;
  return '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + (runs || '') + '</w:p>';
}

function srTextParas_(text, runOpts, paraOpts) {
  return String(text || '').split('\n').map(function (line) { return srPara_(srRun_(line, runOpts), paraOpts); }).join('');
}

function srSectPr_(landscape, last) {
  var w = landscape ? SR_DOCX.PORTRAIT.h : SR_DOCX.PORTRAIT.w, h = landscape ? SR_DOCX.PORTRAIT.w : SR_DOCX.PORTRAIT.h;
  var m = SR_DOCX.MARGIN;
  return '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader1"/><w:footerReference w:type="default" r:id="rIdFooter1"/>' +
    (last ? '' : '<w:type w:val="nextPage"/>') +
    '<w:pgSz w:w="' + w + '" w:h="' + h + '"' + (landscape ? ' w:orient="landscape"' : '') + '/>' +
    '<w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';
}

function srCell_(content, widthTw, o) {
  o = o || {};
  var tcpr = '<w:tcW w:w="' + widthTw + '" w:type="dxa"/>' + (o.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>' : '') + '<w:tcMar><w:top w:w="60" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/></w:tcMar>';
  return '<w:tc><w:tcPr>' + tcpr + '</w:tcPr>' + (content || srPara_('', { style: 'TableText' })) + '</w:tc>';
}

/** Bảng Word: widths (twips), header (mảng chuỗi hoặc null), rows (mảng mảng nội dung XML đoạn văn). */
function srTable_(widths, header, rows) {
  var total = widths.reduce(function (s, x) { return s + x; }, 0);
  var x = '<w:tbl><w:tblPr><w:tblW w:w="' + total + '" w:type="dxa"/>' +
    '<w:tblBorders><w:top w:val="single" w:sz="6" w:color="9DB7D5"/><w:left w:val="single" w:sz="6" w:color="9DB7D5"/><w:bottom w:val="single" w:sz="6" w:color="9DB7D5"/>' +
    '<w:right w:val="single" w:sz="6" w:color="9DB7D5"/><w:insideH w:val="single" w:sz="4" w:color="9DB7D5"/><w:insideV w:val="single" w:sz="4" w:color="9DB7D5"/></w:tblBorders><w:tblLayout w:type="fixed"/>' +
    '<w:tblCellMar><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' +
    widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>';
  if (header) {
    x += '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' + header.map(function (h, i) {
      return srCell_(srTextParas_(h, { bold: true, color: 'FFFFFF', sz: SR_DOCX.TABLE_SZ }, { style: 'TableText', align: 'center' }), widths[i], { fill: SR_DOCX.HEADER_FILL });
    }).join('') + '</w:tr>';
  }
  rows.forEach(function (r) {
    x += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + r.map(function (c, i) { return srCell_(c.xml !== undefined ? c.xml : c, widths[i], c.fill ? { fill: c.fill } : null); }).join('') + '</w:tr>';
  });
  return x + '</w:tbl>' + srPara_('', { after: 60 });
}

/** Cột 1: câu gốc nguyên văn, cụm sai tô đỏ đậm (không sửa chữ). */
function srOriginalRuns_(sentence, spans) {
  var s = String(sentence), marks = [];
  (spans || []).forEach(function (sp) {
    var from = 0, i;
    while ((i = s.indexOf(sp, from)) >= 0) { marks.push([i, i + sp.length]); from = i + sp.length; }
  });
  marks.sort(function (a, b) { return a[0] - b[0]; });
  var merged = [];
  marks.forEach(function (m) { if (merged.length && m[0] <= merged[merged.length - 1][1]) merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], m[1]); else merged.push(m.slice()); });
  var runs = '', pos = 0, base = { sz: SR_DOCX.TABLE_SZ };
  merged.forEach(function (m) {
    if (m[0] > pos) runs += srRun_(s.slice(pos, m[0]), base);
    runs += srRun_(s.slice(m[0], m[1]), { sz: SR_DOCX.TABLE_SZ, bold: true, color: SR_DOCX.RED });
    pos = m[1];
  });
  if (pos < s.length) runs += srRun_(s.slice(pos), base);
  return runs;
}

/**
 * Dựng các phần của file DOCX (hàm thuần). d = {
 *   student_name, class_name, submitted_text, attempt, topic, topic_title, task_type, topic_id, word_count, prompt, essay (nguyên văn),
 *   rows (đã kiểm tra), revised [{paragraph_id, text}], assessment, overall_raw, overall_estimated, general_comment_vi, level_estimate }
 */
function srBuildDocxParts_(d) {
  var task = d.task_type === '1' ? '1' : '2';
  var landW = SR_DOCX.PORTRAIT.h - 2 * SR_DOCX.MARGIN, portW = SR_DOCX.PORTRAIT.w - 2 * SR_DOCX.MARGIN;
  var b = '';
  b += srPara_(srRun_(SR.BRAND, { bold: true, color: SR_DOCX.NAVY, sz: 24 }), { align: 'center', after: 60 });
  b += srPara_(srRun_('IELTS WRITING TASK ' + task + ' – DETAILED FEEDBACK'), { style: 'Title', align: 'center' });
  var info = [['Họ và tên', d.student_name], ['Lớp', d.class_name || 'Chưa xác định'], ['Ngày nộp', d.submitted_text], ['Lần nộp', 'Lần ' + d.attempt],
    ['Chủ đề', d.topic_title + (d.topic ? ' (' + d.topic + ')' : '')], ['Task', 'Writing Task ' + task], ['Mã đề', d.topic_id],
    ['Số lượng từ', String(d.word_count)], ['Overall Band Score ước tính', d.overall_estimated === null ? 'Chưa đủ dữ liệu để chấm' : d.overall_estimated.toFixed(1)]];
  b += srTable_([Math.round(portW * 0.35), portW - Math.round(portW * 0.35)], null, info.map(function (r) {
    return [{ xml: srPara_(srRun_(r[0], { bold: true, color: SR_DOCX.NAVY, sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' }), fill: SR_DOCX.LIGHT_FILL },
      srPara_(srRun_(r[1], { sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' })];
  }));
  b += srPara_(srRun_('Đề bài (Question)', { bold: true, color: SR_DOCX.NAVY }), { keepNext: true });
  b += srTextParas_(d.prompt || '(Không tìm thấy đề bài)', { italic: true }, {});

  // I. Bài gốc – sao chép nguyên văn từng dòng, giữ cả dòng trống.
  b += srPara_(srRun_(SR_DOCX.PART_TITLES[0]), { style: 'Heading1', keepNext: true });
  b += srPara_(srRun_('Số lượng từ thực tế: ' + d.word_count + ' từ. Bài viết được giữ nguyên 100% (kể cả lỗi chính tả, dấu câu, cách xuống dòng).', { italic: true, color: SR_DOCX.GREY, sz: 22 }), {});
  var lines = String(d.essay).replace(/\r\n?/g, '\n').split('\n');
  lines.forEach(function (line, i) {
    var last = i === lines.length - 1;
    b += srPara_(srRun_(line), last ? { sectPr: srSectPr_(false, false) } : {});
  });

  // II. Bảng chữa từng câu (trang ngang), chia theo đoạn, mỗi bảng đúng 3 cột 30/40/30.
  b += srPara_(srRun_(SR_DOCX.PART_TITLES[1]), { style: 'Heading1', keepNext: true });
  b += srPara_(srRun_('Màu đỏ đậm ở cột 1: từ/cụm từ cần sửa. Nhãn đầu cột 2: [Lỗi cần sửa] · [Gợi ý cải thiện] · [Câu đúng – có thể giữ nguyên].', { italic: true, color: SR_DOCX.GREY, sz: 22 }), {});
  var w = [Math.round(landW * 0.3), Math.round(landW * 0.4)];
  w.push(landW - w[0] - w[1]);
  var groups = [];
  d.rows.forEach(function (r) {
    var g = groups[groups.length - 1];
    if (!g || g.id !== r.paragraph_id) groups.push(g = { id: r.paragraph_id, label: r.paragraph_label, rows: [] });
    g.rows.push(r);
  });
  groups.forEach(function (g, gi) {
    b += srPara_(srRun_(g.label, { bold: true, color: SR_DOCX.NAVY }), { keepNext: true, before: gi ? 120 : 0, after: 60 });
    b += srTable_(w, SR_DOCX.COL_HEADERS, g.rows.map(function (r) {
      var c1 = r.is_added_sentence ? srPara_(srRun_(SR_ADDED_SENTENCE_LABEL, { italic: true, color: SR_DOCX.GREY, sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' })
        : srPara_(srOriginalRuns_(r.original_sentence, r.error_spans), { style: 'TableText' });
      var label = '[' + (SR_DOCX.VERDICT[r.verdict] || r.verdict) + ']';
      var c2 = srPara_(srRun_(label, { bold: true, color: r.verdict === 'MUST_FIX' ? SR_DOCX.RED : SR_DOCX.NAVY, sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' }) +
        srTextParas_(r.feedback_vi, { sz: SR_DOCX.TABLE_SZ }, { style: 'TableText' });
      var c3 = srTextParas_(r.suggested_sentence, { sz: SR_DOCX.TABLE_SZ }, { style: 'TableText' });
      return [c1, c2, c3];
    }));
  });
  b += srPara_('', { sectPr: srSectPr_(true, false) });

  // III. Bài tham khảo = ghép cột 3.
  b += srPara_(srRun_(SR_DOCX.PART_TITLES[2]), { style: 'Heading1', keepNext: true });
  b += srPara_(srRun_('Bài tham khảo được ghép trực tiếp từ toàn bộ câu ở cột 3 của mục II, theo đúng thứ tự và cách chia đoạn.', { italic: true, color: SR_DOCX.GREY, sz: 22 }), {});
  d.revised.forEach(function (p) { b += srPara_(srRun_(p.text), { align: 'both' }); });

  // IV. Đánh giá 4 tiêu chí (chấm trên bài gốc).
  b += srPara_(srRun_(SR_DOCX.PART_TITLES[3]), { style: 'Heading1', keepNext: true });
  b += srPara_(srRun_('Điểm được đánh giá trên BÀI VIẾT GỐC của học sinh (không dựa trên bài đã chữa), theo IELTS Writing Band Descriptors.', { italic: true, color: SR_DOCX.GREY, sz: 22 }), {});
  var names = task === '1'
    ? { task_response_or_achievement: 'Task Achievement (TA)' } : { task_response_or_achievement: 'Task Response (TR)' };
  names.coherence_and_cohesion = 'Coherence and Cohesion (CC)';
  names.lexical_resource = 'Lexical Resource (LR)';
  names.grammatical_range_and_accuracy = 'Grammatical Range and Accuracy (GRA)';
  SR_CRITERIA.forEach(function (k, i) {
    var c = d.assessment[k];
    b += srPara_(srRun_((i + 1) + '. ' + names[k] + ' – Band ' + c.score.toFixed(1), { bold: true, color: SR_DOCX.NAVY }), { keepNext: true, before: 120 });
    b += srLabeled_('Nhận xét tổng quan', [c.overview_vi]);
    b += srLabeled_('Điểm mạnh', c.strengths);
    b += srLabeled_('Điểm còn hạn chế', c.weaknesses);
    b += srLabeled_('Dẫn chứng từ bài gốc', c.evidence.map(function (e) { return '“' + (typeof e === 'string' ? e : e.quote) + '”' + (e && e.comment_vi ? ' – ' + e.comment_vi : ''); }));
    b += srLabeled_('Vì sao đạt mức điểm này', [c.reason_vi]);
    b += srLabeled_('Việc cần làm để cải thiện', c.improvement_suggestions);
    if (c.correction_examples && c.correction_examples.length) b += srLabeled_('Ví dụ sửa lỗi', c.correction_examples);
  });
  b += srPara_(srRun_('Bảng tổng hợp', { bold: true, color: SR_DOCX.NAVY }), { keepNext: true, before: 160 });
  var sw = [Math.round(portW * 0.38), Math.round(portW * 0.14)];
  sw.push(portW - sw[0] - sw[1]);
  var sumRows = SR_CRITERIA.map(function (k) {
    var c = d.assessment[k];
    return [srPara_(srRun_(names[k], { sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' }), srPara_(srRun_(c.score.toFixed(1), { bold: true, sz: SR_DOCX.TABLE_SZ }), { style: 'TableText', align: 'center' }),
      srPara_(srRun_(c.short_comment_vi || c.overview_vi, { sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' })];
  });
  sumRows.push([{ xml: srPara_(srRun_('OVERALL BAND SCORE', { bold: true, sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' }), fill: SR_DOCX.LIGHT_FILL },
    { xml: srPara_(srRun_(d.overall_estimated.toFixed(1), { bold: true, color: SR_DOCX.NAVY, sz: SR_DOCX.TABLE_SZ }), { style: 'TableText', align: 'center' }), fill: SR_DOCX.LIGHT_FILL },
    { xml: srPara_(srRun_('Trung bình 4 tiêu chí = ' + d.overall_raw.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '; làm tròn đến 0.5 gần nhất (x.25 → x.5; x.75 → x+1).', { sz: SR_DOCX.TABLE_SZ }), { style: 'TableText' }), fill: SR_DOCX.LIGHT_FILL }]);
  // Giữ tiêu đề + cả bảng tổng hợp trên cùng một trang (keepNext cho mọi đoạn trong bảng).
  b += srTable_(sw, ['Tiêu chí', 'Band điểm', 'Nhận xét ngắn'], sumRows).split('<w:pStyle w:val="TableText"/>').join('<w:pStyle w:val="TableText"/><w:keepNext/>');
  if (d.general_comment_vi) b += srPara_(srRun_('Lời nhắn của thầy: ', { bold: true, color: SR_DOCX.NAVY }) + srRun_(d.general_comment_vi), {});
  b += srPara_(srRun_(SR.WRITING_SCORE_NOTE + ' Đây là điểm của bài Task ' + task + ' đang xét, không phải điểm IELTS Writing chính thức của cả kỹ năng.', { italic: true, color: SR_DOCX.GREY, sz: 22 }), {});

  var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  var parts = {};
  parts['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
    '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
    '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
  parts['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>';
  parts['word/_rels/document.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
    '<Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
    '<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>';
  parts['word/document.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + W + '><w:body>' + b + srSectPr_(false, true) + '</w:body></w:document>';
  var rf = '<w:rFonts w:ascii="' + SR_DOCX.FONT + '" w:hAnsi="' + SR_DOCX.FONT + '" w:cs="' + SR_DOCX.FONT + '" w:eastAsia="' + SR_DOCX.FONT + '"/>';
  parts['word/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + W + '>' +
    '<w:docDefaults><w:rPrDefault><w:rPr>' + rf + '<w:sz w:val="' + SR_DOCX.BODY_SZ + '"/><w:szCs w:val="' + SR_DOCX.BODY_SZ + '"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="' + SR_DOCX.LINE + '" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="160"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="' + SR_DOCX.NAVY + '"/><w:sz w:val="' + SR_DOCX.TITLE_SZ + '"/><w:szCs w:val="' + SR_DOCX.TITLE_SZ + '"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="' + SR_DOCX.NAVY + '"/><w:sz w:val="' + SR_DOCX.HEADING_SZ + '"/><w:szCs w:val="' + SR_DOCX.HEADING_SZ + '"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="40" w:line="' + SR_DOCX.LINE + '" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="' + SR_DOCX.TABLE_SZ + '"/><w:szCs w:val="' + SR_DOCX.TABLE_SZ + '"/></w:rPr></w:style>' +
    '</w:styles>';
  parts['word/settings.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ' + W + '><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';
  parts['word/header1.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ' + W + '>' +
    srPara_(srRun_(SR.BRAND + ' · IELTS Writing Feedback', { color: SR_DOCX.NAVY, sz: 18 }), { align: 'right', after: 0 }) + '</w:hdr>';
  parts['word/footer1.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ' + W + '><w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr>' +
    srRun_('Trang ', { sz: 18, color: SR_DOCX.GREY }) + '<w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>' +
    srRun_(' / ', { sz: 18, color: SR_DOCX.GREY }) + '<w:fldSimple w:instr=" NUMPAGES "><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
  var nowIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  parts['docProps/core.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:title>IELTS Writing Task ' + task + ' – Detailed Feedback</dc:title><dc:creator>' + srX_(SR.BRAND) + '</dc:creator>' +
    '<dcterms:created xsi:type="dcterms:W3CDTF">' + nowIso + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + nowIso + '</dcterms:modified></cp:coreProperties>';
  parts['docProps/app.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>' + srX_(SR.SYSTEM_NAME) + '</Application></Properties>';
  return parts;
}

function srLabeled_(label, items) {
  var list = (items || []).filter(function (x) { return String(x || '').trim(); });
  if (!list.length) return '';
  var x = srPara_(srRun_(label + ':', { bold: true }), { keepNext: true, after: 40 });
  list.forEach(function (it) { x += srPara_(srRun_('• ' + it), { after: 40 }); });
  return x;
}

/** Kiểm tra file trước khi lưu (hàm thuần): đủ 4 phần, bảng mục II đúng 3 cột, mục III khớp cột 3, bài gốc nguyên văn. */
function srValidateDocxParts_(parts, d) {
  var errors = [];
  var xml = parts['word/document.xml'] || '';
  SR_DOCX.PART_TITLES.forEach(function (t) { if (xml.indexOf(srX_(t)) < 0) errors.push('Thiếu phần: ' + t); });
  var countParts = SR_DOCX.PART_TITLES.filter(function (t) { return xml.split(srX_(t)).length - 1 === 1; }).length;
  if (countParts !== 4) errors.push('File phải có đúng 4 phần chính.');
  var i2 = xml.indexOf(srX_(SR_DOCX.PART_TITLES[1])), i3 = xml.indexOf(srX_(SR_DOCX.PART_TITLES[2]));
  var sec2 = xml.slice(i2, i3);
  var tables = sec2.split('<w:tbl>').slice(1);
  if (!tables.length) errors.push('Mục II không có bảng.');
  tables.forEach(function (t, i) {
    var grid = (t.split('</w:tblGrid>')[0].match(/<w:gridCol /g) || []).length;
    if (grid !== 3) errors.push('Bảng ' + (i + 1) + ' của mục II có ' + grid + ' cột (phải đúng 3).');
    t.split('<w:tr>').slice(1).forEach(function (row) { var n = (row.match(/<w:tc>/g) || []).length; if (n !== 3) errors.push('Một hàng của bảng mục II có ' + n + ' ô.'); });
  });
  if (!srRevisedMatchesColumn3_(d.revised, d.rows)) errors.push('Mục III không khớp ghép cột 3.');
  String(d.essay).replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
    if (line.trim() && xml.indexOf(srX_(line.split('\t')[0])) < 0) errors.push('Bài gốc không được sao chép nguyên văn (dòng: "' + line.slice(0, 30) + '…").');
  });
  if (d.overall_estimated === null || d.overall_estimated === undefined) errors.push('Thiếu Overall band.');
  return errors;
}

/** Nén thành Blob .docx (Apps Script). */
function srZipDocx_(parts, fileName) {
  var blobs = Object.keys(parts).map(function (p) { return Utilities.newBlob(parts[p], 'application/xml', p); });
  var zip = Utilities.zip(blobs, fileName);
  return zip.setContentType('application/vnd.openxmlformats-officedocument.wordprocessingml.document').setName(fileName);
}

/** Tên file: [LOP]_[HO_TEN]_Writing_Task_[TASK]_[TOPIC]_[DATE]_Lan_[ATTEMPT][_ID].docx */
function srWritingFileName_(className, studentName, taskType, topicTitle, ymd, attempt, shortId) {
  return srClassSlug_(className || 'CHUA_XAC_DINH_LOP') + '_' + srSlug_(studentName, 50) + '_Writing_Task_' + (taskType || '2') + '_' +
    srSlug_(topicTitle, 40) + '_' + ymd + '_Lan_' + srPad2_(Number(attempt) || 1) + (shortId ? '_' + shortId : '') + '.docx';
}
