#!/usr/bin/env node
// Nhận bài chờ chấm và gửi BẢN NHÁP về hệ thống. Không có lệnh nào ghi điểm chính thức.
//   node automation/scripts/grade.mjs claim <translation|writing_task1|writing_task2> [--limit 5]
//   node automation/scripts/grade.mjs submit <job>.json
//   node automation/scripts/grade.mjs fail <job>.json --reason "..."
//   node automation/scripts/grade.mjs release
//   node automation/scripts/grade.mjs run <loại> --provider mock|claude-api [--limit 5]
// Biến môi trường: LMS_URL, LMS_KEY (publishable key), LMS_TOKEN (token "Chấm nháp").
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { env } from '../../tools/lms/env.mjs';
import { validate, schemaFor } from './validate.mjs';
import { mock, claudeApi, QuotaError } from './providers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const JOBS = process.env.LMS_JOBS_DIR || join(ROOT, '.lms-jobs');
const PROMPTS = { translation: '01-translation-grading.md', writing_task1: '02-writing-task1.md', writing_task2: '03-writing-task2.md' };
const SCHEMA_FILES = { translation: 'translation_draft', writing_task1: 'writing_draft', writing_task2: 'writing_draft' };
const PROMPT_VERSION = '2026-12-22';
const PROVIDERS = { mock, 'claude-api': claudeApi };

async function call(fn, args) {
  const url = env('LMS_URL'), key = env('LMS_KEY'), token = env('LMS_TOKEN');
  if (!url || !key || !token) throw new Error('Thiếu LMS_URL, LMS_KEY hoặc LMS_TOKEN. Xem SETUP_CLAUDE_AUTOMATION.md.');
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, 'x-lms-token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = null; }
  if (!res.ok) throw new Error(data?.message || `Máy chủ trả về mã ${res.status}`);
  return data;
}

/** Tài liệu của khóa cho đúng bài Writing này. Chỉ lấy thứ có thật trong kho học liệu. */
function courseFor(job) {
  if (job.type === 'translation') return undefined;
  const file = join(ROOT, 'ielts/writing/data/catalog.json');
  if (!existsSync(file)) return undefined;
  const lessons = JSON.parse(readFileSync(file, 'utf8')).tasks.flatMap((t) => t.lessons);
  const lesson = lessons.find((l) => l.id === job.exercise_id);
  if (!lesson) return undefined;
  const { guide, structures } = lesson;
  return { guide, structures };
}

/** Đường dẫn hình trong kho học liệu, không cho đi ra ngoài thư mục dự án. */
function imageOf(job) {
  const path = job.writing?.image_path;
  if (!path) return null;
  const file = resolve(ROOT, path);
  const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(file).toLowerCase()];
  return file.startsWith(ROOT + '/') && type && existsSync(file) ? { file, type } : null;
}

async function claim(type, limit) {
  const got = await call('automation_claim', { p_type: type, p_limit: limit });
  if (!got.rubric) {
    for (const j of got.jobs) await call('automation_draft', { p_job: j.job_id, p_lock: got.lock_id, p_output: { release: true } });
    throw new Error(`Chưa có tiêu chí chấm cho ${type}. Tạo ở trang quản lý, mục Trợ lý AI.`);
  }
  mkdirSync(JOBS, { recursive: true });
  return got.jobs.map((job) => {
    const file = join(JOBS, `${job.job_id}.json`);
    const data = { ...job, lock_id: got.lock_id, rubric: got.rubric, course: courseFor(job) };
    writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
    return { file, data };
  });
}

const done = (file) => { for (const f of [file, file.replace(/\.json$/, '.out.json')]) rmSync(f, { force: true }); };
const send = (job, output) => call('automation_draft', { p_job: job.job_id, p_lock: job.lock_id, p_output: output });

async function submit(file, provider = 'claude-scheduled') {
  const job = JSON.parse(readFileSync(file, 'utf8'));
  const output = JSON.parse(readFileSync(file.replace(/\.json$/, '.out.json'), 'utf8'));
  const errors = validate(job, output);
  if (errors.length) throw new Error('Kết quả chưa đạt:\n- ' + errors.slice(0, 20).join('\n- '));
  await send(job, { ...output, provider, prompt_version: PROMPT_VERSION });
  done(file);
}

