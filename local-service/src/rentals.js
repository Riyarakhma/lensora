// =====================================================
// MODUL PENYEWAAN
// Data penyewaan disimpan di SQLite (local-service).
// Data kamera & stok ada di cloud-service, jadi setiap
// transaksi memanggil cloud-service lewat HTTP REST.
// =====================================================

const express = require("express");
const crypto = require("crypto");

const db = require("./db");
const cloud = require("./cloud");

const router = express.Router();

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 10;

// ---------- helper umum ----------

function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const time = Date.parse(value + "T00:00:00Z");

  return Number.isNaN(time) ? null : time;
}

function makeRentalCode() {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const random = crypto.randomBytes(3).toString("hex").toUpperCase();

  return `LNS-${today}-${random}`;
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

  rental.days = Math.max(
    1,
    Math.round((parseDay(rental.end_date) - parseDay(rental.start_date)) / DAY_MS)
  );

  return rental;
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

// ---------- GET /api/rentals ----------

router.get("/rentals", (req, res) => {
  const status = String(req.query.status || "").trim();
  const keyword = String(req.query.q || "").trim().toLowerCase();

  const rows = db.prepare(`
    SELECT r.*, c.name AS customer_name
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
      days: Math.max(
        1,
        Math.round((parseDay(row.end_date) - parseDay(row.start_date)) / DAY_MS)
      )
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

// ---------- POST /api/rentals ----------

router.post("/rentals", async (req, res) => {
  const { customer_id, start_date, end_date, notes } = req.body || {};
  const rawItems = Array.isArray(req.body && req.body.items)
    ? req.body.items
    : [];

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

  if (!rawItems.length || rawItems.length > MAX_ITEMS) {
    return res.status(400).json({
      message: `Pilih 1 sampai ${MAX_ITEMS} kamera`
    });
  }

  // Gabungkan kamera yang sama, pastikan jumlah bilangan bulat >= 1

  const wanted = new Map();

  for (const item of rawItems) {
    const cameraId = Number(item && item.camera_id);
    const quantity = Number(item && item.quantity);

    if (
      !Number.isInteger(cameraId) || cameraId < 1 ||
      !Number.isInteger(quantity) || quantity < 1
    ) {
      return res.status(400).json({
        message: "Data kamera atau jumlah unit tidak valid"
      });
    }

    wanted.set(cameraId, (wanted.get(cameraId) || 0) + quantity);
  }

  // 2. Cek pelanggan (SQLite)

  const customer = db.prepare(
    "SELECT id FROM customers WHERE id = ?"
  ).get(Number(customer_id));

  if (!customer) {
    return res.status(404).json({ message: "Pelanggan tidak ditemukan" });
  }

  const days = Math.max(1, Math.round((end - start) / DAY_MS));
  const reserved = [];
  const lines = [];

  try {
    // 3. Ambil harga & nama kamera dari cloud-service (GET).
    //    Harga selalu dari cloud, bukan dari klien.

    for (const [cameraId, quantity] of wanted) {
      const camera = await cloud.getCamera(cameraId);
      const rate = Number(camera.daily_rate);

      if (camera.stock < quantity) {
        return res.status(409).json({
          message: `Stok ${camera.name} tidak cukup (tersisa ${camera.stock})`,
          available: camera.stock
        });
      }

      lines.push({
        camera_id: cameraId,
        camera_name: camera.name,
        quantity,
        daily_rate: rate,
        subtotal: rate * quantity * days
      });
    }

    // 4. Kurangi stok di cloud-service (POST reserve)

    for (const line of lines) {
      await cloud.reserveStock(line.camera_id, line.quantity);
      reserved.push(line);
    }

  } catch (error) {
    await rollbackReservations(reserved);
    return sendCloudError(res, error);
  }

  // 5. Simpan ke SQLite dalam satu transaksi

  try {
    const total = lines.reduce((sum, line) => sum + line.subtotal, 0);

    const save = db.transaction(() => {
      const rentalId = db.prepare(`
        INSERT INTO rentals
        (rental_code, customer_id, start_date, end_date, status, total_amount, notes)
        VALUES (?, ?, ?, ?, 'active', ?, ?)
      `).run(
        makeRentalCode(),
        customer.id,
        start_date,
        end_date,
        total,
        notes ? String(notes).trim().slice(0, 300) : null
      ).lastInsertRowid;

      const insertItem = db.prepare(`
        INSERT INTO rental_items
        (rental_id, camera_id, camera_name, quantity, daily_rate, subtotal)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (const line of lines) {
        insertItem.run(
          rentalId,
          line.camera_id,
          line.camera_name,
          line.quantity,
          line.daily_rate,
          line.subtotal
        );
      }

      return rentalId;
    });

    const rentalId = save();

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

// ---------- PUT /api/rentals/:id  (selesaikan / batalkan) ----------

router.put("/rentals/:id", async (req, res) => {
  const { status, notes } = req.body || {};

  if (!["returned", "cancelled"].includes(status)) {
    return res.status(400).json({
      message: "Status harus 'returned' atau 'cancelled'"
    });
  }

  const rental = loadRental(req.params.id);

  if (!rental) {
    return res.status(404).json({ message: "Penyewaan tidak ditemukan" });
  }

  if (rental.status !== "active") {
    return res.status(409).json({
      message: "Penyewaan ini sudah selesai atau dibatalkan"
    });
  }

  try {
    await releaseRentalItems(rental.id);
  } catch (error) {
    return sendCloudError(res, error);
  }

  db.prepare(
    "UPDATE rentals SET status = ?, notes = COALESCE(?, notes) WHERE id = ?"
  ).run(
    status,
    notes ? String(notes).trim().slice(0, 300) : null,
    rental.id
  );

  res.json({
    message: status === "returned"
      ? "Kamera dikembalikan, stok diperbarui"
      : "Penyewaan dibatalkan, stok diperbarui",
    data: loadRental(rental.id)
  });
});

// ---------- DELETE /api/rentals/:id ----------

router.delete("/rentals/:id", async (req, res) => {
  const rental = loadRental(req.params.id);

  if (!rental) {
    return res.status(404).json({ message: "Penyewaan tidak ditemukan" });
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
