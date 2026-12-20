# TRẦN BẰNG – AI TEACHING ASSISTANT (báo cáo học sinh tự động)

Hệ thống Google Apps Script **riêng** (không đụng vào project Apps Script đang chạy website) để:

- đọc kết quả bài tập từ spreadsheet kết quả hiện có (**chỉ đọc**),
- đối chiếu với danh sách lớp chính thức (ai đã nộp, ai chưa nộp),
- tạo PDF báo cáo **ngày / tuần / tháng** cho từng lớp và PDF cá nhân hằng tháng cho từng học sinh,
- tạo file **Word chữa IELTS Writing** (4 phần, bảng 3 cột) bằng Claude,
- lưu vào Google Drive `TRAN_BANG_REPORTS/` và gửi Gmail theo lịch (giờ Việt Nam).

> Mặc định an toàn: `DRY_RUN = TRUE`, `EMAIL_ENABLED = FALSE`, `AI_ENABLED = FALSE`. Không gửi email, không gọi AI cho tới khi thầy bật.

## Thư mục

| Đường dẫn | Nội dung |
|---|---|
| `src/*.gs` | Mã nguồn chia theo module (Config, DataReader, Analytics, PdfGenerator, Writing…, Scheduler, Tests…) |
| `src/GeneratedData.gs` | Sinh tự động: kiến thức Writing, danh sách đề, prompt, bài mẫu giả cho test |
| `dist/StudentReports_AllInOne.gs` | **Bản ghép 1 file** để dán vào Apps Script |
| `dist/appsscript.json` | Manifest (múi giờ, V8, quyền) |
| `database/` | `writing_knowledge_base.json`, `writing_feedback_schema.json`, `reporting_schema.json`, `source_mapping.example.json` |
| `prompts/` | Prompt cho Claude: chữa Writing, tự kiểm tra, phân tích tuần/tháng/ngày |
| `tools/` | `build.mjs` (ghép + kiểm tra), `build-knowledge-base.mjs` |
| `tests/` | `run-tests.mjs` (chạy test bằng Node), `fixtures/` (dữ liệu GIẢ), `expected-results/` |
| `docs/` | Hướng dẫn tiếng Việt |

## Bắt đầu

1. Đọc [`docs/SETUP_VI.md`](docs/SETUP_VI.md) – các bước cài đặt trên tài khoản Google của thầy.
2. Kết nối sheet: [`docs/GOOGLE_SHEETS_CONNECTION.md`](docs/GOOGLE_SHEETS_CONNECTION.md).
3. Import danh sách lớp: [`docs/IMPORT_STUDENTS.md`](docs/IMPORT_STUDENTS.md).
4. Writing + Claude Pro: [`docs/WRITING_AUTOMATION_SETUP.md`](docs/WRITING_AUTOMATION_SETUP.md), [`docs/CLAUDE_PRO_SETUP.md`](docs/CLAUDE_PRO_SETUP.md).
5. Kiểm thử: [`docs/TESTING_VI.md`](docs/TESTING_VI.md). Sự cố: [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md).

## Dành cho người sửa mã

```bash
node automation/student-reports/tools/build.mjs          # sinh GeneratedData.gs, kiểm tra trùng tên, ghép dist/
node automation/student-reports/tests/run-tests.mjs      # 40 tình huống + kiểm tra bảo mật (dịch vụ Google giả lập)
node automation/student-reports/tests/run-tests.mjs --files   # xuất HTML/DOCX mẫu vào tests/output (không commit)
```

Không commit dữ liệu học sinh thật, ID spreadsheet, email, API key. `tests/output/` đã nằm trong `.gitignore`.
