'use strict';
// Lam moi du lieu demo theo ngay hien tai: tin cap keo, ghep chan le, keo da chot (kem nhom chat), don sap da cua
// tai khoan demo va chu san Cau Giay, giai dau, thong bao. Chay sau seed-demo + seed-report, chay lai bao nhieu lan
// cung duoc: moi muc chi bu cho du so luong muc tieu (dem tren du lieu con han), lan chay ngay sau se khong them gi.
// Chay tay: npm run seed:fresh
const { pool, withTransaction } = require('../db');
const { toMin, single, challenge, chat } = require('./seed-demo');

const PLAYER1 = 1; // player1@example.com / 123456, doi FC Bach Khoa
const ME = 159; // tai khoan nguoi choi chinh, doi FC giao luu
const DEMO_USERS = [PLAYER1, ME];
const CG_OWNER_EMAIL = 'caugiay@gmail.com';

const TARGET = { challenges: 16, matched: 4, recruits: 12, playerPosts: 12, myUpcoming: 4, cgWeek: 24 };

// PRNG co seed theo ngay: cung mot ngay chay lai cho cung lua chon, ngay khac ra bo khac
let seed = Number(new Date().toISOString().slice(0, 10).replace(/-/g, ''));
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rand() * a.length)];
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const sample = (a, n) => [...a].sort(() => rand() - 0.5).slice(0, n);
const rnd = (n) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[int(0, 31)]).join('');

