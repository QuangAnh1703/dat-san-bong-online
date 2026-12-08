'use strict';
// Bu tien coc cho du lieu demo cu: cac don seed truoc day chi co bank_transaction (MOCK, APPLIED) ma
// khong co dong payment, nen bao cao chu san hien "Tien coc da thu" = 0. Script tao payment SUCCESS
// + payment_transaction cho tung don nhu luong SePay that. Chay bao nhieu lan cung khong cong trung.
// Chay tay: node src/db/backfill-payments.js
const { pool, withTransaction } = require('../db');

async function backfillPayments(c) {
  const pm = await c.query(
    `INSERT INTO payment (booking_id, method, status, amount, provider_ref, provider_txn_no, paid_at, created_at, updated_at)
     SELECT bt.booking_id, 'SEPAY', 'SUCCESS', sum(bt.amount), 'QR-' || b.code,
            (array_agg(bt.provider_txn_id ORDER BY bt.transaction_at))[1], max(bt.transaction_at),
            min(bt.transaction_at), max(bt.transaction_at)
       FROM bank_transaction bt
       JOIN booking b ON b.id = bt.booking_id
      WHERE bt.provider = 'MOCK' AND bt.status = 'APPLIED'
        AND NOT EXISTS (SELECT 1 FROM payment p WHERE p.booking_id = bt.booking_id)
      GROUP BY bt.booking_id, b.code
     HAVING sum(bt.amount) > 0
     ON CONFLICT (provider_ref) DO NOTHING
     RETURNING id, booking_id`
  );
  if (!pm.rowCount) return 0;
  await c.query(
    `INSERT INTO payment_transaction (payment_id, type, amount, provider, provider_txn_no, response_code, signature_valid, raw_payload)
     SELECT p.id, 'DEPOSIT', bt.amount, 'SEPAY', bt.provider_txn_id, 'IN', TRUE, jsonb_build_object('mock', true, 'backfill', true)
       FROM payment p
       JOIN bank_transaction bt ON bt.booking_id = p.booking_id AND bt.provider = 'MOCK' AND bt.status = 'APPLIED'
      WHERE p.id = ANY($1)
     ON CONFLICT (provider, provider_txn_no, type) DO NOTHING`,
    [pm.rows.map((r) => r.id)]
  );
  return pm.rowCount;
}

module.exports = { backfillPayments };

if (require.main === module) {
  withTransaction(async (c) => {
    const n = await backfillPayments(c);
    console.log(`Da bu tien coc cho ${n} don`);
  })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
