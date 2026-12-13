
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");
const auth = require("./auth");

const app = express();

app.use(cors());
app.use(express.json());

// ===============================
// AKSES: pelanggan masuk lewat katalog, admin lewat /admin
// ===============================

// Halaman utama = katalog (pelanggan); pintu admin = /admin
app.get("/", (req, res) => res.redirect("/katalog.html"));
app.get("/admin", (req, res) => {
  res.redirect(auth.isAdmin(req) ? "/index.html" : "/login.html");
});

// Halaman & skrip admin terkunci sebelum berkas statis disajikan
app.use(auth.guardAdminFiles);
app.use(express.static("public", { index: false }));

// Login / logout / status sesi
app.use("/api/admin", auth.router);

// Semua API lain terkunci (default-deny), kecuali yang dipakai pelanggan
app.use("/api", (req, res, next) => {
  const open =
    (req.method === "POST" && (req.path === "/orders" || req.path === "/orders/track")) ||
    (req.method === "GET" && req.path === "/catalog");
  return open ? next() : auth.requireAdmin(req, res, next);
});

// Modul penyewaan + katalog (memanggil cloud-service lewat HTTP)
app.use("/api", require("./rentals"));

// ===============================
// HALAMAN UTAMA
// ===============================

app.get("/health", (req, res) => {
  res.json({
    application: "LENSORA",
    service: "Rental Management API",
    status: "running"
  });
});

app.get("/api/customers", (req, res) => {
  const customers = db.prepare(
    "SELECT * FROM customers ORDER BY id DESC"
  ).all();

  res.json(customers);
});

// ===============================
// DETAIL PELANGGAN
// ===============================

app.get("/api/customers/:id", (req, res) => {
  const customer = db.prepare(
    "SELECT * FROM customers WHERE id = ?"
  ).get(req.params.id);

  if (!customer) {
    return res.status(404).json({
      message: "Pelanggan tidak ditemukan"
    });
  }

  res.json(customer);
});

// ===============================
// TAMBAH PELANGGAN
// ===============================

app.post("/api/customers", (req, res) => {
  const {
    name,
    phone,
    email,
    address,
    identity_number
  } = req.body;

  if (!name || !phone) {
    return res.status(400).json({
      message: "Nama dan nomor telepon wajib diisi"
    });
  }

  try {
    const result = db.prepare(`
      INSERT INTO customers
      (name, phone, email, address, identity_number)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      name.trim(),
      phone.trim(),
      email || null,
      address || null,
      identity_number || null
    );

    const customer = db.prepare(
      "SELECT * FROM customers WHERE id = ?"
    ).get(result.lastInsertRowid);

    res.status(201).json({
      message: "Pelanggan berhasil ditambahkan",
      data: customer
    });

  } catch (error) {
    res.status(500).json({
      message: "Gagal menyimpan pelanggan"
    });
  }
});

// ===============================
// EDIT PELANGGAN
// ===============================

app.put("/api/customers/:id", (req, res) => {
  const {
    name,
    phone,
    email,
    address,
    identity_number
  } = req.body;

  if (!name || !phone) {
    return res.status(400).json({
      message: "Nama dan nomor telepon wajib diisi"
    });
  }

  const existing = db.prepare(
    "SELECT id FROM customers WHERE id = ?"
  ).get(req.params.id);

  if (!existing) {
    return res.status(404).json({
      message: "Pelanggan tidak ditemukan"
    });
  }

  db.prepare(`
    UPDATE customers
    SET name = ?,
        phone = ?,
        email = ?,
        address = ?,
        identity_number = ?
    WHERE id = ?
  `).run(
    name.trim(),
    phone.trim(),
    email || null,
    address || null,
    identity_number || null,
    req.params.id
  );

  res.json({
    message: "Pelanggan berhasil diperbarui"
  });
});

// ===============================
// HAPUS PELANGGAN
// ===============================

app.delete("/api/customers/:id", (req, res) => {
  let result;

  try {
    result = db.prepare(
      "DELETE FROM customers WHERE id = ?"
    ).run(req.params.id);
  } catch (error) {
    if (String(error.code).startsWith("SQLITE_CONSTRAINT")) {
      return res.status(409).json({
        message: "Pelanggan masih memiliki riwayat penyewaan dan tidak bisa dihapus"
      });
    }

    throw error;
  }

  if (result.changes === 0) {
    return res.status(404).json({
      message: "Pelanggan tidak ditemukan"
    });
  }

  res.json({
    message: "Pelanggan berhasil dihapus"
  });
});

// ===============================
// MENJALANKAN SERVER
// ===============================

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log(`LENSORA running at http://localhost:${PORT}`);
  console.log(auth.locked()
    ? "Admin: terkunci kata sandi (ADMIN_PASSWORD aktif)"
    : "Admin: terbuka di http://localhost:" + PORT + "/admin (isi ADMIN_PASSWORD di .env untuk mengunci)");
});
