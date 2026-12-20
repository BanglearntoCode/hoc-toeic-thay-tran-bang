/**
 * File: WritingValidator.gs – tách câu bài viết gốc và kiểm tra chất lượng kết quả chữa bài (HÀM THUẦN).
 *
 * Nguyên tắc:
 *  - Bài gốc KHÔNG BAO GIỜ lấy từ AI: luôn lấy từ sheet nguồn. AI chỉ trả nhận xét + câu mẫu theo sentence_id do code cấp.
 *  - Mục III được CODE ghép từ cột 3 (suggested_sentence) theo thứ tự và paragraph_id; không gọi AI viết lại.
 *  - Band từng tiêu chí do AI chấm trên BÀI GỐC; Overall do CODE tính: trung bình 4 tiêu chí, làm tròn tới 0.5 gần nhất
 *    (x.25 → x.5; x.75 → x+1) – quy ước nội bộ, ghi trong docs/WRITING_AUTOMATION_SETUP.md.
 *  - Không có kết quả AI hợp lệ → không có band (không tự tạo band bằng thuật toán đếm lỗi).
 */

var SR_ADDED_SENTENCE_LABEL = '[Bổ sung – bài gốc chưa có câu này]';
var SR_ABBREVIATIONS = ['e.g.', 'i.e.', 'etc.', 'mr.', 'mrs.', 'ms.', 'dr.', 'vs.', 'u.s.', 'u.k.', 'a.m.', 'p.m.', 'no.'];

function srNormSpace_(s) { return String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim(); }

/** Đếm từ – cùng thuật toán với website (ielts/writing/js/words.mjs và IeltsWriting.gs). */
function srCountWords_(text) {
  var s = String(text || '');
  if (s.normalize) s = s.normalize('NFC');
  s = s.trim();
  if (!s) return 0;
  var parts = s.split(/\s+/), n = 0;
  for (var i = 0; i < parts.length; i++) if (/[\p{L}\p{N}]/u.test(parts[i])) n++;
  return n;
}

/** Nhãn đoạn theo vị trí. */
function srParagraphLabel_(index, count) {
  if (count === 1) return { id: 'PARAGRAPH_1', label: 'Paragraph 1 (bài viết một đoạn)' };
  if (index === 0) return { id: 'INTRODUCTION', label: 'Introduction' };
  if (count >= 3 && index === count - 1) return { id: 'CONCLUSION', label: 'Conclusion' };
  return { id: 'BODY_' + index, label: 'Body Paragraph ' + index };
}

/**
 * Tách bài viết thành đoạn và câu, GIỮ NGUYÊN văn bản từng câu (chỉ bỏ khoảng trắng đầu/cuối câu).
 * Mỗi dòng không trống = một đoạn (học sinh thường xuống dòng một lần giữa các đoạn).
 */
function srSegmentEssay_(essay) {
  var text = String(essay || '').replace(/\r\n?/g, '\n');
  var paras = text.split(/\n+/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length > 0; });
  var out = [];
  paras.forEach(function (p, pi) {
    var lab = srParagraphLabel_(pi, paras.length);
    var sentences = srSplitSentences_(p);
    sentences.forEach(function (s, si) {
      out.push({ sentence_id: 'P' + (pi + 1) + 'S' + (si + 1), paragraph_id: lab.id, paragraph_label: lab.label, paragraph_index: pi + 1, original_sentence: s });
    });
  });
  return out;
}