const VN = 7 * 3600e3;
const day = (n) => new Date(Date.now() + VN + n * 86400e3).toISOString().slice(0, 10);
const ago = (hours) => new Date(Date.now() - hours * 3600e3);
const vnTime = (date, time) => new Date(`${date}T${time}:00+07:00`);
const addMin = (t, m) => {
  const x = toMin(t) + m;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

const LEVEL_VI = { BEGINNER: 'mới chơi', INTERMEDIATE: 'trung bình', GOOD: 'khá', SEMI_PRO: 'phủi' };
const EVENING = ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30'];
const WEEKEND = ['07:00', '08:00', '09:00', '15:30', '16:00', ...EVENING];
const CHALLENGE_NOTES = [
  'Tìm đối trình độ tương đương, đá vui vẻ không cay cú.',
  'Đội đã có sân, cần đối cứng, đá fair-play.',
  'Giao lưu nhẹ nhàng, có trọng tài bắt chính.',
  'Đội văn phòng, tìm đối đá giữa tuần.',
  'Đội sinh viên, cần đối trình mới chơi hoặc trung bình.',
  'Thua trả tiền sân theo tỷ lệ, có nước uống cho cả hai đội.',
  'Cần đối đá sân 7, áo đội màu đỏ.',
  'Tìm đối thường xuyên để đá cố định hằng tuần.',
];
const RECRUIT_NOTES = [
  'Thiếu thủ môn, ai bắt được thì vào nhé!',
  'Cần thêm 2 người đá cánh, trình trung bình.',
  'Đá vui vẻ, có nước uống miễn phí cho người đá ghép.',
  'Đội thiếu người phút chót, cứu với!',
  'Cần trung vệ cao to, đá chắc chắn.',
  'Đá giao hữu với đội bạn, cần thêm tiền đạo.',
  'Anh em văn phòng, đá nhẹ nhàng, ai rảnh vào chơi cùng.',
];
const PLAYER_NOTES = [
  'Rảnh tối nay, cần đội đá ghép.',
  'Mình đá tiền đạo, tìm đội đá giao lưu cuối tuần.',
  'Thủ môn tìm đội, đá được cả sân 5 và sân 7.',
  'Mới chuyển về Hà Nội, muốn tìm đội đá cố định.',
  'Đá tiền vệ, chạy khỏe, tìm đội đá buổi tối.',
  'Sinh viên năm 3, tìm đội đá vui vẻ quanh khu Cầu Giấy.',
  'Hậu vệ trái, đá fair-play, có thể đá mọi khung giờ cuối tuần.',
];
const APPLY_MSGS = ['Em đá được tiền vệ, cho em xin 1 slot.', 'Mình bắt gôn ổn, còn chỗ không bạn?', 'Cho mình tham gia với!', 'Mình đá cánh, có mặt sớm 15 phút.'];

const skipped = [];
async function attempt(c, label, fn) {
  await c.query('SAVEPOINT sp');
  try {
    const r = await fn();
    await c.query('RELEASE SAVEPOINT sp');
    return r;
  } catch (e) {
    await c.query('ROLLBACK TO SAVEPOINT sp');
    skipped.push(`${label}: ${e.message}`);
    return null;
  }
}

const count = async (c, sql, params = []) => (await c.query(sql, params)).rows[0].n;

async function notify(c, userId, type, title, body, hoursAgo, isRead = false) {
  await c.query(
    `INSERT INTO notification (user_id, type, title, body, is_read, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, type, title, body, isRead, ago(hoursAgo)]
  );
}

// Khoa o san cho tran giai dau (OWNER_LOCK), giong seed-report
async function lockSlot(c, { venueId, fieldId, date, start, end, note }) {
  const b = await c.query(
    `INSERT INTO booking (code, kind, status, venue_id, total_amount, deposit_amount, lock_reason, note, confirmed_at, created_at, updated_at)
     VALUES ($1, 'OWNER_LOCK', 'CONFIRMED', $2, 0, 0, 'OTHER', $3, now(), now(), now()) RETURNING id`,
    [`TN${date.slice(2).replace(/-/g, '')}${rnd(5)}`, venueId, note]
  );
  const s = await c.query(
    `INSERT INTO booking_slot (booking_id, field_id, play_date, time_range, price, status)
     VALUES ($1, $2, $3::date, tstzrange(($3 || ' ' || $4)::timestamptz, ($3 || ' ' || $5)::timestamptz, '[)'), 0, 'LOCKED')
     RETURNING lower(time_range) AS starts_at`,
    [b.rows[0].id, fieldId, date, `${start}+07`, `${end}+07`]
  );
  return { id: b.rows[0].id, startsAt: s.rows[0].starts_at };
}

async function main() {
  const added = {};
  await withTransaction(async (c) => {
    const seeded = await c.query(`SELECT 1 FROM tournament WHERE name = 'Cúp Tân Niên 2027'`);
    if (!seeded.rowCount) throw new Error('Chua co du lieu seed-report - chay seed-demo.js va seed-report.js truoc');

    // Tin / don cua tran da qua -> het han, hoan tat (giong job nen), de chi dem du lieu con hieu luc
    await c.query(`UPDATE match_post SET status = 'EXPIRED' WHERE status = 'OPEN' AND expires_at < now()`);

    const CG = (await c.query(`SELECT id FROM app_user WHERE lower(email) = $1`, [CG_OWNER_EMAIL])).rows[0].id;
    const admins = (await c.query(`SELECT id FROM app_user WHERE role = 'ADMIN'`)).rows.map((r) => r.id);
    const players = (
      await c.query(
        `SELECT u.id FROM app_user u JOIN user_profile p ON p.user_id = u.id
          WHERE u.role = 'PLAYER' AND u.status = 'ACTIVE' ORDER BY u.id`
      )
    ).rows.map((r) => r.id);
    const tr = await c.query(
      `SELECT t.id, t.name, t.captain_id, t.skill_level, t.district_code,
              COALESCE(array_agg(tm.user_id) FILTER (WHERE tm.user_id <> t.captain_id), '{}') AS members
         FROM team t LEFT JOIN team_member tm ON tm.team_id = t.id GROUP BY t.id ORDER BY t.id`
    );
    const T = {};
    for (const t of tr.rows) {
      T[t.id] = { id: t.id, name: t.name, captain: t.captain_id, members: t.members.map(Number).slice(0, 5),
        level: t.skill_level, levelVi: LEVEL_VI[t.skill_level], district: t.district_code };
    }
    const teamIds = Object.keys(T).map(Number);
    const teamOf = (uid) => teamIds.find((id) => T[id].captain === uid) || null;
    const fields = (
      await c.query(
        `SELECT f.id, f.venue_id, v.district_code, v.owner_id FROM field f JOIN venue v ON v.id = f.venue_id
          WHERE v.status = 'APPROVED' AND f.is_active ORDER BY f.id`
      )
    ).rows;
    const cgFields = fields.filter((f) => f.owner_id === CG);
    const fieldNear = (teamId) => {
      const local = fields.filter((f) => f.district_code === T[teamId].district);
      return pick(local.length && rand() < 0.8 ? local : fields);
    };
    const slotTime = (date) => {
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
      return pick(dow === 0 || dow === 6 ? WEEKEND : EVENING);
    };

    // ---------------------------------------------------------------- Cap keo: doi dang tim doi (OPEN)
    const openTeams = async () =>
      (await c.query(`SELECT team_id FROM match_post WHERE type = 'TEAM_FINDS_TEAM' AND status = 'OPEN'`)).rows.map((r) => Number(r.team_id));
    let have = await count(c, `SELECT count(*)::int AS n FROM match_post WHERE type = 'TEAM_FINDS_TEAM' AND status = 'OPEN' AND expires_at > now()`);
    added.challenges = 0;
    const busy = new Set(await openTeams());
    // Doi cua tai khoan demo luon co mot keo dang mo (de tab "keo cua toi" va duyet loi moi co du lieu)
    const homes = [...DEMO_USERS.map(teamOf).filter((id) => id && !busy.has(id)), ...sample(teamIds.filter((id) => !busy.has(id)), 40)];
    for (let i = 0; have < TARGET.challenges && i < homes.length; i++) {
      const home = homes[i];
      if (busy.has(home)) continue;
      const date = day(1 + (i % 10));
      const start = slotTime(date);
      const others = sample(teamIds.filter((t) => t !== home), int(0, 3));
      const m = { home, others, field: fieldNear(home).id, date, start, end: addMin(start, 90), loser: pick([50, 60, 70, 100]), note: pick(CHALLENGE_NOTES) };
      if (await attempt(c, 'keo mo', () => challenge(c, T, m))) {
        busy.add(home);
        have++;
        added.challenges++;
      }
    }

    // ---------------------------------------------------------------- Keo da chot sap da (co nhom chat)
    have = await count(c, `SELECT count(*)::int AS n FROM match_post WHERE type = 'TEAM_FINDS_TEAM' AND status = 'MATCHED' AND play_date >= CURRENT_DATE`);
    added.matched = 0;
    for (let i = 0; have < TARGET.matched && i < 12; i++) {
      const demoTeam = teamOf(DEMO_USERS[i % 2]);
      const home = i < 2 && demoTeam ? demoTeam : pick(teamIds);
      const away = pick(teamIds.filter((t) => t !== home));
      const date = day(1 + int(0, 6));
      const start = slotTime(date);
      const m = { home, away, others: sample(teamIds.filter((t) => t !== home && t !== away), int(0, 1)), field: fieldNear(home).id, date, start, end: addMin(start, 90), loser: pick([50, 70]) };
      if (await attempt(c, 'keo chot', () => challenge(c, T, m))) {
        have++;
        added.matched++;
      }
    }

    // ---------------------------------------------------------------- Ghep chan le: doi tim nguoi
    const recruit = async (teamId, date, start) => {
      const t = T[teamId];
      const f = fieldNear(teamId);
      const end = addMin(start, 90);
      const b = await single(c, { userId: t.captain, teamId, fieldId: f.id, date, start, end });
      const need = int(2, 4);
      const filled = int(0, need - 1);
      const cost = pick(['FREE', 'FIXED', 'FIXED', 'VOLUNTARY']);
      const post = (
        await c.query(
          `INSERT INTO match_post (type, booking_id, author_user_id, team_id, district_code, play_date, time_span, required_level,
                                   slots_needed, slots_filled, cost_kind, cost_amount, positions, content, expires_at, created_at)
           VALUES ('TEAM_FINDS_PLAYER', $1, $2, $3, $4, $5, int4range($6, $7), $8, $9, $10, $11, $12, $13::position_type[], $14, $15, $16)
           RETURNING id`,
          [b.id, t.captain, teamId, f.district_code, date, toMin(start), toMin(end), t.level, need, filled, cost,
            cost === 'FIXED' ? pick([30000, 40000, 50000, 60000]) : null, sample(['GK', 'DF', 'MF', 'FW'], int(1, 2)),
            pick(RECRUIT_NOTES), vnTime(date, start), ago(int(2, 20))]
        )
      ).rows[0].id;
      const cands = sample(players.filter((p) => p !== t.captain && !t.members.includes(p) && !DEMO_USERS.includes(p)), filled + int(1, 3));
      for (const [j, u] of cands.entries()) {
        const accepted = j < filled;
        await c.query(
          `INSERT INTO join_request (post_id, requester_user_id, message, status, responded_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [post, u, pick(APPLY_MSGS), accepted ? 'ACCEPTED' : 'PENDING', accepted ? ago(1) : null, ago(int(1, 12) + 1)]
        );
        if (accepted) {
          await c.query(`INSERT INTO match_participant (booking_id, user_id, source, position) VALUES ($1, $2, 'FREELANCE', $3) ON CONFLICT DO NOTHING`,
            [b.id, u, pick(['GK', 'DF', 'MF', 'FW'])]);
        }
      }
      if (filled > 0) {
        await chat(c, b.id, post, [t.captain, ...cands.slice(0, filled)], [
          [t.captain, `Chào các bạn, trận ${start} ngày ${date.slice(8)}/${date.slice(5, 7)} nhé, nhớ mang giày cỏ nhân tạo.`],
          [cands[0], 'Ok anh, em sẽ có mặt sớm 15 phút.'],
          [t.captain, 'Đội mặc áo đỏ, các bạn mang áo tối màu nhé.'],
        ], ago(4));
      }
      return post;
    };
    have = await count(c, `SELECT count(*)::int AS n FROM match_post WHERE type = 'TEAM_FINDS_PLAYER' AND status = 'OPEN' AND expires_at > now()`);
    added.recruits = 0;
    for (const uid of DEMO_USERS) {
      const team = teamOf(uid);
      const mine = await count(c, `SELECT count(*)::int AS n FROM match_post WHERE type = 'TEAM_FINDS_PLAYER' AND status = 'OPEN' AND expires_at > now() AND author_user_id = $1`, [uid]);
      if (!team || mine) continue;
      for (let k = 2; k < 8; k++) {
        const date = day(k);
        if (await attempt(c, 'tuyen chan le (demo)', () => recruit(team, date, slotTime(date)))) {
          have++;
          added.recruits++;
          break;
        }
      }
    }
    for (let i = 0; have < TARGET.recruits && i < 40; i++) {
      const date = day(1 + (i % 7));
      if (await attempt(c, 'tuyen chan le', () => recruit(pick(teamIds), date, slotTime(date)))) {
        have++;
        added.recruits++;
      }
    }

    // Tai khoan demo xin vao bai tuyen cua doi khac (muc "yeu cau cua toi")
    for (const uid of DEMO_USERS) {
      const applied = await count(
        c,
        `SELECT count(*)::int AS n FROM join_request jr JOIN match_post mp ON mp.id = jr.post_id
          WHERE jr.requester_user_id = $1 AND jr.kind = 'APPLY' AND mp.type = 'TEAM_FINDS_PLAYER' AND mp.status = 'OPEN' AND mp.expires_at > now()`,
        [uid]
      );
      if (applied) continue;
      const posts = (
        await c.query(
          `SELECT mp.id FROM match_post mp
            WHERE mp.type = 'TEAM_FINDS_PLAYER' AND mp.status = 'OPEN' AND mp.expires_at > now() AND mp.author_user_id <> $1
              AND NOT EXISTS (SELECT 1 FROM join_request jr WHERE jr.post_id = mp.id AND jr.requester_user_id = $1)
            ORDER BY mp.play_date, mp.id LIMIT 2`,
          [uid]
        )
      ).rows;
      for (const p of posts) {
        await c.query(`INSERT INTO join_request (post_id, requester_user_id, message, status, created_at) VALUES ($1, $2, $3, 'PENDING', $4)`,
          [p.id, uid, pick(APPLY_MSGS), ago(int(1, 5))]);
      }
    }

    // ---------------------------------------------------------------- Ghep chan le: nguoi tim doi
    have = await count(c, `SELECT count(*)::int AS n FROM match_post WHERE type = 'PLAYER_FINDS_TEAM' AND status = 'OPEN' AND expires_at > now()`);
    added.playerPosts = 0;
    const posting = new Set(
      (await c.query(`SELECT author_user_id FROM match_post WHERE type = 'PLAYER_FINDS_TEAM' AND status = 'OPEN' AND expires_at > now()`)).rows.map((r) => Number(r.author_user_id))
    );
    const districts = (await c.query(`SELECT code FROM district WHERE code LIKE 'HN_%'`)).rows.map((r) => r.code);
    const authors = sample(players.filter((p) => !posting.has(p) && !DEMO_USERS.includes(p) && !teamOf(p)), 40);
    for (let i = 0; have < TARGET.playerPosts && i < authors.length; i++) {
      const u = authors[i];
      const prof = (await c.query(`SELECT skill_level, preferred_position, district_code FROM user_profile WHERE user_id = $1`, [u])).rows[0];
      const ds = [...new Set([prof.district_code || 'HN_CG', ...sample(districts, int(0, 2))])];
      const date = day(1 + (i % 7));
      const from = slotTime(date);
      const to = Math.min(toMin(from) + 180, 23 * 60);
      const ok = await attempt(c, 'nguoi tim doi', async () => {
        const p = (
          await c.query(
            `INSERT INTO match_post (type, author_user_id, district_code, district_codes, play_date, time_span, required_level, positions, content, expires_at, created_at)
             VALUES ('PLAYER_FINDS_TEAM', $1, $2, $3::varchar[], $4, int4range($5, $6), $7, $8::position_type[], $9, $10, $11) RETURNING id`,
            [u, ds[0], ds, date, toMin(from), to, prof.skill_level || 'INTERMEDIATE', [prof.preferred_position || 'ANY'],
              pick(PLAYER_NOTES), new Date(vnTime(date, '00:00').getTime() + to * 60e3), ago(int(1, 20))]
          )
        ).rows[0].id;
        // Doi truong tai khoan demo moi nguoi choi nay vao tran sap da cua doi
        if (i < 4) {
          const uid = DEMO_USERS[i % 2];
          const inv = (
            await c.query(
              `SELECT b.id FROM booking b JOIN booking_slot s ON s.booking_id = b.id
                WHERE b.user_id = $1 AND b.status = 'CONFIRMED' AND b.kind = 'SINGLE' AND lower(s.time_range) > now() + interval '3 hours'
                ORDER BY lower(s.time_range) LIMIT 1`,
              [uid]
            )
          ).rows[0];
          if (inv) {
            await c.query(
              `INSERT INTO join_request (post_id, requester_user_id, requester_team_id, message, status, kind, booking_id, expires_at, created_at)
               VALUES ($1, $2, $3, 'Đội mình đang thiếu người, mời bạn vào đá cùng!', 'PENDING', 'INVITE', $4, $5, $6)`,
              [p, uid, teamOf(uid), inv.id, vnTime(date, from), ago(1)]
            );
          }
        }
        return p;
      });
      if (ok) {
        have++;
        added.playerPosts++;
      }
    }

    // ---------------------------------------------------------------- Lich cua toi: don le sap da cua tai khoan demo
    added.myUpcoming = 0;
    for (const uid of DEMO_USERS) {
      let n = await count(
        c,
        `SELECT count(DISTINCT b.id)::int AS n FROM booking b JOIN booking_slot s ON s.booking_id = b.id
          WHERE b.user_id = $1 AND b.kind = 'SINGLE' AND b.status = 'CONFIRMED' AND lower(s.time_range) > now()`,
        [uid]
      );
      for (let k = 1; n < TARGET.myUpcoming && k <= 14; k += int(1, 3)) {
        const date = day(k);
        const start = slotTime(date);
        if (await attempt(c, 'lich cua toi', () => single(c, { userId: uid, teamId: teamOf(uid), fieldId: pick(cgFields).id, date, start, end: addMin(start, 90) }))) {
          n++;
          added.myUpcoming++;
        }
      }
    }

    // ---------------------------------------------------------------- Chu san Cau Giay: don 7 ngay toi (lich san, don dat)
    let cgN = await count(
      c,
      `SELECT count(DISTINCT b.id)::int AS n FROM booking b JOIN booking_slot s ON s.booking_id = b.id JOIN venue v ON v.id = b.venue_id
        WHERE v.owner_id = $1 AND s.status <> 'RELEASED' AND s.play_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7`,
      [CG]
    );
    added.cgWeek = 0;
    for (let i = 0; cgN < TARGET.cgWeek && i < 80; i++) {
      const date = day(i % 8);
      const start = pick(['06:00', '07:30', '16:00', ...EVENING]);
      if (vnTime(date, start) < new Date(Date.now() + 3600e3)) continue;
      const f = pick(cgFields);
      if (await attempt(c, 'don CG', () => single(c, { userId: pick(players), fieldId: f.id, date, start, end: addMin(start, 90), payFull: rand() < 0.3 }))) {
        cgN++;
        added.cgWeek++;
      }
    }

    // ---------------------------------------------------------------- Giai dau: day han dang ky, giai dang dien ra co tran sap toi
    const rolled = await c.query(
      `UPDATE tournament SET registration_deadline = (CURRENT_DATE + 7 + time '23:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
                             start_date = CURRENT_DATE + 10 + (id % 3)::int
        WHERE status = 'OPEN' AND registration_deadline < now() + interval '1 day' RETURNING id`
    );
    added.tournamentsRolled = rolled.rowCount;
    added.tournamentMatches = 0;
    const ongoing = (await c.query(`SELECT id, name, venue_id, field_id, format FROM tournament WHERE status = 'ONGOING'`)).rows;
    for (const t of ongoing) {
      // Tran da qua gio ma chua co ty so -> nhap ty so (BTC nhap muon)
      const late = (await c.query(`SELECT id FROM tournament_match WHERE tournament_id = $1 AND status = 'SCHEDULED' AND starts_at < now()`, [t.id])).rows;
      for (const m of late) {
        const s = [int(0, 4), int(0, 4)];
        if (t.format === 'KNOCKOUT' && s[0] === s[1]) s[0]++;
        await c.query(`UPDATE tournament_match SET home_score = $2, away_score = $3, status = 'PLAYED' WHERE id = $1`, [m.id, s[0], s[1]]);
      }
      if (t.format !== 'KNOCKOUT') continue;
      const future = await count(c, `SELECT count(*)::int AS n FROM tournament_match WHERE tournament_id = $1 AND status = 'SCHEDULED'`, [t.id]);
      if (future) continue;
      const last = (await c.query(`SELECT max(round) AS r FROM tournament_match WHERE tournament_id = $1`, [t.id])).rows[0].r;
      const ms = (await c.query(`SELECT * FROM tournament_match WHERE tournament_id = $1 AND round = $2 ORDER BY id`, [t.id, last])).rows;
      const winners = ms.map((m) => (m.home_score > m.away_score ? m.home_team_id : m.away_team_id));
      if (winners.length < 2) continue; // da co nha vo dich
      for (let i = 0; i + 1 < winners.length; i += 2) {
        const [home, away] = [Number(winners[i]), Number(winners[i + 1])];
        for (let k = 2; k < 8; k++) {
          const start = i % 4 ? '20:00' : '18:30';
          const lk = await attempt(c, 'tran giai', () =>
            lockSlot(c, { venueId: t.venue_id, fieldId: t.field_id, date: day(k), start, end: addMin(start, 90), note: `Giải ${t.name} · ${T[home].name} vs ${T[away].name}` })
          );
          if (!lk) continue;
          await c.query(
            `INSERT INTO tournament_match (tournament_id, round, home_team_id, away_team_id, booking_id, starts_at, status)
             VALUES ($1, $2, $3, $4, $5, $6, 'SCHEDULED')`,
            [t.id, last + 1, home, away, lk.id, lk.startsAt]
          );
          added.tournamentMatches++;
          for (const team of [home, away]) {
            await notify(c, T[team].captain, 'TOURNAMENT_SCHEDULE', `Giải ${t.name}: đã xếp vòng ${last + 1}`, `Đội gặp ${T[team === home ? away : home].name} ngày ${day(k).slice(8)}/${day(k).slice(5, 7)} lúc ${start}.`, 3);
          }
          break;
        }
      }
    }

    // ---------------------------------------------------------------- Khieu nai cua tai khoan demo (moi tai khoan toi thieu 3 phieu)
    const ADMIN = (await c.query(`SELECT id FROM app_user WHERE role = 'ADMIN' ORDER BY (email = 'admin@gmail.com') DESC, id LIMIT 1`)).rows[0].id;
    const TICKETS = [
      { subject: 'Đã chuyển khoản cọc nhưng đơn chưa xác nhận', status: 'NEW',
        content: 'Mình đã chuyển tiền cọc đúng nội dung nhưng sau 30 phút đơn vẫn ở trạng thái chờ thanh toán.' },
      { subject: 'Sân không bật đèn đúng giờ', status: 'NEED_INFO',
        content: 'Đội mình đặt ca tối nhưng 15 phút sau giờ đá sân mới bật đèn. Mong được hoàn một phần tiền sân.',
        msgs: ['Chào bạn, bạn gửi thêm ảnh hoặc video lúc sân chưa bật đèn để quản trị viên xác minh nhé.'] },
      { subject: 'Chủ sân thu thêm phí gửi xe', status: 'IN_PROGRESS',
        content: 'Sân ghi miễn phí gửi xe nhưng bảo vệ thu 10.000đ mỗi xe của cả đội.',
        msgs: ['Quản trị viên đã tiếp nhận và đang liên hệ chủ sân để xác minh.'] },
    ];
    added.complaints = 0;
    for (const uid of DEMO_USERS) {
      const n = await count(c, `SELECT count(*)::int AS n FROM complaint_ticket WHERE reporter_id = $1`, [uid]);
      const subjects = (await c.query(`SELECT subject FROM complaint_ticket WHERE reporter_id = $1`, [uid])).rows.map((r) => r.subject);
      const past = (
        await c.query(
          `SELECT b.id FROM booking b WHERE b.user_id = $1 AND b.kind = 'SINGLE' AND b.status = 'COMPLETED'
            ORDER BY b.created_at DESC LIMIT 3`,
          [uid]
        )
      ).rows;
      const todo = TICKETS.filter((t) => !subjects.includes(t.subject)).slice(0, Math.max(0, 3 - n));
      for (const [i, t] of todo.entries()) {
        const b = past[i % past.length];
        if (!b) break;
        const created = ago(24 * (i + 1) + int(1, 8));
        const r = await c.query(
          `INSERT INTO complaint_ticket (code, reporter_id, target_kind, target_id, booking_id, subject, content, status,
                                         assigned_admin_id, info_due_at, created_at)
           VALUES ($1, $2, 'BOOKING', $3, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [`TK-${rnd(8)}`, uid, b.id, t.subject, t.content, t.status, t.status === 'NEW' ? null : ADMIN,
            t.status === 'NEED_INFO' ? new Date(Date.now() + 48 * 3600e3) : null, created]
        );
        for (const [j, content] of (t.msgs || []).entries()) {
          await c.query(`INSERT INTO complaint_message (ticket_id, author_id, content, created_at) VALUES ($1, $2, $3, $4)`,
            [r.rows[0].id, ADMIN, content, new Date(created.getTime() + (j + 1) * 3 * 3600e3)]);
        }
        added.complaints++;
      }
    }

    // ---------------------------------------------------------------- Thong bao moi trong ngay
    added.notifications = 0;
    const fresh = async (uid, list) => {
      if (await count(c, `SELECT count(*)::int AS n FROM notification WHERE user_id = $1 AND created_at > now() - interval '1 day'`, [uid])) return;
      for (const [type, title, body, h, read] of list) {
        await notify(c, uid, type, title, body, h, read);
        added.notifications++;
      }
    };
    for (const uid of DEMO_USERS) {
      await fresh(uid, [
        ['MATCH_REQUEST', 'Có đội muốn nhận kèo', 'Một đội vừa gửi lời mời nhận kèo của đội bạn. Vào Cáp kèo để duyệt.', 1, false],
        ['JOIN_REQUEST', 'Có người xin vào đá ghép', 'Một người chơi xin 1 slot trong bài tuyển chân lẻ của đội.', 3, false],
        ['BOOKING_CONFIRMED', 'Đặt sân thành công', 'Đơn đặt sân sắp tới đã được xác nhận. Hẹn gặp bạn ở sân!', 6, false],
        ['MATCH_ACCEPTED', 'Kèo đã được chốt', 'Hai đội đã chốt kèo, nhóm chat trận đã được tạo.', 9, true],
      ]);
    }
    await fresh(CG, [
      ['OWNER_BOOKING_NEW', 'Có đơn đặt sân mới', 'Khách vừa đặt và cọc sân 7 tối nay.', 1, false],
      ['OWNER_BOOKING_NEW', 'Có đơn đặt sân mới', 'Một đội vừa đặt sân 5 sáng mai.', 4, false],
      ['REVIEW_NEW', 'Có đánh giá mới', 'Một khách vừa đánh giá cụm sân của bạn.', 10, true],
    ]);
    for (const a of admins) {
      await fresh(a, [
        ['COMPLAINT_NEW', 'Có khiếu nại mới', 'Một người chơi vừa gửi khiếu nại về đơn đặt sân.', 2, false],
        ['VENUE_SUBMITTED', 'Có cụm sân chờ duyệt', 'Một chủ sân vừa gửi cụm sân mới để duyệt.', 8, false],
      ]);
    }

    // Moc thoi gian sinh theo gio da (tin nhan, chot keo) khong duoc vuot qua hien tai
    // Doi ca nhom tin cua cuoc tro chuyen ve qua khu, giu nguyen thu tu (moi tin cach nhau 7 phut, tin cuoi 5 phut truoc)
    await c.query(
      `WITH conv AS (SELECT DISTINCT conversation_id FROM message WHERE created_at > now()),
            seq AS (SELECT m.id, row_number() OVER (PARTITION BY m.conversation_id ORDER BY m.id DESC) - 1 AS k
                      FROM message m JOIN conv ON conv.conversation_id = m.conversation_id)
       UPDATE message m SET created_at = now() - interval '5 minutes' - seq.k * interval '7 minutes'
         FROM seq WHERE seq.id = m.id`
    );
    // Loi moi khong duoc con han sau gio da cua tran duoc moi
    await c.query(
      `UPDATE join_request jr SET expires_at = s.starts_at
         FROM (SELECT booking_id, min(lower(time_range)) AS starts_at FROM booking_slot GROUP BY booking_id) s
        WHERE jr.kind = 'INVITE' AND jr.status = 'PENDING' AND s.booking_id = jr.booking_id AND jr.expires_at > s.starts_at`
    );
    await c.query(
      `UPDATE match_post SET content = 'Tìm đối trình độ tương đương, đá vui vẻ không cay cú.'
        WHERE type = 'TEAM_FINDS_TEAM' AND status = 'OPEN' AND coalesce(content, '') = ''`
    );
    await c.query(`UPDATE conversation SET created_at = now() - interval '1 hour' WHERE created_at > now()`);
    await c.query(`UPDATE conversation_member SET joined_at = now() - interval '1 hour' WHERE joined_at > now()`);
    await c.query(`UPDATE join_request SET responded_at = now() - interval '1 hour' WHERE responded_at > now()`);
    await c.query(`UPDATE join_request SET created_at = now() - interval '2 hours' WHERE created_at > now()`);
    await c.query(`UPDATE match_post SET closed_at = now() - interval '1 hour' WHERE closed_at > now()`);
    await c.query(`UPDATE match_participant SET joined_at = now() - interval '1 hour' WHERE joined_at > now()`);
  });
  console.log('Da them:', added);
  if (skipped.length) {
    const counts = {};
    for (const s of skipped) {
      const k = s.split(':')[0];
      counts[k] = (counts[k] || 0) + 1;
    }
    console.log(`Bo qua ${skipped.length} lan thu (trung lich / ngoai gio mo cua):`, counts);
  }
  console.log('Lam moi du lieu demo xong');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
