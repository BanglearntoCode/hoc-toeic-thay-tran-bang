// Đóng và mở ZIP đủ dùng cho .docx, .xlsx và gói tải về. Không phụ thuộc thư viện.
const enc = new TextEncoder(), T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const pump = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
/** files: [[tên, chuỗi hoặc Uint8Array]] */
export async function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, data] of files) {
    const nm = enc.encode(name), raw = typeof data === 'string' ? enc.encode(data) : data, z = await pump(raw, new CompressionStream('deflate-raw')), small = z.length < raw.length, body = small ? z : raw;
    const head = (sig, central) => { const v = new DataView(new ArrayBuffer(central ? 46 : 30)); let p = 0; const w = (n, x) => { n === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += n; };
      w(4, sig); if (central) w(2, 20); w(2, 20); w(2, 0x800); w(2, small ? 8 : 0); w(2, 0); w(2, 0x5C21); w(4, crc(raw)); w(4, body.length); w(4, raw.length); w(2, nm.length); w(2, 0); if (central) { w(2, 0); w(2, 0); w(2, 0); w(4, 0); w(4, at); } return new Uint8Array(v.buffer); };
    dir.push(head(0x02014B50, true), nm); const l = head(0x04034B50, false); parts.push(l, nm, body); at += l.length + nm.length + body.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054B50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  const all = [...parts, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0; for (const x of all) { out.set(x, p); p += x.length; } return out;
}
/** Trả Map tên → hàm đọc. Từ chối tệp giải nén quá lớn. */
export async function unzip(buf, limit = 60e6) {
  const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054B50) e--;
  if (e < 0) throw new Error('Tệp không đúng định dạng .xlsx.');
  let p = v.getUint32(e + 16, true), total = 0; const out = new Map(), n = v.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)), at = v.getUint32(p + 42, true);
    total += us; if (total > limit) throw new Error('Tệp quá lớn.');
    out.set(name, async () => { const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(s, s + cs); return new TextDecoder().decode(m === 8 ? await pump(raw, new DecompressionStream('deflate-raw')) : raw); });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
