'use strict';
// Chay seed len database production tren Render: lay RENDER_DATABASE_URL trong .env thay cho DATABASE_URL,
// roi chay lan luot seed Nam Tu Liem + bu tien coc. Ghi thang vao du lieu that, chi chay tay.
// Chay: npm run seed:render
require('dotenv').config();
const { spawnSync } = require('child_process');
const path = require('path');

let url = process.env.RENDER_DATABASE_URL;
if (!url) {
  console.error('Thieu RENDER_DATABASE_URL trong backend/.env');
  process.exit(1);
}
// Render bat buoc SSL khi ket noi tu ngoai
if (!/sslmode=/.test(url)) url += (url.includes('?') ? '&' : '?') + 'sslmode=verify-full';
console.log('Database:', url.replace(/\/\/[^@]*@/, '//***@'));

for (const script of ['seed-namtuliem.js', 'backfill-payments.js']) {
  console.log(`\n=== ${script} ===`);
  const r = spawnSync(process.execPath, [path.join(__dirname, script)], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
  // seed-namtuliem da chay truoc do van bu tien coc roi thoat binh thuong; loi that thi dung lai
  if (r.status !== 0) process.exit(r.status ?? 1);
}
