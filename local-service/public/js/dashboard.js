/* =========================================================
   LENSORA – Dasbor (admin)
   Semua angka berasal dari API, tidak ada data fiktif:
     cloud-service : GET /api/cameras
     local-service : GET /api/customers, GET /api/rentals
   Halaman ini berdiri sendiri (tidak butuh layout.js).
   ========================================================= */
(function () {
  "use strict";

  const CLOUD_URL = window.LENSORA_CLOUD_URL || "https://lensora-mu.vercel.app";
  const LOCAL_URL = window.LENSORA_LOCAL_URL || "";

  // ---------- ikon ----------
  const I = {
    refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5M3 12A9 9 0 0 1 18.5 5.8L21 8M21 3v5h-5"/>',
    camera: '<path d="M14.5 4h-5L8 6H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="12.5" r="3.5"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 13h6M9 17h4"/>',
    box: '<path d="m21 8-9-5-9 5v8l9 5 9-5z"/><path d="m3.3 7.5 8.7 5 8.7-5M12 22V12.5"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>'
  };
  const icon = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (I[n] || "") + "</svg>";

  // ---------- helper ----------
  const $ = (id) => document.getElementById(id);
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) {
      if (c == null || c === false) continue;
      n.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return n;
  }
  const hydrate = () => document.querySelectorAll("i[data-icon]").forEach((n) => { n.outerHTML = icon(n.dataset.icon); });
  const rupiah = (v) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(v) || 0);
  const imgURL = (u) => (!u ? null : /^https?:/.test(u) ? u : CLOUD_URL + u);
  const STATUS = { pending: "Menunggu", active: "Disewa", returned: "Selesai", rejected: "Ditolak", cancelled: "Dibatalkan" };

  function toast(msg, type) {
    const t = el("div", { class: "toast " + (type || ""), role: "status" },
      el("span", { html: icon(type === "error" ? "alert" : "check") }), el("span", {}, msg));
    $("toasts").append(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 3000);
  }

  const skeleton = () => Array.from({ length: 3 }, () => el("div", { class: "skel-row", "aria-hidden": "true" }));
  function emptyBox({ ic, title, text, bad }) {
    return el("div", { class: "empty" },
      el("div", { class: "empty-ic" + (bad ? " bad" : ""), html: icon(ic) }),
      el("h4", {}, title), text ? el("p", {}, text) : null);
  }
  async function getJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }
  function setStat(id, value) {
    const n = $(id);
    n.textContent = value == null ? "—" : value;
    n.classList.toggle("empty", value == null);
  }

  // ---------- sapaan ----------
  function greet() {
    const h = new Date().getHours();
    $("greeting").textContent = "Selamat " + (h < 11 ? "pagi" : h < 15 ? "siang" : h < 18 ? "sore" : "malam") + ", Admin";
  }

  // ---------- kamera (cloud-service) ----------
  function renderCameras(list) {
    setStat("statTypes", list.length);
    setStat("statUnits", list.reduce((s, c) => s + Number(c.stock || 0), 0));

    const box = $("recentCameras");
    box.replaceChildren();
    if (!list.length) {
      box.append(emptyBox({ ic: "camera", title: "Belum ada kamera", text: "Tambahkan kamera pertama dari halaman Kamera." }));
    } else {
      [...list].sort((a, b) => b.id - a.id).slice(0, 4).forEach((c) => {
        const thumb = el("div", { class: "drow-thumb", html: icon("camera") });
        const src = imgURL(c.image_url);
        if (src) {
          const img = el("img", { src, alt: c.name, loading: "lazy" });
          img.addEventListener("load", () => thumb.querySelector("svg")?.remove());
          img.addEventListener("error", () => img.remove());
          thumb.append(img);
        }
        box.append(el("a", { class: "drow", href: "cameras.html?id=" + c.id },
          thumb,
          el("div", { class: "drow-main" }, el("div", { class: "drow-title" }, c.name), el("div", { class: "drow-sub" }, [c.brand, c.category].filter(Boolean).join(" · "))),
          el("div", { class: "drow-end" }, el("strong", {}, rupiah(c.daily_rate)), el("span", { class: "u" }, c.stock + " unit"))));
      });
    }

    const bars = $("categoryBars");
    bars.replaceChildren();
    if (!list.length) { bars.append(emptyBox({ ic: "box", title: "Belum ada data", text: "Komposisi muncul setelah ada kamera." })); return; }
    const totals = {};
    list.forEach((c) => { const k = c.category || "Lainnya"; totals[k] = (totals[k] || 0) + Number(c.stock || 0); });
    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const max = Math.max(...entries.map((e) => e[1]), 1);
    const wrap = el("div", { class: "bars" });
    entries.forEach(([name, units]) => {
      const fill = el("div", { class: "bar-fill" });
      wrap.append(el("div", {}, el("div", { class: "bar-top" }, el("span", {}, name), el("span", {}, units + " unit")), el("div", { class: "bar-track" }, fill)));
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = (units / max) * 100 + "%"; }));
    });
    bars.append(wrap);
  }

  function camerasFailed() {
    setStat("statTypes", null); setStat("statUnits", null);
    $("recentCameras").replaceChildren(emptyBox({ ic: "alert", bad: true, title: "Katalog tidak dapat dimuat", text: "Cloud-service tidak dapat dihubungi." }));
    $("categoryBars").replaceChildren(emptyBox({ ic: "alert", bad: true, title: "Data tidak tersedia" }));
  }

  // ---------- pelanggan & penyewaan (local-service) ----------
  function renderRentals(list) {
    const active = list.filter((r) => r.status === "active").length;
    const pending = list.filter((r) => r.status === "pending").length;
    setStat("statRentals", active);

    const note = $("statRentalsNote");
    note.replaceChildren();
    if (pending) note.append(el("a", { href: "rentals.html?status=pending" }, pending + " pesanan menunggu konfirmasi"));
    else note.textContent = "Penyewaan aktif";

    const box = $("recentRentals");
    box.replaceChildren();
    if (!list.length) {
      box.append(emptyBox({ ic: "clipboard", title: "Belum ada pesanan", text: "Pesanan dari halaman katalog akan tampil di sini beserta statusnya." }));
      return;
    }
    list.slice(0, 6).forEach((r) => {
      box.append(el("a", { class: "drow", href: "rentals.html?id=" + r.id },
        el("div", { class: "drow-main" },
          el("div", { class: "drow-title" }, r.customer_name),
          el("div", { class: "drow-sub" }, r.rental_code + " · " + r.items.map((i) => i.camera_name).join(", "))),
        el("div", { class: "drow-end" }, el("strong", {}, rupiah(r.total_amount)), el("span", { class: "st " + r.status }, STATUS[r.status] || r.status))));
    });
  }

  function rentalsFailed() {
    setStat("statRentals", null);
    $("recentRentals").replaceChildren(emptyBox({ ic: "alert", bad: true, title: "Pesanan tidak dapat dimuat", text: "Pastikan local-service berjalan di port 3001." }));
  }

  // ---------- muat semua ----------
  async function loadAll() {
    const btn = $("refreshBtn");
    btn.disabled = true;
    $("recentRentals").replaceChildren(...skeleton());
    $("recentCameras").replaceChildren(...skeleton());
    $("categoryBars").replaceChildren(...skeleton().slice(0, 2));

    const [cams, custs, rents] = await Promise.allSettled([
      getJSON(CLOUD_URL + "/api/cameras"),
      getJSON(LOCAL_URL + "/api/customers"),
      getJSON(LOCAL_URL + "/api/rentals")
    ]);

    if (cams.status === "fulfilled") renderCameras(cams.value); else { console.error(cams.reason); camerasFailed(); }
    if (custs.status === "fulfilled") setStat("statCustomers", custs.value.length); else { console.error(custs.reason); setStat("statCustomers", null); }
    if (rents.status === "fulfilled") renderRentals(rents.value); else { console.error(rents.reason); rentalsFailed(); }
    btn.disabled = false;
  }

  $("refreshBtn").addEventListener("click", async () => { await loadAll(); toast("Data diperbarui"); });

  hydrate();
  greet();
  loadAll();
})();