/** Phần gửi cho mô hình: bỏ khóa công việc vì mô hình không cần tới. */
const forModel = ({ lock_id, job_id, ...rest }) => rest;

async function runAll(type, name, limit) {
  const provider = PROVIDERS[name];
  if (!provider) throw new Error(`Provider không có: ${name}. Dùng mock hoặc claude-api.`);
  const prompt = readFileSync(join(ROOT, 'automation/prompts', PROMPTS[type]), 'utf8');
  const count = { ok: 0, failed: 0, released: 0 };
  let stopped = '';
  for (const { file, data } of await claim(type, limit)) {
    if (stopped) { await send(data, { release: true }); done(file); count.released++; continue; }
    try {
      const picture = imageOf(data);
      if (data.writing?.image_path && !picture) throw new Error('Không đọc được hình đề bài');
      const image = picture && { type: picture.type, base64: readFileSync(picture.file).toString('base64') };
      const result = await provider({ job: forModel(data), prompt, schema: schemaFor(type), image });
      writeFileSync(file.replace(/\.json$/, '.out.json'), JSON.stringify(result.output || result), { mode: 0o600 });
      await submit(file, name);
      count.ok++;
      if (result.usage) console.log(`Token: vào ${result.usage.input_tokens}, ra ${result.usage.output_tokens}`);
    } catch (e) {
      const quota = e instanceof QuotaError;
      await send(data, quota ? { release: true } : { error: String(e.message).slice(0, 300) });
      done(file);
      if (quota) { stopped = e.message; count.released++; } else { count.failed++; console.error(`Bài lỗi: ${e.message}`); }
    }
  }
  console.log(`${type}: ${count.ok} bản nháp, ${count.failed} lỗi, ${count.released} trả về hàng chờ${stopped ? ` (${stopped})` : ''}`);
}

async function main() {
  const { values, positionals: [command, target] } = parseArgs({
    allowPositionals: true,
    options: { limit: { type: 'string', default: '5' }, reason: { type: 'string', default: 'Không chấm được' }, provider: { type: 'string', default: 'mock' } },
  });
  const limit = Math.min(20, Math.max(1, Number(values.limit) || 5));
  const needType = () => { if (!PROMPTS[target]) throw new Error('Loại bài phải là translation, writing_task1 hoặc writing_task2.'); };

  if (command === 'claim') {
    needType();
    const jobs = await claim(target, limit);
    if (!jobs.length) return console.log(`Không còn bài ${target} nào đang chờ.`);
    console.log(`Prompt: automation/prompts/${PROMPTS[target]}\nSchema: automation/schemas/${SCHEMA_FILES[target]}.schema.json`);
    for (const { file, data } of jobs) console.log(`Bài: ${file}${data.writing?.image_path ? `\n  Hình: ${imageOf(data)?.file || 'không có trong kho, hãy báo lỗi bài này'}` : ''}`);
  } else if (command === 'submit') {
    await submit(resolve(target));
    console.log('Đã gửi bản nháp.');
  } else if (command === 'fail') {
    const file = resolve(target);
    await send(JSON.parse(readFileSync(file, 'utf8')), { error: values.reason });
    done(file);
    console.log('Đã báo lỗi.');
  } else if (command === 'release') {
    const files = existsSync(JOBS) ? readdirSync(JOBS).filter((f) => f.endsWith('.json') && !f.endsWith('.out.json')) : [];
    for (const f of files) {
      const file = join(JOBS, f);
      await send(JSON.parse(readFileSync(file, 'utf8')), { release: true });
      done(file);
    }
    console.log(`Đã trả ${files.length} bài về hàng chờ.`);
  } else if (command === 'run') {
    needType();
    await runAll(target, values.provider, limit);
  } else {
    throw new Error('Lệnh: claim, submit, fail, release, run. Xem đầu tệp grade.mjs.');
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
