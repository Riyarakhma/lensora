
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cameras (
      id SERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      brand VARCHAR(80) NOT NULL,
      category VARCHAR(60) DEFAULT 'Camera',
      daily_rate NUMERIC(12,2) NOT NULL,
      stock INTEGER NOT NULL DEFAULT 1,
      image_url TEXT,
      description TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  console.log("LENSORA CAMERA DATABASE READY!");
}

module.exports = { pool, initDb };
