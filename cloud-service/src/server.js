
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const crypto = require("crypto");

const { pool, initDb } = require("./db");
const { isRemote, fileUrl, offload, removeRemote } = require("./storage");

const app = express();
const PORT = process.env.PORT || 4000;

// =====================================
// FOLDER UPLOAD
// =====================================

const uploadDir = process.env.VERCEL
  ? "/tmp/uploads"
  : path.join(__dirname, "../uploads");

fs.mkdirSync(uploadDir, { recursive: true });

// =====================================
// MULTER CONFIGURATION
// =====================================

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },

  filename: (req, file, cb) => {
    const extensions = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp"
    };

    const extension = extensions[file.mimetype];

    cb(null, crypto.randomUUID() + extension);
  }
});

const upload = multer({
  storage,

  limits: {
    fileSize: 4 * 1024 * 1024
  },

  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Format foto harus JPG, PNG, atau WEBP."));
    }
  }
});

// =====================================
// HELPER: HAPUS FILE FOTO LOKAL
// =====================================

async function removeUploadFile(imageUrl) {
  if (isRemote(imageUrl)) {
    return removeRemote(imageUrl);
  }

  if (!imageUrl || !imageUrl.startsWith("/uploads/")) {
    return;
  }

  const filename = path.basename(imageUrl);
  const filePath = path.join(uploadDir, filename);

  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Gagal menghapus foto:", error.message);
    }
  }
}

// =====================================
// MIDDLEWARE
// =====================================

app.use(cors());

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Vercel (serverless): pastikan tabel siap sebelum request pertama dilayani
let dbReady = null;

app.use((req, res, next) => {
  if (!process.env.VERCEL) {
    return next();
  }

  dbReady = dbReady || initDb();

  dbReady.then(() => next()).catch((error) => {
    dbReady = null;
    next(error);
  });
});

app.use(
  "/uploads",
  express.static(uploadDir)
);

// =====================================
// HEALTH CHECK
// =====================================

app.get("/health", (req, res) => {
  res.json({
    application: "LENSORA",
    service: "Camera Catalog API",
    status: "running"
  });
});

// =====================================
// GET ALL CAMERAS
// =====================================

