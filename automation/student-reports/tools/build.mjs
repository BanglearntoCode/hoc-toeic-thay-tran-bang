#!/usr/bin/env node
/**
 * Build: tạo src/GeneratedData.gs (kiến thức Writing, danh sách đề, prompt, dữ liệu mẫu cho test),
 * kiểm tra trùng tên hàm/biến toàn cục, ghép mọi file src thành dist/StudentReports_AllInOne.gs,
 * chép appsscript.json và xuất database/reporting_schema.json + database/source_mapping.example.json.
 *
 * Chạy: node automation/student-reports/tools/build.mjs
 * Không đọc/ghi dữ liệu thật; chỉ dùng file trong repo.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(ROOT, '..', '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const read = (p) => fs.readFileSync(p, 'utf8');

// 1) GeneratedData.gs
const kb = JSON.parse(read(path.join(ROOT, 'database', 'writing_knowledge_base.json')));
const catalog = JSON.parse(read(path.join(REPO, 'ielts', 'writing', 'data', 'catalog.json')));
const miniCatalog = {
  version: catalog.version,
  tasks: catalog.tasks.map((t) => ({
    id: t.id,
    lessons: (t.lessons || []).map((l) => ({ id: l.id, title: l.title, topic: l.topic, type: l.type, prompt: l.prompt }))
  }))
};
const promptNames = ['CLAUDE_WRITING_GRADER', 'CLAUDE_WRITING_VALIDATOR', 'CLAUDE_WEEKLY_ANALYSIS', 'CLAUDE_MONTHLY_ANALYSIS', 'CLAUDE_DAILY_ANALYSIS'];
const prompts = {};
for (const n of promptNames) prompts[n] = read(path.join(ROOT, 'prompts', n + '.md'));
const samples = JSON.parse(read(path.join(ROOT, 'tests', 'fixtures', 'writing_samples.json')));

const gen = [
  '/**',
  ' * File: GeneratedData.gs – SINH TỰ ĐỘNG bởi tools/build.mjs. KHÔNG SỬA TAY.',
  ' * Nguồn: database/writing_knowledge_base.json, ielts/writing/data/catalog.json, prompts/*.md, tests/fixtures/writing_samples.json.',
  ' * Dữ liệu mẫu (SR_TEST_WRITING_SAMPLES) là bài viết GIẢ, tên GIẢ – chỉ dùng cho test.',
  ' */',
  '',
  'var SR_WRITING_KB = ' + JSON.stringify(kb) + ';',
  '',
  'var SR_WRITING_CATALOG = ' + JSON.stringify(miniCatalog) + ';',
  '',
  'var SR_PROMPTS = ' + JSON.stringify(prompts) + ';',
  '',
  'var SR_TEST_WRITING_SAMPLES = ' + JSON.stringify(samples) + ';',
  ''
].join('\n');
fs.writeFileSync(path.join(SRC, 'GeneratedData.gs'), gen);

// 2) Thứ tự ghép: Config trước (các hằng số dùng ở file khác), GeneratedData, các file còn lại, Tests cuối.
const all = fs.readdirSync(SRC).filter((f) => f.endsWith('.gs'));
const first = ['Config.gs', 'GeneratedData.gs'];
const last = ['Tests.gs'];
const order = first.filter((f) => all.includes(f))
  .concat(all.filter((f) => !first.includes(f) && !last.includes(f)).sort())
  .concat(last.filter((f) => all.includes(f)));

// 3) Trùng tên toàn cục (GAS gộp mọi file vào một phạm vi: trùng tên = ghi đè âm thầm).
const seen = new Map();
const dup = [];
for (const f of order) {
  const code = read(path.join(SRC, f));
  const re = /^(?:function\s+([A-Za-z_$][\w$]*)|var\s+([A-Za-z_$][\w$]*))/gm;
  let m;
  while ((m = re.exec(code))) {
    const name = m[1] || m[2];
    if (seen.has(name)) dup.push(`${name}: ${seen.get(name)} & ${f}`);
    else seen.set(name, f);
  }
}
if (dup.length) {
  console.error('TRÙNG TÊN TOÀN CỤC:\n  ' + dup.join('\n  '));
  process.exit(1);
}

// 4) Kiểm tra cú pháp từng file và toàn bộ.
let bundle = '/**\n * StudentReports_AllInOne.gs – TRẦN BẰNG – AI TEACHING ASSISTANT\n' +
  ' * Bản ghép tất cả file trong automation/student-reports/src (sinh bởi tools/build.mjs).\n' +
  ' * Dán vào MỘT file .gs của project Apps Script ĐỘC LẬP (không dán vào project đang chạy website).\n */\n';
for (const f of order) bundle += '\n// ===== ' + f + ' =====\n' + read(path.join(SRC, f)) + '\n';
try { new vm.Script(bundle, { filename: 'StudentReports_AllInOne.gs' }); } catch (e) {
  console.error('LỖI CÚ PHÁP:', e.message);
  process.exit(1);
}
fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'StudentReports_AllInOne.gs'), bundle);
fs.copyFileSync(path.join(SRC, 'appsscript.json'), path.join(DIST, 'appsscript.json'));

// 5) Xuất schema quản trị và mapping mẫu (đọc hằng số từ mã nguồn, không gọi dịch vụ Google).
const ctx = {};
vm.createContext(ctx);
vm.runInContext(bundle + '\n;this.__out = { schema: SR_SCHEMA, order: SR_TAB_ORDER, classes: SR_DEFAULT_CLASSES, mappings: SR_DEFAULT_MAPPINGS, config: SR_CONFIG_DEFAULTS };', ctx);
const out = ctx.__out;
fs.writeFileSync(path.join(ROOT, 'database', 'reporting_schema.json'), JSON.stringify({
  spreadsheet_name: 'TRẦN BẰNG – STUDENT REPORT MANAGEMENT',
  note: 'Sinh tự động từ SR_SCHEMA (src/Setup.gs). setupReportingSystem() tạo đúng các tab và cột này.',
  tab_order: out.order, tabs: out.schema, default_classes: out.classes,
  config_defaults: out.config.map((r) => ({ key: r[0], value: r[1], description: r[2] || '' }))
}, null, 2) + '\n');
fs.writeFileSync(path.join(ROOT, 'database', 'source_mapping.example.json'), JSON.stringify({
  note: 'Mapping mặc định cho các sheet nguồn hiện có (sinh từ SR_DEFAULT_MAPPINGS). Chạy inspectSourceSpreadsheet() để kiểm tra với sheet thật.',
  mappings: out.mappings
}, null, 2) + '\n');

console.log(`OK: ${order.length} file, ${seen.size} tên toàn cục, dist ${(bundle.length / 1024).toFixed(0)} KB`);
