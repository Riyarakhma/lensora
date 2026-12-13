/* =========================================================
   LENSORA – Akses admin
   - Admin punya pintu sendiri: /admin. Katalog tidak menautkannya.
   - Kata sandi bersifat OPSIONAL. Tanpa ADMIN_PASSWORD di .env, halaman admin
     terbuka (cukup untuk demo lokal). Jika diisi, halaman dan API admin terkunci.
   - Kata sandi dibaca dari .env, tidak pernah ditulis di kode.
   - Sesi disimpan di memori server; cookie HttpOnly + SameSite=Strict.
   - Yang selalu terbuka untuk pelanggan: katalog, POST /api/orders,
     POST /api/orders/track, GET /api/catalog.
   ========================================================= */
const crypto = require("crypto");
const express = require("express");

const COOKIE = "lensora_admin";
const SESSION_MS = 8 * 60 * 60 * 1000;       // 8 jam
const MAX_ATTEMPTS = 5;                       // salah 5x ...
const LOCK_MS = 5 * 60 * 1000;                // ... dikunci 5 menit

const sessions = new Map();                   // token -> waktu kedaluwarsa
const attempts = new Map();                   // ip -> { count, until }

// Halaman & skrip khusus admin (nama berkas huruf kecil)
const ADMIN_FILES = new Set([
  "/index.html", "/cameras.html", "/rentals.html", "/customers.html",
  "/js/dashboard.js", "/js/cameras.js", "/js/rentals.js", "/js/customers.js",
  "/js/layout.js", "/js/app.js"
]);

const digest = (v) => crypto.createHash("sha256").update(String(v)).digest();

// true bila ADMIN_PASSWORD diisi di .env
function locked() {
  return Boolean(process.env.ADMIN_PASSWORD);
}

function passwordMatches(input) {
  if (!locked()) return false;
  return crypto.timingSafeEqual(digest(input), digest(process.env.ADMIN_PASSWORD));
}

function readCookie(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function isAdmin(req) {
  if (!locked()) return true;          // kata sandi tidak diaktifkan
  const token = readCookie(req, COOKIE);
  if (!token) return false;
  const expires = sessions.get(token);
  if (!expires) return false;
  if (expires < Date.now()) { sessions.delete(token); return false; }
  return true;
}

function setCookie(res, value, maxAgeSeconds) {
  res.setHeader("Set-Cookie",
    `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`);
}

// ---------- middleware ----------

// API: balas 401 untuk siapa pun yang belum masuk sebagai admin
function requireAdmin(req, res, next) {
  if (isAdmin(req)) return next();
  res.status(401).json({ message: "Masuk sebagai admin untuk mengakses data ini." });
}

// Halaman: arahkan ke login; skrip admin: 401
function guardAdminFiles(req, res, next) {
  if (req.method !== "GET" && req.method !== "HEAD") return next();

  let path;
  try {
    path = decodeURIComponent(req.path).toLowerCase();
  } catch (e) {
    return res.status(400).send("Permintaan tidak valid");
  }
  path = require("path").posix.normalize(path);

  if (!ADMIN_FILES.has(path) || isAdmin(req)) return next();

  if (path.endsWith(".html")) {
    return res.redirect("/login.html?next=" + encodeURIComponent(path.slice(1)));
  }
  res.status(401).type("text/plain").send("Masuk sebagai admin terlebih dahulu.");
}

// ---------- rute /api/admin ----------

const router = express.Router();

router.get("/me", (req, res) => {
  res.json({ admin: isAdmin(req), locked: locked() });
});

router.post("/login", (req, res) => {
  if (!locked()) return res.json({ message: "Kata sandi admin tidak diaktifkan" });

  const ip = req.ip || "unknown";
  const state = attempts.get(ip);
  if (state && state.until > Date.now()) {
    const minutes = Math.ceil((state.until - Date.now()) / 60000);
    return res.status(429).json({ message: `Terlalu banyak percobaan. Coba lagi dalam ${minutes} menit.` });
  }

  const password = req.body && typeof req.body.password === "string" ? req.body.password : "";
  if (!passwordMatches(password)) {
    const expired = state && state.until && state.until <= Date.now();   // kunci lama sudah lewat
    const count = (state && !expired ? state.count : 0) + 1;
    attempts.set(ip, { count, until: count >= MAX_ATTEMPTS ? Date.now() + LOCK_MS : 0 });
    return res.status(401).json({ message: "Kata sandi salah." });
  }

  attempts.delete(ip);
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, Date.now() + SESSION_MS);
  setCookie(res, token, SESSION_MS / 1000);
  res.json({ message: "Berhasil masuk" });
});

router.post("/logout", (req, res) => {
  const token = readCookie(req, COOKIE);
  if (token) sessions.delete(token);
  setCookie(res, "", 0);
  res.json({ message: "Berhasil keluar" });
});

module.exports = { router, requireAdmin, guardAdminFiles, isAdmin, locked };