app.get("/api/cameras", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT *
      FROM cameras
      ORDER BY id DESC
    `);

    res.json(result.rows);

  } catch (error) {
    console.error("GET CAMERAS ERROR:", error);

    res.status(500).json({
      message: "Gagal mengambil data kamera."
    });
  }
});

// =====================================
// GET CAMERA BY ID
// =====================================

app.get("/api/cameras/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM cameras WHERE id = $1",
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: "Kamera tidak ditemukan."
      });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error("GET CAMERA ERROR:", error);

    res.status(500).json({
      message: "Gagal mengambil detail kamera."
    });
  }
});

// =====================================
// ADD CAMERA + UPLOAD PHOTO
// =====================================

app.post(
  "/api/cameras",
  upload.single("image"),
  offload,
  async (req, res) => {

    const {
      name,
      brand,
      category,
      daily_rate,
      stock,
      description
    } = req.body;

    const image_url = req.file
      ? fileUrl(req.file)
      : null;

    // VALIDASI DATA

    if (
      !name?.trim() ||
      !brand?.trim() ||
      !Number.isFinite(Number(daily_rate)) ||
      Number(daily_rate) <= 0 ||
      !Number.isInteger(Number(stock)) ||
      Number(stock) < 0
    ) {
      if (req.file) {
        await removeUploadFile(image_url);
      }

      return res.status(400).json({
        message: "Data kamera atau harga tidak valid."
      });
    }

    try {
      const result = await pool.query(`
        INSERT INTO cameras (
          name,
          brand,
          category,
          daily_rate,
          stock,
          image_url,
          description
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `, [
        name.trim(),
        brand.trim(),
        category || "Camera",
        Number(daily_rate),
        Number(stock),
        image_url,
        description || null
      ]);

      res.status(201).json({
        message: "Kamera berhasil ditambahkan!",
        data: result.rows[0]
      });

    } catch (error) {
      if (req.file) {
        await removeUploadFile(image_url);
      }

      console.error("ADD CAMERA ERROR:", error);

      res.status(500).json({
        message: "Gagal menyimpan kamera."
      });
    }
  }
);

// =====================================
// UPDATE CAMERA + REPLACE PHOTO
// =====================================

app.put(
  "/api/cameras/:id",
  upload.single("image"),
  offload,
  async (req, res) => {

    const {
      name,
      brand,
      category,
      daily_rate,
      stock,
      description
    } = req.body;

    const newImageUrl = req.file
      ? fileUrl(req.file)
      : null;

    // VALIDASI DATA

    if (
      !name?.trim() ||
      !brand?.trim() ||
      !Number.isFinite(Number(daily_rate)) ||
      Number(daily_rate) <= 0 ||
      !Number.isInteger(Number(stock)) ||
      Number(stock) < 0
    ) {
      if (req.file) {
        await removeUploadFile(newImageUrl);
      }

      return res.status(400).json({
        message: "Data kamera tidak valid."
      });
    }

    try {
      // Ambil data kamera lama

      const oldCamera = await pool.query(
        "SELECT * FROM cameras WHERE id = $1",
        [req.params.id]
      );

      if (!oldCamera.rows.length) {
        if (req.file) {
          await removeUploadFile(newImageUrl);
        }

        return res.status(404).json({
          message: "Kamera tidak ditemukan."
        });
      }

      const oldImageUrl = oldCamera.rows[0].image_url;

      // UPDATE DATABASE

      const result = await pool.query(`
        UPDATE cameras
        SET
          name = $1,
          brand = $2,
          category = $3,
          daily_rate = $4,
          stock = $5,
          image_url = COALESCE($6, image_url),
          description = $7,
          updated_at = NOW()
        WHERE id = $8
        RETURNING *
      `, [
        name.trim(),
        brand.trim(),
        category || "Camera",
        Number(daily_rate),
        Number(stock),
        newImageUrl,
        description || null,
        req.params.id
      ]);

      // Hapus foto lama jika foto baru berhasil disimpan

      if (
        req.file &&
        oldImageUrl &&
        oldImageUrl !== newImageUrl
      ) {
        await removeUploadFile(oldImageUrl);
      }

      res.json({
        message: "Data kamera berhasil diperbarui!",
        data: result.rows[0]
      });

    } catch (error) {
      if (req.file) {
        await removeUploadFile(newImageUrl);
      }

      console.error("UPDATE CAMERA ERROR:", error);

      res.status(500).json({
        message: "Gagal memperbarui kamera."
      });
    }
  }
);

// =====================================
// DELETE CAMERA + PHOTO
// =====================================

app.delete("/api/cameras/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "DELETE FROM cameras WHERE id = $1 RETURNING *",
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: "Kamera tidak ditemukan."
      });
    }

    // Hapus foto setelah data database berhasil dihapus

    await removeUploadFile(result.rows[0].image_url);

    res.json({
      message: "Kamera berhasil dihapus!"
    });

  } catch (error) {
    console.error("DELETE CAMERA ERROR:", error);

    res.status(500).json({
      message: "Gagal menghapus kamera."
    });
  }
});

// =====================================
// RESERVE STOK  (dipanggil local-service saat penyewaan dibuat)
// =====================================

app.post("/api/cameras/:id/reserve", async (req, res) => {
  const id = Number(req.params.id);
  const quantity = Number(req.body.quantity);

  if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({
      message: "ID kamera atau jumlah unit tidak valid."
    });
  }

  try {
    // Satu perintah SQL: stok hanya berkurang bila masih cukup (aman dari tabrakan)
    const result = await pool.query(`
      UPDATE cameras
      SET stock = stock - $1, updated_at = NOW()
      WHERE id = $2 AND stock >= $1
      RETURNING *
    `, [quantity, id]);

    if (result.rows.length) {
      return res.json({
        message: "Stok berhasil dikurangi.",
        data: result.rows[0]
      });
    }

    const exists = await pool.query(
      "SELECT stock FROM cameras WHERE id = $1",
      [id]
    );

    if (!exists.rows.length) {
      return res.status(404).json({ message: "Kamera tidak ditemukan." });
    }

    res.status(409).json({
      message: "Stok tidak cukup.",
      available: exists.rows[0].stock
    });

  } catch (error) {
    console.error("RESERVE ERROR:", error);

    res.status(500).json({ message: "Gagal mengurangi stok." });
  }
});

// =====================================
// RELEASE STOK  (dipanggil local-service saat unit dikembalikan / dibatalkan)
// =====================================

app.post("/api/cameras/:id/release", async (req, res) => {
  const id = Number(req.params.id);
  const quantity = Number(req.body.quantity);

  if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({
      message: "ID kamera atau jumlah unit tidak valid."
    });
  }

  try {
    const result = await pool.query(`
      UPDATE cameras
      SET stock = stock + $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `, [quantity, id]);

    if (!result.rows.length) {
      return res.status(404).json({ message: "Kamera tidak ditemukan." });
    }

    res.json({
      message: "Stok berhasil dikembalikan.",
      data: result.rows[0]
    });

  } catch (error) {
    console.error("RELEASE ERROR:", error);

    res.status(500).json({ message: "Gagal mengembalikan stok." });
  }
});

// =====================================
// ERROR HANDLER
// =====================================

app.use((error, req, res, next) => {
  console.error("SERVER ERROR:", error.message);

  if (error instanceof multer.MulterError) {
    if (req.file) {
      removeUploadFile(fileUrl(req.file));
    }

    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        message: "Ukuran foto maksimal 4 MB."
      });
    }

    return res.status(400).json({
      message: "Terjadi kesalahan saat upload foto."
    });
  }

  if (error.message.includes("Format foto")) {
    return res.status(400).json({
      message: error.message
    });
  }

  res.status(500).json({
    message: "Terjadi kesalahan pada server."
  });
});

// =====================================
// START SERVER
// =====================================

async function startServer() {
  try {
    await initDb();

    app.listen(PORT, () => {
      console.log("=================================");
      console.log("       LENSORA CLOUD API");
      console.log("=================================");
      console.log("Database: CONNECTED");
      console.log("Upload: ACTIVE");
      console.log(`Server: http://localhost:${PORT}`);
      console.log("=================================");
    });

  } catch (error) {
    console.error(
      "Database initialization failed:",
      error.message
    );

    process.exit(1);
  }
}

if (!process.env.VERCEL) {
  startServer();
}

module.exports = app;
