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

if (process.env.SUPABASE_DIRECT_URL) {
  targets.push({ name: "Supabase Cloud", url: process.env.SUPABASE_DIRECT_URL });
}

async function migrateTarget(name, connectionString) {
  const pool = new Pool({ connectionString });
  try {
    await pool.query(
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS commission_fee NUMERIC DEFAULT 0;`
    );
    await pool.query(
      `UPDATE orders SET commission_fee = 0 WHERE commission_fee IS NULL;`
    );
    console.log(`✓ [${name}] Column orders.commission_fee ensured.`);
  } finally {
    await pool.end();
  }
}

(async () => {
  for (const t of targets) {
    await migrateTarget(t.name, t.url);
  }
})().catch((err) => {
  console.error("Migration failed:", err);
  process.exitCode = 1;
});
