# Lệnh chấm nháp

Cần `LMS_URL`, `LMS_KEY`, `LMS_TOKEN` trong môi trường hoặc `.env`.

```bash
node automation/scripts/grade.mjs claim translation --limit 5
node automation/scripts/grade.mjs submit .lms-jobs/<job>.json
node automation/scripts/grade.mjs fail .lms-jobs/<job>.json --reason "Không đọc được hình"
node automation/scripts/grade.mjs release
node automation/scripts/grade.mjs run translation --provider mock
```

Provider `claude-api` tính tiền riêng. Cài bằng `npm install --prefix automation`, đặt `ANTHROPIC_API_KEY`, rồi chạy `run <loại> --provider claude-api`. Mô hình mặc định là `claude-opus-5-6`, đổi bằng `LMS_CLAUDE_MODEL`. Khi mô hình từ chối trả lời, API tự chuyển sang mô hình dự phòng.

Tệp trong `.lms-jobs/` chứa bài làm của học sinh, không commit và tự xóa sau khi gửi.