function srSplitSentences_(p) {
  var res = [], start = 0;
  var re = /[.!?]+["'”’)]*(\s+|$)/g, m;
  while ((m = re.exec(p)) !== null) {
    var end = m.index + m[0].length;
    var candidate = p.slice(start, m.index + m[0].replace(/\s+$/, '').length);
    var lastWord = (candidate.split(/\s+/).pop() || '').toLowerCase();
    var isAbbrev = SR_ABBREVIATIONS.indexOf(lastWord) >= 0 || /^[a-z]\.$/i.test(lastWord);
    if (!isAbbrev || end >= p.length) {
      if (candidate.trim()) res.push(candidate.trim());
      start = end;
    }
    if (m[0].length === 0) re.lastIndex++;
  }
  if (start < p.length && p.slice(start).trim()) res.push(p.slice(start).trim());
  return res;
}

/** Overall = trung bình 4 tiêu chí, làm tròn tới 0.5 gần nhất (hòa → làm tròn lên). */
function srRoundBand_(raw) { return Math.floor(raw * 2 + 0.5) / 2; }

function srIsBand_(v) { return typeof v === 'number' && v >= 0 && v <= 9 && Math.round(v * 2) === v * 2; }

/** Có chữ tiếng Việt có dấu không (kiểm tra nhận xét viết bằng tiếng Việt). */
function srHasVietnamese_(s) { return /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i.test(String(s || '')); }

var SR_CRITERIA = ['task_response_or_achievement', 'coherence_and_cohesion', 'lexical_resource', 'grammatical_range_and_accuracy'];

/**
 * Kiểm tra kết quả chữa bài. request: { request_id, topic_id, task_type, sentences[] }, essay: bài gốc từ sheet.
 * Trả về { ok, errors[], warnings[], rows[], revised[], assessment, overall_raw, overall_estimated }.
 */
function srValidateWritingFeedback_(fb, request, essay, kbIds) {
  var errors = [], warnings = [];
  if (!fb || typeof fb !== 'object') return { ok: false, errors: ['Kết quả không phải JSON object.'], warnings: [] };
  if (fb.schema !== 'writing_feedback_v1') errors.push('schema phải là writing_feedback_v1.');
  if (fb.request_id !== request.request_id) errors.push('request_id không khớp yêu cầu.');
  if (String(fb.topic_id || '') !== String(request.topic_id || '')) errors.push('topic_id không khớp đề bài.');
  if (fb.assessed_on !== 'ORIGINAL_ESSAY') errors.push('assessed_on phải là ORIGINAL_ESSAY (điểm chấm trên bài gốc).');

  // (1)(3) Mọi câu gốc có mặt đúng thứ tự, nguyên văn.
  var expected = srSegmentEssay_(essay);
  var reqIds = request.sentences.map(function (s) { return s.sentence_id; });
  if (srNormSpace_(expected.map(function (s) { return s.original_sentence; }).join(' ')) !== srNormSpace_(request.sentences.map(function (s) { return s.original_sentence; }).join(' '))) {
    errors.push('Bài gốc trong sheet đã thay đổi so với lúc gửi chữa – cần gửi lại.');
  }
  var rows = Array.isArray(fb.sentences) ? fb.sentences : [];
  var seen = {}, order = [], added = 0;
  var byId = {};
  request.sentences.forEach(function (s) { byId[s.sentence_id] = s; });
  var out = [];
  rows.forEach(function (r, i) {
    if (!r || typeof r !== 'object') { errors.push('Dòng ' + (i + 1) + ' không hợp lệ.'); return; }
    var isAdded = r.is_added_sentence === true;
    var feedback = String(r.feedback_vi || '').trim(), suggested = String(r.suggested_sentence || '').trim();
    if (isAdded) {
      added++;
      if (!byId[r.after_sentence_id] && r.after_sentence_id !== 'START') errors.push('Câu bổ sung ' + (i + 1) + ' thiếu after_sentence_id hợp lệ.');
    } else {
      var src = byId[r.sentence_id];
      if (!src) { errors.push('sentence_id lạ: ' + String(r.sentence_id).slice(0, 20)); return; }
      if (seen[r.sentence_id]) { errors.push('Câu ' + r.sentence_id + ' xuất hiện hai lần.'); return; }
      seen[r.sentence_id] = true;
      order.push(r.sentence_id);
      if (srNormSpace_(r.original_sentence) !== srNormSpace_(src.original_sentence)) errors.push('Câu ' + r.sentence_id + ': original_sentence bị thay đổi so với bài gốc.');
      (Array.isArray(r.error_spans) ? r.error_spans : []).forEach(function (sp) {
        if (String(src.original_sentence).indexOf(String(sp)) < 0) warnings.push('Câu ' + r.sentence_id + ': cụm lỗi "' + String(sp).slice(0, 40) + '" không có trong câu gốc (bỏ tô đỏ).');
      });
    }
    // (5)(6)
    if (!feedback || !srHasVietnamese_(feedback)) errors.push('Câu ' + (r.sentence_id || 'bổ sung ' + (i + 1)) + ': thiếu nhận xét tiếng Việt.');
    if (!suggested) errors.push('Câu ' + (r.sentence_id || 'bổ sung ' + (i + 1)) + ': thiếu câu mẫu thay thế.');
    if (['MUST_FIX', 'IMPROVE', 'CORRECT'].indexOf(r.verdict) < 0) errors.push('Câu ' + (r.sentence_id || 'bổ sung') + ': verdict phải là MUST_FIX, IMPROVE hoặc CORRECT.');
    var structs = Array.isArray(r.course_structures_used) ? r.course_structures_used : [];
    structs.forEach(function (id) { if (kbIds && kbIds.indexOf(id) < 0) warnings.push('Cấu trúc ' + String(id).slice(0, 30) + ' không có trong writing_knowledge_base (bỏ qua nhãn).'); });
    var src2 = isAdded ? null : byId[r.sentence_id];
    out.push({
      sentence_id: isAdded ? 'ADD' + added : r.sentence_id, paragraph_id: isAdded ? (byId[r.after_sentence_id] || request.sentences[0]).paragraph_id : src2.paragraph_id,
      paragraph_label: isAdded ? (byId[r.after_sentence_id] || request.sentences[0]).paragraph_label : src2.paragraph_label,
      original_sentence: isAdded ? SR_ADDED_SENTENCE_LABEL : src2.original_sentence, feedback_vi: feedback, suggested_sentence: suggested,
      error_types: Array.isArray(r.error_types) ? r.error_types.slice(0, 12).map(String) : [], verdict: r.verdict,
      course_structures_used: structs.filter(function (id) { return !kbIds || kbIds.indexOf(id) >= 0; }),
      error_spans: isAdded ? [] : (Array.isArray(r.error_spans) ? r.error_spans.map(String).filter(function (sp) { return sp && src2.original_sentence.indexOf(sp) >= 0; }) : []),
      is_added_sentence: isAdded, after_sentence_id: isAdded ? r.after_sentence_id : null
    });
  });
  var missing = reqIds.filter(function (id) { return !seen[id]; });
  if (missing.length) errors.push('Thiếu nhận xét cho ' + missing.length + ' câu: ' + missing.slice(0, 8).join(', '));
  if (order.join(',') !== reqIds.filter(function (id) { return seen[id]; }).join(',')) errors.push('Thứ tự câu không đúng trình tự bài gốc.');
  if (added > 3) errors.push('Bổ sung quá nhiều câu (' + added + '): không được viết thay bài của học sinh.');

  // (7)(8)(9) Tự kiểm tra của AI (bước validator).
  var qc = fb.quality_checks || {};
  ['level_appropriate', 'course_structures_prioritized', 'viewpoint_preserved', 'no_fabricated_facts'].forEach(function (k) {
    if (qc[k] !== true) errors.push('quality_checks.' + k + ' chưa đạt (= ' + JSON.stringify(qc[k]) + ').');
  });

  // (11)(12)(14) Đánh giá 4 tiêu chí.
  var a = fb.assessment || {}, scores = [], assessment = {};
  var normEssay = srNormSpace_(essay).toLowerCase();
  SR_CRITERIA.forEach(function (k) {
    var c = a[k];
    if (!c) { errors.push('Thiếu tiêu chí ' + k + '.'); return; }
    if (!srIsBand_(c.score)) { errors.push(k + ': band phải là số 0–9, bước 0.5.'); return; }
    ['strengths', 'weaknesses', 'evidence', 'improvement_suggestions'].forEach(function (f) {
      if (!Array.isArray(c[f]) || !c[f].length) errors.push(k + ': thiếu ' + f + '.');
    });
    if (!String(c.overview_vi || '').trim()) errors.push(k + ': thiếu nhận xét tổng quan.');
    if (!String(c.reason_vi || '').trim()) errors.push(k + ': thiếu giải thích lý do đạt band.');
    (c.evidence || []).forEach(function (ev) {
      var q = srNormSpace_(typeof ev === 'string' ? ev : ev && ev.quote).toLowerCase();
      if (!q || normEssay.indexOf(q) < 0) errors.push(k + ': dẫn chứng "' + String(q).slice(0, 50) + '" không có trong bài gốc.');
    });
    scores.push(c.score);
    assessment[k] = c;
  });
  var raw = scores.length === 4 ? (scores[0] + scores[1] + scores[2] + scores[3]) / 4 : null;
  var est = raw === null ? null : srRoundBand_(raw);
  if (raw !== null && fb.overall_estimated !== undefined && fb.overall_estimated !== est) warnings.push('Overall do AI ghi (' + fb.overall_estimated + ') khác kết quả tính bằng code (' + est + '): dùng kết quả của code.');

  // (10) Mục III ghép từ cột 3 (sau khi xếp câu bổ sung đúng vị trí).
  var ordered = srOrderRows_(out, reqIds);
  var revised = srBuildRevisedEssay_(ordered);
  if (fb.revised_essay && srNormSpace_(fb.revised_essay) !== srNormSpace_(revised.map(function (p) { return p.text; }).join(' '))) {
    warnings.push('revised_essay do AI gửi khác bản ghép từ cột 3: hệ thống dùng bản ghép từ cột 3.');
  }
  return { ok: errors.length === 0, errors: errors, warnings: warnings, rows: ordered, revised: revised, assessment: assessment,
    overall_raw: raw, overall_estimated: est, level_estimate: String(fb.level_estimate || ''), general_comment_vi: String(fb.general_comment_vi || '') };
}

/** Đặt câu bổ sung ngay sau câu after_sentence_id. */
function srOrderRows_(rows, reqIds) {
  var base = rows.filter(function (r) { return !r.is_added_sentence; });
  base.sort(function (x, y) { return reqIds.indexOf(x.sentence_id) - reqIds.indexOf(y.sentence_id); });
  var addedRows = rows.filter(function (r) { return r.is_added_sentence; });
  var out = [];
  addedRows.filter(function (r) { return r.after_sentence_id === 'START'; }).forEach(function (r) { out.push(r); });
  base.forEach(function (r) {
    out.push(r);
    addedRows.filter(function (x) { return x.after_sentence_id === r.sentence_id; }).forEach(function (x) { out.push(x); });
  });
  return out;
}

/** Mục III: ghép câu cột 3 theo thứ tự, chia đoạn theo paragraph_id (hàm thuần). */
function srBuildRevisedEssay_(rows) {
  var reqOrder = [], paras = {};
  rows.forEach(function (r) {
    if (!paras[r.paragraph_id]) { paras[r.paragraph_id] = []; reqOrder.push(r.paragraph_id); }
  });
  rows.forEach(function (r) { paras[r.paragraph_id].push(r.suggested_sentence); });
  return reqOrder.map(function (pid) { return { paragraph_id: pid, text: paras[pid].join(' ') }; });
}

/** Kiểm tra lại: Mục III trong file khớp ghép cột 3 (sau chuẩn hóa khoảng trắng). */
function srRevisedMatchesColumn3_(revised, rows) {
  return srNormSpace_(revised.map(function (p) { return p.text; }).join(' ')) === srNormSpace_(rows.map(function (r) { return r.suggested_sentence; }).join(' '));
}
