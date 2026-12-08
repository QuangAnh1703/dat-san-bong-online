'use strict';
// Seed du lieu demo cho chu san Nam Tu Liem (namtuliem@gmail.com): 50 don tai CT6 The Garden
// (10 don thang 11, 30 don thang 12 da da, 10 don sap da trong tuan toi), co tien coc, don huy va danh gia.
// Ngay thang tinh theo hom nay. Chay tay: node src/db/seed-namtuliem.js   (chi chay mot lan)
const { pool, withTransaction } = require('../db');
const { toMin, single, review } = require('./seed-demo');
const { backfillPayments } = require('./backfill-payments');

const OWNER_EMAIL = 'namtuliem@gmail.com';
const MAIN_VENUE = 'Sân bóng CT6 The Garden';
// Ghi chu tren moi don seed, dung de biet script da chay chua
const NOTE = 'Đặt online qua SanBong.id.vn';
// Ca 90 phut lien nhau nen trong mot san khong bao gio trung gio
const SLOTS = ['06:00', '07:30', '16:00', '17:30', '19:00', '20:30', '22:00'];

let seed = 20261208;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rand() * a.length)];

const VN = 7 * 3600e3;
const day = (n) => new Date(Date.now() + VN + n * 86400e3).toISOString().slice(0, 10);
const end = (t) => {
  const x = toMin(t) + 90;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

const REVIEWS = [
  [5, 5, 'Sân CT6 cỏ mới, đèn sáng, đá tối rất đã.'], [4, 5, 'Chủ sân nhiệt tình, có nước miễn phí.'],
  [5, 4, 'Gần chung cư, đi bộ ra là có sân.'], [4, 4, 'Giá hợp lý, gửi xe tiện.'],
  [3, 4, 'Cuối tuần hơi đông, nên đặt sớm.'], [5, 5, 'Đặt online nhanh, đến là có sân ngay.'],
  [4, 3, 'Sân ổn, nhà vệ sinh hơi xa.'], [5, 5, null], [4, 4, null],
];
const CANCEL_REASONS = ['Đội không đủ người', 'Trời mưa to', 'Trùng lịch công ty', 'Đổi sang khung giờ khác'];

async function main() {
  const stats = { booked: 0, cancelled: 0, reviews: 0, skipped: 0 };
  const errors = {};
  const ids = [];
  await withTransaction(async (c) => {
    const owner = (await c.query(`SELECT id FROM app_user WHERE lower(email) = $1`, [OWNER_EMAIL])).rows[0];
    if (!owner) throw new Error(`Khong tim thay chu san ${OWNER_EMAIL}`);
    const done = await c.query(
      `SELECT 1 FROM booking b JOIN venue v ON v.id = b.venue_id WHERE v.owner_id = $1 AND b.note = $2 LIMIT 1`,
      [owner.id, NOTE]
    );
    if (done.rowCount) {
      stats.payments = await backfillPayments(c);
      console.log('Don da seed tu truoc, chi bu tien coc con thieu');
      return;
    }

    const venue = (
      await c.query(`SELECT id, name FROM venue WHERE owner_id = $1 AND name = $2`, [owner.id, MAIN_VENUE])
    ).rows[0];
    if (!venue) throw new Error(`Khong tim thay ${MAIN_VENUE}`);
    const fields = (await c.query(`SELECT id FROM field WHERE venue_id = $1 ORDER BY id`, [venue.id])).rows.map((r) => r.id);
    const players = (
      await c.query(`SELECT id FROM app_user WHERE role = 'PLAYER' AND status = 'ACTIVE' ORDER BY id LIMIT 80`)
    ).rows.map((r) => r.id);
    if (!players.length) throw new Error('Chua co tai khoan nguoi choi nao');
    console.log(`${venue.name} (id ${venue.id}): ${fields.length} san con, ${players.length} nguoi choi`);

    const used = new Set();
    // Dat dung `target` don trong cac ngay `dates`; o nao trung lich / ngoai gio thi boc o khac
    const fill = async (target, dates) => {
      let made = 0;
      for (let tries = 0; made < target && tries < target * 20; tries++) {
        const date = pick(dates);
        const fieldId = pick(fields);
        const start = rand() < 0.75 ? pick(['17:30', '19:00', '20:30']) : pick(SLOTS);
        const key = `${date}|${fieldId}|${start}`;
        if (used.has(key)) continue;
        used.add(key);
        await c.query('SAVEPOINT s');
        try {
          const userId = pick(players);
          const b = await single(c, { userId, fieldId, date, start, end: end(start), payFull: rand() < 0.15, note: NOTE });
          ids.push(b.id);
          const past = new Date(`${date}T${start}:00+07:00`) < Date.now();
          if (rand() < 0.08) {
            const when = new Date(Math.min(b.created.getTime() + 20 * 3600e3, Date.now() - 3600e3));
            await c.query(
              `UPDATE booking SET status = 'CANCELLED_BY_USER', cancelled_at = $2, cancel_reason = $3, updated_at = $2 WHERE id = $1`,
              [b.id, when, pick(CANCEL_REASONS)]
            );
            await c.query(`UPDATE booking_slot SET status = 'RELEASED' WHERE booking_id = $1`, [b.id]);
            stats.cancelled++;
          } else if (past && rand() < 0.35) {
            const [p, sv, cm] = pick(REVIEWS);
            await review(c, b, userId, p, sv, cm);
            stats.reviews++;
          }
          await c.query('RELEASE SAVEPOINT s');
          made++;
          stats.booked++;
        } catch (e) {
          await c.query('ROLLBACK TO SAVEPOINT s');
          stats.skipped++;
          const msg = e.code || e.message;
          errors[msg] = (errors[msg] || 0) + 1;
        }
      }
      return made;
    };
    // Danh sach ngay tu `from` den `to` (gom ca hai dau), dang YYYY-MM-DD
    const range = (from, to) => {
      const out = [];
      for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400e3) {
        out.push(new Date(t).toISOString().slice(0, 10));
      }
      return out;
    };
    stats.nov = await fill(10, range('2026-11-01', '2026-11-30'));
    // Thang 12: phan lon tu dau thang den hom nay, mot it sap da trong tuan toi
    stats.decPast = await fill(30, range('2026-12-01', day(0)));
    stats.decNext = await fill(10, range(day(0), day(6)));

    // Don da qua gio -> COMPLETED + cong so tran (giong job nen trong server.js), chi tren don vua tao
    await c.query(
      `WITH done AS (
         UPDATE booking b SET status = 'COMPLETED'
          WHERE b.id = ANY($1) AND b.status IN ('CONFIRMED', 'IN_PROGRESS')
            AND NOT EXISTS (SELECT 1 FROM booking_slot s
                             WHERE s.booking_id = b.id AND s.status <> 'RELEASED' AND upper(s.time_range) > now())
         RETURNING b.user_id
       )
       UPDATE user_profile up SET total_matches = up.total_matches + x.n
         FROM (SELECT user_id, count(*) AS n FROM done GROUP BY user_id) x
        WHERE up.user_id = x.user_id`,
      [ids]
    );
    stats.payments = await backfillPayments(c);
  });
  console.log('Seed Nam Tu Liem xong', stats);
  if (Object.keys(errors).length) console.log('Ly do bo qua:', errors);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
