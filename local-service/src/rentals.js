// =====================================================
// MODUL PENYEWAAN & PESANAN
// Data penyewaan disimpan di SQLite (local-service).
// Data kamera & stok ada di cloud-service, jadi setiap
// transaksi memanggil cloud-service lewat HTTP REST.
//
// Siklus status:
//   pending  --setujui-->  active  --kembalikan-->  returned
//   pending  --tolak---->  rejected
//   pending/active --batalkan--> cancelled
//
// Stok di cloud-service HANYA berkurang saat pesanan disetujui
// (pending -> active) dan kembali saat selesai / dibatalkan.
// =====================================================

const express = require("express");
const crypto = require("crypto");

const db = require("./db");
const cloud = require("./cloud");

const router = express.Router();

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 10;
const MAX_DAYS = 30;
const MAX_PENDING_PER_CUSTOMER = 3;

const STATUS_LABEL = {
  pending: "menunggu konfirmasi",
  active: "sedang disewa",
  returned: "selesai",
  rejected: "ditolak",
  cancelled: "dibatalkan"
};

// status tujuan -> status asal yang diizinkan
const TRANSITIONS = {
  active: ["pending"],
  rejected: ["pending"],
  returned: ["active"],
  cancelled: ["pending", "active"]
};

// id penyewaan yang sedang diproses (mencegah klik ganda / dua admin sekaligus)
const inflight = new Set();

// ---------- helper umum ----------

function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const time = Date.parse(value + "T00:00:00Z");

  return Number.isNaN(time) ? null : time;
}

// Tanggal hari ini menurut jam server (bukan UTC), format YYYY-MM-DD
function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");

  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(day, days) {
  return new Date(parseDay(day) + days * DAY_MS).toISOString().slice(0, 10);
}

function makeRentalCode() {
  const today = localToday().replace(/-/g, "");
  const random = crypto.randomBytes(3).toString("hex").toUpperCase();

  return `LNS-${today}-${random}`;
}

