/* =========================================================
   LENSORA – Penyewaan (admin)
   Pesanan dari katalog masuk sebagai "Menunggu konfirmasi".
   Admin menyetujui (stok dikurangi di cloud-service), menolak,
   dan menandai kembali (stok dipulihkan).
   REST ke local-service:
     GET    /api/rentals
     PUT    /api/rentals/:id   { status, admin_note }
     DELETE /api/rentals/:id
   Halaman ini berdiri sendiri (tidak butuh layout.js).
   ========================================================= */
(function () {
  "use strict";

  const API = (window.LENSORA_LOCAL_URL || "") + "/api/rentals";
  const STEP = 10;

  // ---------- ikon ----------
  const I = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5M3 12A9 9 0 0 1 18.5 5.8L21 8M21 3v5h-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 13h6M9 17h4"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/>'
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
  const fmtDay = (day) => {
    const [y, m, d] = String(day).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  };
  const fmtShort = (day) => {
    const [y, m, d] = String(day).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  };
  // created_at dari SQLite berupa UTC "YYYY-MM-DD HH:MM:SS"
  const fmtStamp = (s) => {
    const d = new Date(String(s).replace(" ", "T") + "Z");
    return isNaN(d) ? "-" : d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };
  // nomor HP pelanggan dirahasiakan di daftar, lengkap hanya di detail
  const maskPhone = (p) => { p = String(p || ""); return p.length < 8 ? p : p.slice(0, 4) + " •••• " + p.slice(-3); };
  const waNumber = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.startsWith("0") ? "62" + d.slice(1) : d; };

  const STATUS = {
    pending: "Menunggu konfirmasi", active: "Disewa", returned: "Selesai", rejected: "Ditolak", cancelled: "Dibatalkan"
  };
  const badge = (s) => el("span", { class: "st " + s }, STATUS[s] || s);

  function toast(msg, type) {
    const t = el("div", { class: "toast " + (type || ""), role: "status" },
      el("span", { html: icon(type === "error" ? "alert" : "check") }), el("span", {}, msg));
    $("toasts").append(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 3400);
  }

  // dialog konfirmasi (opsional dengan kolom catatan)
  function confirmDialog({ title, message, confirmText, danger, noteLabel, notePlaceholder }) {
    return new Promise((resolve) => {
      let answer = null;
      const note = noteLabel
        ? el("div", { class: "field" },
            el("label", { for: "dlgNote" }, noteLabel, el("span", { class: "opt" }, " · opsional")),
            el("textarea", { class: "input area", id: "dlgNote", rows: "2", maxlength: "200", placeholder: notePlaceholder || "" }))
        : null;
      const dlg = el("dialog", { class: "modal confirm" },
        el("div", { class: "modal-body" }, el("h3", {}, title), el("p", {}, message), note),
        el("div", { class: "modal-foot end" },
          el("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Batal"),
          el("button", { class: "btn " + (danger ? "danger" : "dark"), type: "button", onclick: () => { answer = { note: note ? note.querySelector("textarea").value.trim() : "" }; dlg.close(); } }, confirmText || "Ya")));
      dlg.addEventListener("close", () => { dlg.remove(); resolve(answer); });
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
      dlg.showModal();
    });
  }

  function emptyState({ ic, title, text, action, bad }) {
    return el("div", { class: "empty" },
      el("div", { class: "empty-ic" + (bad ? " bad" : ""), html: icon(ic) }),
      el("h4", {}, title),
      el("p", {}, text),
      action ? el("button", { class: "btn dark", type: "button", onclick: action.onClick }, action.label) : null);
  }

  // ---------- state ----------
  const params = new URLSearchParams(location.search);
  const state = { rentals: [], tab: ["pending", "active", "returned", "closed"].includes(params.get("status")) ? params.get("status") : "all", q: "", limit: STEP };
  let busy = false;

  const TABS = [
    ["all", "Semua", () => true],
    ["pending", "Menunggu", (r) => r.status === "pending"],
    ["active", "Disewa", (r) => r.status === "active"],
    ["returned", "Selesai", (r) => r.status === "returned"],
    ["closed", "Ditolak / dibatalkan", (r) => r.status === "rejected" || r.status === "cancelled"]
  ];

  // =========================================================
  // 1. LOAD
  // =========================================================
  async function load() {
    $("list").replaceChildren(...[1, 2, 3].map(() => el("div", { class: "rcard skel", "aria-hidden": "true" })));
    $("moreWrap").hidden = true;
    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.rentals = await res.json();
      render();
    } catch (err) {
      console.error("LOAD RENTALS ERROR:", err);
      $("resultCount").textContent = "";
      $("summary").textContent = "";
      $("pendingBar").hidden = true;
      $("list").replaceChildren(emptyState({
        ic: "alert", bad: true,
        title: "Data penyewaan tidak dapat dimuat",
        text: "Pastikan local-service berjalan di port 3001, lalu coba lagi.",
        action: { label: "Coba lagi", onClick: load }
      }));
    }
  }

  // =========================================================
  // 2. RENDER
  // =========================================================
  function renderTabs() {
    $("tabs").replaceChildren(...TABS.map(([key, label, test]) => {
      const n = state.rentals.filter(test).length;
      return el("button", {
        class: "pill" + (key === state.tab ? " on" : ""), type: "button",
        onclick: () => { state.tab = key; state.limit = STEP; render(); }
      }, label + (n ? " (" + n + ")" : ""));
    }));
  }

  function visible() {
    const test = TABS.find((t) => t[0] === state.tab)[2];
    const q = state.q.toLowerCase().trim();
    const list = state.rentals.filter(test).filter((r) =>
      !q || r.rental_code.toLowerCase().includes(q) || String(r.customer_name).toLowerCase().includes(q));
    // pesanan yang menunggu keputusan selalu di atas
    return list.sort((a, b) => (b.status === "pending") - (a.status === "pending") || b.id - a.id);
  }

  function itemsText(r) {
    const first = r.items[0];
    if (!first) return "-";
    const more = r.items.length - 1;
    return first.camera_name + " × " + first.quantity + (more > 0 ? "  +" + more + " lainnya" : "");
  }

  function actionButtons(r, inDialog) {
    const out = [];
    const mk = (cls, label, fn) => el("button", { class: "btn sm " + cls, type: "button", onclick: (e) => { e.stopPropagation(); fn(r); } }, label);
    if (r.status === "pending") {
      out.push(mk("ghost", "Tolak", reject), mk("dark", "Setujui", approve));
    } else if (r.status === "active") {
      if (inDialog) out.push(mk("ghost", "Batalkan", cancelRental));
      out.push(mk("dark", "Tandai kembali", markReturned));
    }
    return out;
  }

  function card(r) {
    const open = () => openDetail(r);
    const acts = actionButtons(r, false);
    return el("article", {
      class: "rcard" + (acts.length ? "" : " no-acts"), tabindex: "0", role: "button", "aria-label": "Lihat detail " + r.rental_code,
      onclick: open,
      onkeydown: (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); open(); } }
    },
      el("div", {},
        el("div", { class: "r-code" }, r.rental_code),
        el("div", { class: "r-name" }, r.customer_name),
        el("div", { class: "r-phone" }, maskPhone(r.customer_phone))),
      el("div", { class: "r-mid" },
        el("div", { class: "r-items" }, itemsText(r)),
        el("div", { class: "r-meta" }, fmtShort(r.start_date) + " – " + fmtDay(r.end_date) + " · " + r.days + " hari")),
      el("div", { class: "r-side" }, el("div", { class: "r-total" }, rupiah(r.total_amount)), badge(r.status)),
      acts.length ? el("div", { class: "r-acts" }, ...acts) : null);
  }

  function render() {
    renderTabs();
    const list = visible();
    const pending = state.rentals.filter((r) => r.status === "pending").length;
    const active = state.rentals.filter((r) => r.status === "active").length;

    $("pendingBar").hidden = pending === 0;
    if (pending) {
      $("pendingTitle").textContent = pending + " pesanan menunggu konfirmasi";
      $("pendingBtn").hidden = state.tab === "pending";
    }

    $("summary").textContent = state.rentals.length
      ? `${pending} menunggu konfirmasi · ${active} sedang disewa · ${state.rentals.length} total` : "";
    $("resultCount").textContent = state.rentals.length ? `(${list.length})` : "";

    const box = $("list");
    box.replaceChildren();
    $("moreWrap").hidden = true;

    if (!state.rentals.length) {
      box.append(emptyState({
        ic: "clipboard", title: "Belum ada penyewaan",
        text: "Pesanan dari halaman katalog akan masuk ke sini untuk kamu setujui.",
        action: { label: "Buka katalog", onClick: () => { location.href = "katalog.html"; } }
      }));
      return;
    }
    if (!list.length) {
      const msg = state.q
        ? "Coba kata kunci lain atau pilih status Semua."
        : state.tab === "pending" ? "Semua pesanan sudah diproses." : "Belum ada penyewaan dengan status ini.";
      box.append(emptyState({ ic: "search", title: state.q ? "Tidak ada hasil" : "Tidak ada data", text: msg }));
      return;
    }

    box.append(...list.slice(0, state.limit).map(card));
    $("moreWrap").hidden = list.length <= state.limit;
  }

  $("searchForm").addEventListener("submit", (e) => e.preventDefault());
  $("searchInput").addEventListener("input", (e) => { state.q = e.target.value; state.limit = STEP; render(); });
  $("moreBtn").addEventListener("click", () => { state.limit += STEP; render(); });
  $("refreshBtn").addEventListener("click", async () => { await load(); toast("Data diperbarui"); });
  $("pendingBtn").addEventListener("click", () => { state.tab = "pending"; state.limit = STEP; render(); $("catalog").scrollIntoView({ behavior: "smooth" }); });

  // =========================================================
  // 3. DETAIL
  // =========================================================
  function waMessage(r) {
    const base = "Halo " + r.customer_name + ", ini admin LENSORA. ";
    const ref = "Pesanan " + r.rental_code + " (" + r.items.map((i) => i.camera_name + " × " + i.quantity).join(", ") + ", " + fmtDay(r.start_date) + " – " + fmtDay(r.end_date) + ")";
    if (r.status === "pending") return base + ref + " sudah kami terima. Boleh kami konfirmasi detailnya?";
    if (r.status === "active") return base + ref + " sudah disetujui. Silakan ambil kamera sesuai tanggal sewa.";
    if (r.status === "rejected") return base + "Mohon maaf, " + ref + " belum bisa kami proses." + (r.admin_note ? " " + r.admin_note : "");
    return base + ref + ".";
  }

  function openDetail(r) {
    const dlg = $("detail");
    const del = ["returned", "rejected", "cancelled"].includes(r.status);

    dlg.replaceChildren(
      el("div", { class: "modal-head" }, badge(r.status),
        el("button", { class: "round", type: "button", "aria-label": "Tutup", html: icon("x"), onclick: () => dlg.close() })),
      el("div", { class: "modal-body" },
        el("div", { class: "r-code", id: "dCode" }, r.rental_code),
        el("h2", { class: "d-name" }, r.customer_name),
        el("div", { class: "kv" },
          el("div", {}, el("span", {}, "Nomor HP"), el("strong", {}, r.customer_phone)),
          el("div", {}, el("span", {}, "Pesanan masuk"), el("strong", {}, fmtStamp(r.created_at))),
          el("div", {}, el("span", {}, "Mulai sewa"), el("strong", {}, fmtDay(r.start_date))),
          el("div", {}, el("span", {}, "Kembali"), el("strong", {}, fmtDay(r.end_date) + " (" + r.days + " hari)"))),
        el("div", { class: "d-lines" },
          ...r.items.map((i) => el("div", { class: "d-line" },
            el("span", {}, i.camera_name + " × " + i.quantity + " · " + rupiah(i.daily_rate) + "/hari"),
            el("strong", {}, rupiah(i.subtotal))))),
        el("div", { class: "d-total" }, el("span", {}, "Total"), el("strong", {}, rupiah(r.total_amount))),
        r.notes ? el("div", { class: "callout" }, el("strong", {}, "Catatan pelanggan: "), r.notes) : null,
        r.admin_note ? el("div", { class: "callout" }, el("strong", {}, "Catatan admin: "), r.admin_note) : null),
      el("div", { class: "modal-foot wrapf" },
        el("a", { class: "btn ghost sm left", target: "_blank", rel: "noopener", html: icon("chat") + "<span>Hubungi via WhatsApp</span>",
          href: "https://wa.me/" + waNumber(r.customer_phone) + "?text=" + encodeURIComponent(waMessage(r)) }),
        del ? el("button", { class: "btn ghost sm", type: "button", onclick: () => removeRental(r) }, "Hapus") : null,
        ...actionButtons(r, true)));
    dlg.showModal();
  }
  $("detail").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // =========================================================
  // 4. AKSI (PUT / DELETE ke local-service)
  // =========================================================
  async function send(method, r, body) {
    if (busy) return false;
    busy = true;
    document.body.style.cursor = "progress";
    try {
      const res = await fetch(API + "/" + r.id, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined
      });
      let data = {};
      try { data = await res.json(); } catch (e) { /* abaikan */ }
      if (!res.ok) throw new Error(data.message || "Permintaan gagal.");
      $("detail").open && $("detail").close();
      toast(data.message || "Berhasil");
      await load();
      return true;
    } catch (err) {
      console.error("RENTAL ACTION ERROR:", err);
      toast(err.message || "Terjadi kesalahan.", "error");
      await load();   // tampilan disegarkan: stok/status mungkin sudah berubah
      return false;
    } finally {
      busy = false;
      document.body.style.cursor = "";
    }
  }

  async function approve(r) {
    const lines = r.items.map((i) => i.camera_name + " × " + i.quantity).join(", ");
    const ans = await confirmDialog({
      title: "Setujui pesanan ini?",
      message: "Stok akan dikurangi di cloud-service: " + lines + ". Pelanggan bisa melihat statusnya di Lacak pesanan.",
      confirmText: "Setujui pesanan", noteLabel: "Catatan untuk pelanggan", notePlaceholder: "Contoh: ambil kamera jam 10.00 di toko"
    });
    if (ans) await send("PUT", r, { status: "active", admin_note: ans.note });
  }

  async function reject(r) {
    const ans = await confirmDialog({
      title: "Tolak pesanan ini?",
      message: "Pesanan " + r.rental_code + " ditolak dan stok tidak berubah. Alasan akan terlihat oleh pelanggan.",
      confirmText: "Tolak pesanan", danger: true, noteLabel: "Alasan penolakan", notePlaceholder: "Contoh: unit sedang servis"
    });
    if (ans) await send("PUT", r, { status: "rejected", admin_note: ans.note });
  }

  async function markReturned(r) {
    const ans = await confirmDialog({
      title: "Kamera sudah dikembalikan?",
      message: "Stok " + r.items.map((i) => i.camera_name + " × " + i.quantity).join(", ") + " akan ditambahkan kembali ke katalog.",
      confirmText: "Ya, sudah kembali"
    });
    if (ans) await send("PUT", r, { status: "returned" });
  }

  async function cancelRental(r) {
    const ans = await confirmDialog({
      title: "Batalkan penyewaan ini?",
      message: "Penyewaan " + r.rental_code + " dibatalkan dan stok dikembalikan ke katalog.",
      confirmText: "Batalkan penyewaan", danger: true, noteLabel: "Alasan pembatalan", notePlaceholder: "Contoh: pelanggan membatalkan"
    });
    if (ans) await send("PUT", r, { status: "cancelled", admin_note: ans.note });
  }

  async function removeRental(r) {
    const ans = await confirmDialog({
      title: "Hapus riwayat ini?",
      message: "Data penyewaan " + r.rental_code + " dihapus permanen. Tindakan ini tidak dapat dibatalkan.",
      confirmText: "Ya, hapus", danger: true
    });
    if (ans) await send("DELETE", r);
  }

  // =========================================================
  // START (?status=pending memfilter, ?id=.. membuka detail; dipakai Dasbor)
  // =========================================================
  hydrate();
  load().then(() => {
    const id = params.get("id");
    if (id) {
      const target = state.rentals.find((r) => String(r.id) === id);
      if (target) openDetail(target);
    }
    if (id || params.get("status")) history.replaceState(null, "", location.pathname);
  });
})();
