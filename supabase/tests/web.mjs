// Dựng hệ thống thử (database, Auth, website) với dữ liệu giả rồi giữ chạy, để mở bằng trình duyệt hoặc chạy ui.test.mjs.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { start, SITE } from './gateway.mjs';
import { seedContent, seedPeople, PASS } from './seed.mjs';
execFileSync('bash', [new URL('./stack.sh', import.meta.url).pathname], { stdio: 'ignore' });
await start(); await seedContent(); const w = await seedPeople();
writeFileSync(process.env.WORLD || '/tmp/lms-world.json', JSON.stringify({ ...w, pass: PASS, site: SITE + '/' }));
console.log('Sẵn sàng: ' + SITE);
