const fs = require("fs");
const { Pool } = require("pg");

for (const f of [".env.local", ".env"]) {
  if (fs.existsSync(f)) process.loadEnvFile(f);
}

const localUrl =
  process.env.DATABASE_URL ||
  `postgresql://${process.env.DB_USER || "postgres"}:${encodeURIComponent(
    process.env.DB_PASSWORD || "123"
  )}@${process.env.DB_HOST || "localhost"}:${process.env.DB_PORT || 5432}/${
    process.env.DB_NAME || "trypedia_db"
  }`;

const targets = [{ name: "Local PostgreSQL", url: localUrl }];
if (process.argv[2]) {
  targets.push({ name: "Supabase Cloud", url: process.argv[2] });
}

async function migrate(name, connectionString) {
  const pool = new Pool({ connectionString });
  try {
    await pool.query(
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS voucher_code VARCHAR(64);`
    );
    await pool.query(
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS voucher_discount NUMERIC(12, 2) DEFAULT 0;`
    );
    await pool.query(
      `UPDATE orders SET voucher_discount = 0 WHERE voucher_discount IS NULL;`
    );
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_user_voucher_active
      ON orders (user_id, voucher_code)
      WHERE voucher_code IS NOT NULL AND status <> 'DIBATALKAN';
    `);
    console.log(`✓ [${name}] voucher_code, voucher_discount & unique active voucher index migrated.`);
  } finally {
    await pool.end();
  }
}

(async () => {
  for (const t of targets) {
    await migrate(t.name, t.url);
  }
})().catch((err) => {
  console.error("Migration error:", err);
  process.exitCode = 1;
});
