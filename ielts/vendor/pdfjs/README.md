# PDF.js (đóng gói cục bộ)

- Gói: `pdfjs-dist` 4.10.38, bản `legacy/build` (chạy được trên trình duyệt cũ hơn, kể cả Safari iOS cũ).
- File: `pdf.min.mjs` (thư viện) và `pdf.worker.min.mjs` (worker, phải cùng phiên bản).
- Giấy phép: Apache License 2.0 (`LICENSE`).
- Dùng bởi `ielts/js/pdf-reading/pdf-viewer.js` để hiện đề IELTS Reading Passage 2/3. Đường dẫn tính từ URL của module
  (`new URL(..., import.meta.url)`) nên chạy được dưới subpath của GitHub Pages. Không tải từ CDN.
- Nâng cấp: thay CẢ HAI file bằng cùng một phiên bản, rồi chạy lại kiểm thử E2E Reading P2/P3.
