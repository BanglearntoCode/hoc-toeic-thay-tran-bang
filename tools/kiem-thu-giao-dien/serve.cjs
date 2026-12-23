/*
 * Máy chủ tĩnh cho kiểm thử giao diện. Có HTTP Range (để tua audio) và chạy dưới đường dẫn con giống GitHub Pages.
 *   node serve.cjs <cổng> [thư mục mã nguồn cũ]
 * Có tham số thứ hai: file .html/.js/.mjs/.css lấy từ thư mục đó, dữ liệu vẫn lấy từ repo (để so trước/sau).
 */
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "../.."), PORT = Number(process.argv[2]) || 8801, OLD = process.argv[3] ? path.resolve(process.argv[3]) : "";
const PREFIX = "/hoc-toeic-thay-tran-bang/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".pdf": "application/pdf" };
http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const fail = (c) => { res.writeHead(c); res.end(String(c)); };
  if (!p.startsWith(PREFIX)) return fail(404);
  const base = OLD && (/\.(html|js|mjs|css)$/.test(p) || p.endsWith("/")) ? OLD : ROOT;
  let f = path.join(base, p.slice(PREFIX.length));
  if (!f.startsWith(base) || /(^|\/)\.git(\/|$)/.test(f)) return fail(403);
  let st;
  try { st = fs.statSync(f); if (st.isDirectory()) { f = path.join(f, "index.html"); st = fs.statSync(f); } } catch (e) { return fail(404); }
  // Bộ kiểm thử này chạy website ở chế độ không đăng nhập. Phần có đăng nhập nằm ở supabase/tests.
  if (p.endsWith("/assets/js/lms/config.js")) {
    res.writeHead(200, { "Content-Type": TYPES[".js"] });
    return res.end(fs.readFileSync(f, "utf8").replace("ENABLED: true", "ENABLED: false"));
  }
  const head = { "Content-Type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", "Accept-Ranges": "bytes" };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m) {
    const a = m[1] ? +m[1] : 0, b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    res.writeHead(206, Object.assign(head, { "Content-Range": `bytes ${a}-${b}/${st.size}`, "Content-Length": b - a + 1 }));
    return fs.createReadStream(f, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, Object.assign(head, { "Content-Length": st.size }));
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(f).pipe(res);
}).listen(PORT, "127.0.0.1");