function cleanText(value, max) {
  if (typeof value !== "string") {
    return "";
  }

  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

// 0812-3456-7890 / +62 812 3456 7890 / 62812... -> 081234567890
function normalizePhone(value) {
  const raw = String(value || "").trim();

  if (!raw || !/^[0-9+\-\s()]+$/.test(raw)) {
    return "";
  }

  let digits = raw.replace(/\D/g, "");

  if (digits.startsWith("62")) {
    digits = "0" + digits.slice(2);
  } else if (digits.startsWith("8")) {
    digits = "0" + digits;
  }

  return digits.length >= 9 && digits.length <= 15 ? digits : "";
}

// Ubah error dari cloud-service menjadi respons yang jelas untuk klien
function sendCloudError(res, error) {
  if (!(error instanceof cloud.CloudError)) {
    console.error("RENTAL ERROR:", error);

    return res.status(500).json({
      message: "Terjadi kesalahan pada server."
    });
  }

  if (error.status === 0) {
    return res.status(503).json({
      message: "Layanan katalog (cloud-service) sedang tidak dapat dihubungi."
    });
  }

  if (error.status === 404) {
    return res.status(404).json({ message: error.message });
  }

  if (error.status === 409) {
    return res.status(409).json({
      message: error.message,
      available: error.details.available
    });
  }

  res.status(502).json({
    message: "Layanan katalog menolak permintaan: " + error.message
  });
}

function rentalDays(rental) {
  return Math.max(
    1,
    Math.round((parseDay(rental.end_date) - parseDay(rental.start_date)) / DAY_MS)
  );
}

function loadRental(id) {
  const rental = db.prepare(`
    SELECT r.*, c.name AS customer_name, c.phone AS customer_phone
    FROM rentals r
    JOIN customers c ON c.id = r.customer_id
    WHERE r.id = ?
  `).get(id);

  if (!rental) {
    return null;
  }

  rental.items = db.prepare(
    "SELECT * FROM rental_items WHERE rental_id = ? ORDER BY id"
  ).all(id);

  rental.days = rentalDays(rental);

  return rental;
}

// Bentuk yang aman ditampilkan ke pelanggan (tanpa data pribadi)
function publicOrder(rental) {
  return {
    code: rental.rental_code,
    status: rental.status,
    start_date: rental.start_date,
    end_date: rental.end_date,
    days: rental.days,
    total_amount: rental.total_amount,
    admin_note: rental.admin_note || null,
    created_at: rental.created_at,
    items: rental.items.map((item) => ({
      camera_name: item.camera_name,
      quantity: item.quantity,
      daily_rate: item.daily_rate,
      subtotal: item.subtotal
    }))
  };
}

// Gabungkan kamera yang sama, pastikan jumlah bilangan bulat >= 1
// Hasil: { error } atau { wanted: Map(cameraId -> quantity) }
function mergeItems(rawItems) {
  if (!Array.isArray(rawItems) || !rawItems.length || rawItems.length > MAX_ITEMS) {
    return { error: `Pilih 1 sampai ${MAX_ITEMS} kamera` };
  }

  const wanted = new Map();

  for (const item of rawItems) {
    const cameraId = Number(item && item.camera_id);
    const quantity = Number(item && item.quantity);

    if (
      !Number.isInteger(cameraId) || cameraId < 1 ||
      !Number.isInteger(quantity) || quantity < 1
    ) {
      return { error: "Data kamera atau jumlah unit tidak valid" };
    }

    wanted.set(cameraId, (wanted.get(cameraId) || 0) + quantity);
  }

  return { wanted };
}

// Ambil harga & nama dari cloud-service (GET) dan pastikan stok cukup.
// Harga selalu dari cloud, bukan dari klien.
async function buildLines(wanted, days) {
  const lines = [];

  for (const [cameraId, quantity] of wanted) {
    const camera = await cloud.getCamera(cameraId);
    const rate = Number(camera.daily_rate);

    if (camera.stock < quantity) {
      throw new cloud.CloudError(
        `Stok ${camera.name} tidak cukup (tersisa ${camera.stock})`,
        409,
        { available: camera.stock }
      );
    }

    lines.push({
      camera_id: cameraId,
      camera_name: camera.name,
      quantity,
      daily_rate: rate,
      subtotal: rate * quantity * days
    });
  }

  return lines;
}

// Kembalikan stok tiap unit ke cloud-service (aman diulang: ditandai per item)
async function releaseRentalItems(rentalId) {
  const items = db.prepare(
    "SELECT * FROM rental_items WHERE rental_id = ? AND released = 0"
  ).all(rentalId);

  for (const item of items) {
    try {
      await cloud.releaseStock(item.camera_id, item.quantity);
    } catch (error) {
      // Kamera sudah dihapus dari katalog: tidak ada stok yang perlu dikembalikan
      if (!(error instanceof cloud.CloudError && error.status === 404)) {
        throw error;
      }
    }

    db.prepare(
      "UPDATE rental_items SET released = 1 WHERE id = ?"
    ).run(item.id);
  }
}

// Batalkan reservasi yang sudah terlanjur dibuat bila transaksi gagal di tengah jalan
async function rollbackReservations(reserved) {
  for (const item of reserved) {
    try {
      await cloud.releaseStock(item.camera_id, item.quantity);
    } catch (error) {
      console.error(
        `ROLLBACK GAGAL kamera ${item.camera_id} x${item.quantity}:`,
        error.message
      );
    }
  }
}

// Kurangi stok semua item (POST reserve). Gagal di tengah -> yang sudah
// dikurangi dikembalikan lagi, lalu error dilempar dengan pesan yang jelas.
async function reserveAll(items) {
  const reserved = [];

  try {
    for (const item of items) {
      try {
        await cloud.reserveStock(item.camera_id, item.quantity);
        reserved.push(item);
      } catch (error) {
        if (error instanceof cloud.CloudError && error.status === 409) {
          throw new cloud.CloudError(
            `Stok ${item.camera_name} tidak cukup (tersisa ${error.details.available ?? 0})`,
            409,
            { available: error.details.available }
          );
        }

        if (error instanceof cloud.CloudError && error.status === 404) {
          throw new cloud.CloudError(
            `${item.camera_name} sudah tidak ada di katalog`,
            404
          );
        }

        throw error;
      }
    }
  } catch (error) {
    await rollbackReservations(reserved);
    throw error;
  }

  return reserved;
}

function insertItems(rentalId, lines, released) {
  const insertItem = db.prepare(`
    INSERT INTO rental_items
    (rental_id, camera_id, camera_name, quantity, daily_rate, subtotal, released)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const line of lines) {
    insertItem.run(
      rentalId,
      line.camera_id,
      line.camera_name,
      line.quantity,
      line.daily_rate,
      line.subtotal,
      released
    );
  }
}

// ---------- GET /api/rentals ----------

router.get("/rentals", (req, res) => {
  const status = String(req.query.status || "").trim();
  const keyword = String(req.query.q || "").trim().toLowerCase();

  const rows = db.prepare(`
    SELECT r.*, c.name AS customer_name, c.phone AS customer_phone
    FROM rentals r
    JOIN customers c ON c.id = r.customer_id
    ORDER BY r.id DESC
  `).all();

  const itemStmt = db.prepare(
    "SELECT * FROM rental_items WHERE rental_id = ? ORDER BY id"
  );

  const result = rows
    .filter((row) => !status || row.status === status)
    .filter((row) =>
      !keyword ||
      row.rental_code.toLowerCase().includes(keyword) ||
      row.customer_name.toLowerCase().includes(keyword)
    )
    .map((row) => ({
      ...row,
      items: itemStmt.all(row.id),
      days: rentalDays(row)
    }));

  res.json(result);
});

// ---------- GET /api/rentals/:id ----------

router.get("/rentals/:id", (req, res) => {
  const rental = loadRental(req.params.id);

  if (!rental) {
    return res.status(404).json({ message: "Penyewaan tidak ditemukan" });
  }

  res.json(rental);
});

// ---------- POST /api/rentals  (admin membuat penyewaan langsung aktif) ----------

router.post("/rentals", async (req, res) => {
  const { customer_id, start_date, end_date, notes } = req.body || {};

  // 1. Validasi input

  const start = parseDay(start_date);
  const end = parseDay(end_date);

  if (!Number.isInteger(Number(customer_id))) {
    return res.status(400).json({ message: "Pelanggan wajib dipilih" });
  }

  if (start === null || end === null) {
    return res.status(400).json({
      message: "Tanggal mulai dan tanggal kembali wajib diisi (YYYY-MM-DD)"
    });
  }

  if (end < start) {
    return res.status(400).json({
      message: "Tanggal kembali tidak boleh sebelum tanggal mulai"
    });
  }

  const merged = mergeItems(req.body && req.body.items);

  if (merged.error) {
    return res.status(400).json({ message: merged.error });
  }

  // 2. Cek pelanggan (SQLite)

  const customer = db.prepare(
    "SELECT id FROM customers WHERE id = ?"
  ).get(Number(customer_id));

  if (!customer) {
    return res.status(404).json({ message: "Pelanggan tidak ditemukan" });
  }

  const days = Math.max(1, Math.round((end - start) / DAY_MS));
  let lines;
  let reserved = [];

  try {
    // 3. Harga & stok dari cloud-service (GET), 4. kurangi stok (POST reserve)
    lines = await buildLines(merged.wanted, days);
    reserved = await reserveAll(lines);
  } catch (error) {
    return sendCloudError(res, error);
  }

  // 5. Simpan ke SQLite dalam satu transaksi

  try {
    const total = lines.reduce((sum, line) => sum + line.subtotal, 0);

    const rentalId = db.transaction(() => {
      const id = db.prepare(`
        INSERT INTO rentals
        (rental_code, customer_id, start_date, end_date, status, total_amount, notes)
        VALUES (?, ?, ?, ?, 'active', ?, ?)
      `).run(
        makeRentalCode(),
        customer.id,
        start_date,
        end_date,
        total,
        cleanText(notes, 300) || null
      ).lastInsertRowid;

      insertItems(id, lines, 0);

      return id;
    })();

    res.status(201).json({
      message: "Penyewaan berhasil dibuat",
      data: loadRental(rentalId)
    });

  } catch (error) {
    console.error("SAVE RENTAL ERROR:", error);

    // Database gagal: kembalikan stok yang sudah dikurangi
    await rollbackReservations(reserved);

    res.status(500).json({ message: "Gagal menyimpan penyewaan" });
  }
});

// ---------- POST /api/orders  (pesanan dari katalog, tanpa login) ----------
// Pelanggan tidak punya akun. Pesanan berstatus "pending" dan BELUM
// mengurangi stok; admin yang menyetujui atau menolaknya.

router.post("/orders", async (req, res) => {
  const body = req.body || {};

  const name = cleanText(body.name, 80);
  const phone = normalizePhone(body.phone);
  const notes = cleanText(body.notes, 300) || null;
  const startDate = String(body.start_date || "");
  const days = Number(body.days);

  // 1. Validasi (pesan per kolom supaya formulir bisa menandai kolom yang salah)

  const errors = {};

  if (name.length < 2) {
    errors.name = "Nama lengkap wajib diisi (minimal 2 huruf).";
  }

  if (!phone) {
    errors.phone = "Masukkan nomor HP yang valid, contoh 081234567890.";
  }

  const start = parseDay(startDate);
  const today = localToday();

  if (start === null) {
    errors.start_date = "Tanggal mulai sewa wajib diisi.";
  } else if (startDate < today) {
    errors.start_date = "Tanggal mulai tidak boleh sebelum hari ini.";
  } else if (start > parseDay(addDays(today, 365))) {
    errors.start_date = "Tanggal mulai terlalu jauh. Pilih maksimal 1 tahun ke depan.";
  }

  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    errors.days = `Lama sewa harus 1 sampai ${MAX_DAYS} hari.`;
  }

  const merged = mergeItems(body.items);

  if (merged.error) {
    errors.items = merged.error;
  }

  if (Object.keys(errors).length) {
    return res.status(400).json({
      message: Object.values(errors)[0],
      errors
    });
  }

  // 2. Cari pelanggan berdasarkan nomor HP (data pelanggan lama tidak diubah)

  const existing = db.prepare("SELECT id, phone FROM customers").all()
    .find((row) => normalizePhone(row.phone) === phone);

  if (existing) {
    const pending = db.prepare(
      "SELECT COUNT(*) AS n FROM rentals WHERE customer_id = ? AND status = 'pending'"
    ).get(existing.id).n;

    if (pending >= MAX_PENDING_PER_CUSTOMER) {
      return res.status(429).json({
        message: `Kamu masih punya ${pending} pesanan yang menunggu konfirmasi. Tunggu admin memprosesnya dulu.`
      });
    }
  }

  // 3. Harga & stok dari cloud-service. Stok belum dikurangi.

  let lines;

  try {
    lines = await buildLines(merged.wanted, days);
  } catch (error) {
    return sendCloudError(res, error);
  }

  // 4. Simpan pelanggan (bila baru) + pesanan dalam satu transaksi

  try {
    const total = lines.reduce((sum, line) => sum + line.subtotal, 0);

    const rentalId = db.transaction(() => {
      const customerId = existing
        ? existing.id
        : db.prepare("INSERT INTO customers (name, phone) VALUES (?, ?)")
            .run(name, phone).lastInsertRowid;

      const id = db.prepare(`
        INSERT INTO rentals
        (rental_code, customer_id, start_date, end_date, status, total_amount, notes)
        VALUES (?, ?, ?, ?, 'pending', ?, ?)
      `).run(
        makeRentalCode(),
        customerId,
        startDate,
        addDays(startDate, days),
        total,
        notes
      ).lastInsertRowid;

      // released = 1: belum ada stok yang ditahan untuk pesanan ini
      insertItems(id, lines, 1);

      return id;
    })();

    res.status(201).json({
      message: "Pesanan terkirim. Admin akan mengonfirmasi.",
      data: publicOrder(loadRental(rentalId))
    });

  } catch (error) {
    console.error("SAVE ORDER ERROR:", error);
    res.status(500).json({ message: "Gagal menyimpan pesanan. Coba lagi." });
  }
});

// ---------- POST /api/orders/track  (pelanggan cek status pesanan) ----------
// Kode pesanan + nomor HP harus cocok. Nomor dikirim lewat body (bukan URL).

router.post("/orders/track", (req, res) => {
  const body = req.body || {};
  const code = cleanText(body.code, 40).toUpperCase();
  const phone = normalizePhone(body.phone);

  const notFound = {
    message: "Pesanan tidak ditemukan. Periksa kode pesanan dan nomor HP."
  };

  if (!code || !phone) {
    return res.status(404).json(notFound);
  }

  const row = db.prepare(`
    SELECT r.id, c.phone AS customer_phone
    FROM rentals r
    JOIN customers c ON c.id = r.customer_id
    WHERE r.rental_code = ?
  `).get(code);

  if (!row || normalizePhone(row.customer_phone) !== phone) {
    return res.status(404).json(notFound);
  }

  res.json(publicOrder(loadRental(row.id)));
});

// ---------- PUT /api/rentals/:id  (ubah status) ----------
//   active    = setujui pesanan (stok dikurangi)
//   rejected  = tolak pesanan
//   returned  = kamera dikembalikan (stok kembali)
//   cancelled = batalkan (stok kembali bila sudah dikurangi)

router.put("/rentals/:id", async (req, res) => {
  const status = req.body && req.body.status;
  const adminNote = cleanText(req.body && req.body.admin_note, 200) || null;

  if (!Object.prototype.hasOwnProperty.call(TRANSITIONS, status)) {
    return res.status(400).json({
      message: "Status harus 'active', 'rejected', 'returned', atau 'cancelled'"
    });
  }

  const rental = loadRental(req.params.id);

  if (!rental) {
    return res.status(404).json({ message: "Penyewaan tidak ditemukan" });
  }

  if (!TRANSITIONS[status].includes(rental.status)) {
    return res.status(409).json({
      message: `Penyewaan ini berstatus "${STATUS_LABEL[rental.status]}", jadi tidak bisa diubah ke "${STATUS_LABEL[status]}".`
    });
  }

  if (inflight.has(rental.id)) {
    return res.status(409).json({
      message: "Penyewaan ini sedang diproses. Tunggu sebentar."
    });
  }

  inflight.add(rental.id);

  try {
    if (status === "active") {
      // Setujui: kurangi stok di cloud-service lebih dulu
      let reserved;

      try {
        reserved = await reserveAll(rental.items);
      } catch (error) {
        return sendCloudError(res, error);
      }

      try {
        db.transaction(() => {
          db.prepare(
            "UPDATE rentals SET status = 'active', admin_note = ? WHERE id = ?"
          ).run(adminNote, rental.id);

          db.prepare(
            "UPDATE rental_items SET released = 0 WHERE rental_id = ?"
          ).run(rental.id);
        })();
      } catch (error) {
        console.error("APPROVE RENTAL ERROR:", error);
        await rollbackReservations(reserved);

        return res.status(500).json({ message: "Gagal menyimpan persetujuan" });
      }

    } else {
      // Tolak / kembalikan / batalkan: kembalikan stok bila ada yang ditahan
      try {
        await releaseRentalItems(rental.id);
      } catch (error) {
        return sendCloudError(res, error);
      }

      db.prepare(
        "UPDATE rentals SET status = ?, admin_note = COALESCE(?, admin_note) WHERE id = ?"
      ).run(status, adminNote, rental.id);
    }
  } finally {
    inflight.delete(rental.id);
  }

  const messages = {
    active: "Pesanan disetujui, stok kamera dikurangi",
    rejected: "Pesanan ditolak",
    returned: "Kamera dikembalikan, stok diperbarui",
    cancelled: "Penyewaan dibatalkan, stok diperbarui"
  };

  res.json({
    message: messages[status],
    data: loadRental(rental.id)
  });
});

// ---------- DELETE /api/rentals/:id ----------

router.delete("/rentals/:id", async (req, res) => {
  const rental = loadRental(req.params.id);

  if (!rental) {
    return res.status(404).json({ message: "Penyewaan tidak ditemukan" });
  }

  if (inflight.has(rental.id)) {
    return res.status(409).json({
      message: "Penyewaan ini sedang diproses. Tunggu sebentar."
    });
  }

  // Penyewaan yang masih aktif: stok dikembalikan dulu sebelum data dihapus
  if (rental.status === "active") {
    try {
      await releaseRentalItems(rental.id);
    } catch (error) {
      return sendCloudError(res, error);
    }
  }

  db.transaction(() => {
    db.prepare("DELETE FROM payments WHERE rental_id = ?").run(rental.id);
    db.prepare("DELETE FROM rental_items WHERE rental_id = ?").run(rental.id);
    db.prepare("DELETE FROM rentals WHERE id = ?").run(rental.id);
  })();

  res.json({ message: "Penyewaan berhasil dihapus" });
});

// ---------- GET /api/catalog  (katalog kamera lewat cloud-service) ----------

router.get("/catalog", async (req, res) => {
  try {
    res.json(await cloud.listCameras());
  } catch (error) {
    sendCloudError(res, error);
  }
});

// ---------- GET /api/integration/status ----------

router.get("/integration/status", async (req, res) => {
  const startedAt = Date.now();

  try {
    const health = await cloud.health();

    res.json({
      cloud_service: "online",
      cloud_url: cloud.CLOUD_API_URL,
      latency_ms: Date.now() - startedAt,
      detail: health
    });
  } catch (error) {
    res.status(503).json({
      cloud_service: "offline",
      cloud_url: cloud.CLOUD_API_URL,
      message: error.message
    });
  }
});

module.exports = router;
