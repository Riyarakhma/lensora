
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(
  path.join(__dirname, "../lensora.db")
);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// Tabel pelanggan
db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    address TEXT,
    identity_number TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Tabel penyewaan
db.exec(`
  CREATE TABLE IF NOT EXISTS rentals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rental_code TEXT NOT NULL UNIQUE,
    customer_id INTEGER NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    total_amount REAL DEFAULT 0,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id)
  );
`);

// Tabel detail kamera yang disewa
db.exec(`
  CREATE TABLE IF NOT EXISTS rental_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rental_id INTEGER NOT NULL,
    camera_id INTEGER NOT NULL,
    camera_name TEXT NOT NULL,
    quantity INTEGER DEFAULT 1,
    daily_rate REAL NOT NULL,
    subtotal REAL NOT NULL,
    FOREIGN KEY (rental_id) REFERENCES rentals(id)
  );
`);

// Tabel pembayaran
db.exec(`
  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rental_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    payment_method TEXT,
    payment_status TEXT DEFAULT 'unpaid',
    payment_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (rental_id) REFERENCES rentals(id)
  );
`);

// Migrasi: tandai unit yang stoknya sudah dikembalikan ke cloud-service
const itemColumns = db.prepare("PRAGMA table_info(rental_items)").all();

if (!itemColumns.some((column) => column.name === "released")) {
  db.exec("ALTER TABLE rental_items ADD COLUMN released INTEGER DEFAULT 0");
}

// Migrasi: catatan admin (alasan menolak, dsb.) yang boleh dibaca pelanggan
const rentalColumns = db.prepare("PRAGMA table_info(rentals)").all();

if (!rentalColumns.some((column) => column.name === "admin_note")) {
  db.exec("ALTER TABLE rentals ADD COLUMN admin_note TEXT");
}

console.log("LENSORA DATABASE READY!");

module.exports = db;
