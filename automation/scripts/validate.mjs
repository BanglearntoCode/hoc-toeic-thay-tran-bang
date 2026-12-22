// Kiểm tra bản nháp trước khi gửi. Trả về danh sách lỗi, rỗng là đạt.
import { readFileSync } from 'node:fs';

const load = (name) => JSON.parse(readFileSync(new URL(`../schemas/${name}.schema.json`, import.meta.url), 'utf8'));
export const SCHEMAS = { translation: load('translation_draft'), writing: load('writing_draft') };
export const schemaFor = (type) => (type === 'translation' ? SCHEMAS.translation : SCHEMAS.writing);

/** Đủ cho hai schema ở trên: type, enum, required, additionalProperties, items, $ref nội bộ. */
function check(value, schema, root, path, errors) {
  if (schema.$ref) return check(value, root.$defs[schema.$ref.split('/').pop()], root, path, errors);
  const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (schema.type && actual !== schema.type) return void errors.push(`${path}: cần ${schema.type}, nhận ${actual}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: giá trị không cho phép ${JSON.stringify(value)}`);
  if (actual === 'object') {
    for (const key of schema.required || []) if (!(key in value)) errors.push(`${path}.${key}: thiếu`);
    for (const key of Object.keys(value)) {
      if (schema.properties?.[key]) check(value[key], schema.properties[key], root, `${path}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: trường lạ`);
    }
  }
  if (actual === 'array') value.forEach((item, i) => check(item, schema.items, root, `${path}[${i}]`, errors));
}

/** Trung bình cộng bốn tiêu chí, làm tròn đến 0.5, đúng .25 và .75 thì làm tròn lên. */
export const overallBand = (s) => Math.floor(((s.task + s.coherence + s.lexical + s.grammar) / 4) * 2 + 0.5) / 2;

export function validate(job, output) {
  const errors = [];
  const schema = schemaFor(job.type);
  check(output, schema, schema, 'kết quả', errors);
  if (errors.length) return errors;

  if (job.type === 'translation') {
    const want = new Set(job.translations.map((t) => t.response_id));
    for (const item of output.items) {
      if (!want.delete(item.response_id)) errors.push(`${item.response_id}: câu lạ hoặc trùng`);
      if (!item.feedback.trim() || item.feedback.length > 1500) errors.push(`${item.response_id}: nhận xét trống hoặc quá 1500 ký tự`);
      if (item.needs_review && !item.review_reason.trim()) errors.push(`${item.response_id}: cần ghi lý do để giáo viên xem`);
    }
    for (const id of want) errors.push(`${id}: chưa chấm`);
    return errors;
  }

  const { essay } = job.writing;
  let last = -1;
  for (const c of output.corrections) {
    const at = essay.indexOf(c.original);
    if (!c.original || at < 0) errors.push(`Trích dẫn không có nguyên văn trong bài: "${c.original.slice(0, 60)}"`);
    else if (essay.indexOf(c.original, last + 1) < 0) errors.push(`Mục chữa không theo thứ tự trong bài: "${c.original.slice(0, 60)}"`);
    else last = essay.indexOf(c.original, last + 1);
    if (!c.reason_vi.trim()) errors.push(`Thiếu giải thích cho "${c.original.slice(0, 60)}"`);
  }
  const overall = overallBand(output.scores);
  if (output.scores.overall !== overall) errors.push(`overall phải là ${overall} theo bốn tiêu chí`);
  if (!output.upgraded_essay.trim()) errors.push('Thiếu bài tham khảo');
  return errors;
}
