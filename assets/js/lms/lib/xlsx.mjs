// Đọc và ghi .xlsx/.csv đơn giản. Ô văn bản luôn ghi dạng chuỗi nên công thức do người khác gõ vào không bao giờ chạy.
import { zip, unzip } from './zip.mjs';
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const un = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[e.toLowerCase()] ?? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)));
const col = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
/** sheets: [{name, rows: [[...]]}], dòng đầu là tiêu đề. */
export async function writeXlsx(sheets) {
  const names = new Set(), nm = (s) => { let b = String(s).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'Sheet', x = b, i = 2; while (names.has(x.toLowerCase())) x = b.slice(0, 25) + ' ' + i++; names.add(x.toLowerCase()); return x; };
  const files = [['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(nm(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC90012"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf><alignment vertical="top" wrapText="1"/></xf><xf fontId="1" fillId="2" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="49" applyNumberFormat="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>']];
  sheets.forEach((s, i) => {
    const w = (s.rows[0] || []).map((_, c) => Math.min(60, Math.max(8, ...s.rows.slice(0, 200).map((r) => String(r[c] ?? '').length + 2))));
    files.push([`xl/worksheets/sheet${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${w.length ? `<cols>${w.map((x, c) => `<col min="${c + 1}" max="${c + 1}" width="${x}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, c) => v == null || v === '' ? '' : typeof v === 'number' && Number.isFinite(v) && y ? `<c r="${col(c)}${y + 1}" s="0"><v>${v}</v></c>` : `<c r="${col(c)}${y + 1}" s="${y ? 2 : 1}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`]);
  });
  return new Blob([await zip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
export async function readXlsx(buf) {
  const z = await unzip(buf), read = (n) => z.has(n) ? z.get(n)() : Promise.resolve(''), text = (x) => [...x.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => un(m[1])).join('');
  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => text(m[1]));
  const wb = await read('xl/workbook.xml'), rid = /<sheet\s[^>]*r:id="([^"]+)"/.exec(wb)?.[1], rels = await read('xl/_rels/workbook.xml.rels'), rel = [...rels.matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((x) => x.includes(`Id="${rid}"`)), target = rel && /Target="([^"]+)"/.exec(rel)[1].replace(/^\/xl\//, '');
  const xml = await read('xl/' + (target || 'worksheets/sheet1.xml')); if (!xml) throw new Error('Không đọc được trang tính đầu tiên.');
  const styles = await read('xl/styles.xml'), fmts = Object.fromEntries([...styles.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map((m) => [m[1], m[2]])), xfs = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] || '').matchAll(/<xf\b([^>]*)/g)].map((m) => /numFmtId="(\d+)"/.exec(m[1])?.[1] || '0'), isDate = (s) => { const f = xfs[+s]; return (+f >= 14 && +f <= 22) || /[dy]/i.test((fmts[f] || '').replace(/"[^"]*"|\[[^\]]*\]/g, '')); };
  return [...xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((r) => {
    const out = [];
    for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+)/.exec(c[1])?.[1], i = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : out.length, t = /\bt="(\w+)"/.exec(c[1])?.[1], v = un(/<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1] || ''); if (i > 200) continue;
      out[i] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? text(c[2]) : v !== '' && !t && isDate(/\bs="(\d+)"/.exec(c[1])?.[1] || 0) ? new Date(Math.round((+v - 25569) * 864e5)).toISOString().slice(0, 10) : v;
    }
    return Array.from(out, (x) => String(x ?? '').trim());
  }).filter((r) => r.some(Boolean));
}
export function readCsv(s) {
  s = s.replace(/^\uFEFF/, ''); const first = s.split('\n', 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows = [[]]; let cell = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"' && cell === '') q = true; else if (c === sep) { rows.at(-1).push(cell.trim()); cell = ''; } else if (c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; rows.push([]); } else if (c !== '\r') cell += c; }
  rows.at(-1).push(cell.trim()); return rows.filter((r) => r.some(Boolean));
}
/** CSV mở bằng Excel sẽ chạy ô bắt đầu bằng = + - @, nên thêm dấu nháy đơn. */
export const safeCell = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? "'" + s : s; };
export const writeCsv = (rows) => new Blob(['\uFEFF' + rows.map((r) => r.map((v) => '"' + safeCell(v).replace(/"/g, '""') + '"').join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
