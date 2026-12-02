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
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS handover_photos JSONB DEFAULT '[]'::jsonb;`
    );
    await pool.query(
      `UPDATE orders SET handover_photos = '[]'::jsonb WHERE handover_photos IS NULL;`
    );
    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_claims (
        id VARCHAR(64) PRIMARY KEY,
        order_id VARCHAR(64) NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
        product_id VARCHAR(64) NOT NULL,
        seller_id VARCHAR(64) NOT NULL,
        buyer_id VARCHAR(64) NOT NULL,
        claim_type VARCHAR(24) NOT NULL,
        product_buy_price NUMERIC NOT NULL,
        requested_amount NUMERIC NOT NULL,
        description TEXT NOT NULL,
        seller_photos JSONB NOT NULL DEFAULT '[]'::jsonb,
        status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
        admin_reason TEXT,
        reviewed_by VARCHAR(64),
        reviewed_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_order_claims_active
      ON order_claims (order_id) WHERE status IN ('PENDING', 'APPROVED');
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_order_claims_status_created
      ON order_claims (status, created_at DESC);
    `);
    console.log(`✓ [${name}] handover_photos & order_claims migrated.`);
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
