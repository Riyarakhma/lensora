// =====================================================
// PENYIMPANAN FOTO KAMERA
// - Lokal (CLOUDINARY_URL tidak diisi): foto tetap di folder uploads/
// - Cloud (CLOUDINARY_URL diisi): foto diunggah ke Cloudinary,
//   karena disk server cloud hilang setiap server restart.
// =====================================================

const fs = require("fs");
const cloudinary = require("cloudinary").v2;

// Kunci dibaca otomatis dari variabel CLOUDINARY_URL (tidak pernah ditulis di kode)
const CLOUD_ENABLED = Boolean(process.env.CLOUDINARY_URL);

if (CLOUD_ENABLED) {
  cloudinary.config({ secure: true });
}

function isRemote(imageUrl) {
  return typeof imageUrl === "string" && /^https?:\/\//.test(imageUrl);
}

// Alamat foto yang disimpan di database
function fileUrl(file) {
  return file.publicUrl || `/uploads/${file.filename}`;
}

// Middleware: setelah multer menyimpan file sementara, pindahkan ke Cloudinary
async function offload(req, res, next) {
  if (!CLOUD_ENABLED || !req.file) {
    return next();
  }

  try {
    const result = await cloudinary.uploader.upload(req.file.path, {
      folder: "lensora",
      resource_type: "image"
    });

    req.file.publicUrl = result.secure_url;

    await fs.promises.unlink(req.file.path).catch(() => {});

    next();

  } catch (error) {
    await fs.promises.unlink(req.file.path).catch(() => {});

    console.error("CLOUDINARY UPLOAD ERROR:", error.message);

    res.status(502).json({
      message: "Gagal mengunggah foto ke penyimpanan cloud."
    });
  }
}

// Hapus foto di Cloudinary berdasarkan alamatnya
async function removeRemote(imageUrl) {
  if (!CLOUD_ENABLED) {
    return;
  }

  const match = imageUrl.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-z0-9]+$/i);

  if (!match) {
    return;
  }

  try {
    await cloudinary.uploader.destroy(match[1], { resource_type: "image" });
  } catch (error) {
    console.error("Gagal menghapus foto cloud:", error.message);
  }
}

module.exports = { CLOUD_ENABLED, isRemote, fileUrl, offload, removeRemote };
