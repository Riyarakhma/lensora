/* =========================================================
   LENSORA – Pelanggan (admin)
   REST ke local-service: GET /api/customers, GET /api/rentals, DELETE /api/customers/:id
   (pelanggan dibuat otomatis lewat POST /api/orders dari katalog; admin melihat
   riwayat sewa dan menghapus data yang tidak punya riwayat)
   Halaman ini berdiri sendiri (tidak butuh layout.js).
   ========================================================= */
(function () {
  "use strict";

  const BASE = window.LENSORA_LOCAL_URL || "";
  const API = BASE + "/api/customers";
  const PER_PAGE = 10;

  // ---------- ikon ----------
  const I = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 20.5l1.6-5.4A8.4 8.4 0 1 1 21 11.5z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    users: '<path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M21 20v-1.5a4 4 0 0 0-3-3.87M16 4.13a3.5 3.5 0 0 1 0 6.75"/>',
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
  const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const fmtDate = (s) => {
    const d = new Date(String(s).replace(" ", "T") + "Z");
    return isNaN(d) ? "-" : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  };
  const rupiah = (v) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(v) || 0);
  const fmtDay = (s) => new Date(s + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  const STATUS = { pending: "Menunggu", active: "Disewa", returned: "Selesai", rejected: "Ditolak", cancelled: "Dibatalkan" };
  const waNumber = (p) => { const d = String(p).replace(/\D/g, ""); return d.startsWith("62") ? d : "62" + d.replace(/^0/, ""); };
  // samarkan nomor identitas: tampilkan 4 digit terakhir saja
  const maskId = (v) => (!v ? "—" : "•••• " + String(v).slice(-4));

  function toast(msg, type) {
    const t = el("div", { class: "toast " + (type || ""), role: "status" },
      el("span", { html: icon(type === "error" ? "alert" : "check") }), el("span", {}, msg));
    $("toasts").append(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 3200);
  }

  function confirmDialog({ title, message, confirmText, danger }) {
    return new Promise((resolve) => {
      let answer = false;
      const dlg = el("dialog", { class: "modal confirm" },
        el("div", { class: "modal-body" }, el("h3", {}, title), el("p", {}, message)),
        el("div", { class: "modal-foot end" },
          el("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Batal"),
          el("button", { class: "btn " + (danger ? "danger" : "dark"), type: "button", onclick: () => { answer = true; dlg.close(); } }, confirmText || "Ya")));
      dlg.addEventListener("close", () => { dlg.remove(); resolve(answer); });
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
      dlg.showModal();
    });
  }

  function emptyState({ ic, title, text, action, bad }) {
    return el("div", { class: "empty" },
      el("div", { class: "empty-ic" + (bad ? " bad" : ""), html: icon(ic) }),
      el("h4", {}, title), el("p", {}, text),
      action ? el("button", { class: "btn dark", type: "button", onclick: action.onClick }, action.label) : null);
  }

  // ---------- state ----------
  const history = $("historyModal");
  let customers = [];
  let rentals = null;      // null = belum / gagal dimuat
  let page = 1;

  // =========================================================
  // 1. LOAD
  // =========================================================
  async function load() {
    $("tableMount").replaceChildren(...[1, 2, 3, 4].map(() => el("div", { class: "skel-row", "aria-hidden": "true" })));
    $("pagerMount").replaceChildren();
    try {
      const [cRes, rRes] = await Promise.allSettled([fetch(API), fetch(BASE + "/api/rentals")]);
      if (cRes.status !== "fulfilled" || !cRes.value.ok) throw new Error("Pelanggan gagal dimuat");
      customers = await cRes.value.json();
      rentals = rRes.status === "fulfilled" && rRes.value.ok ? await rRes.value.json() : null;
      render();
    } catch (err) {
      console.error("LOAD CUSTOMERS ERROR:", err);
      $("resultCount").textContent = "";
      $("tableMount").replaceChildren(emptyState({
        ic: "alert", bad: true, title: "Data pelanggan tidak dapat dimuat",
        text: "Pastikan local-service berjalan di port 3001, lalu coba lagi.",
        action: { label: "Coba lagi", onClick: load }
      }));
    }
  }

  const rentalsOf = (c) => (rentals || []).filter((r) => r.customer_id === c.id);

  // =========================================================
  // 2. RENDER
  // =========================================================
  function filtered() {
    const q = $("searchInput").value.toLowerCase().trim();
    if (!q) return customers;
    return customers.filter((c) => [c.name, c.phone, c.email].some((v) => (v || "").toLowerCase().includes(q)));
  }

  function orderCell(c) {
    if (rentals === null) return el("span", { class: "none" }, "—");
    const list = rentalsOf(c);
    if (!list.length) return el("span", { class: "none" }, "Belum ada");
    const live = list.some((r) => r.status === "active") ? "active" : list.some((r) => r.status === "pending") ? "pending" : null;
    return el("span", { class: "cnt" }, list.length + " pesanan",
      live ? el("span", { class: "st " + live }, STATUS[live]) : null);
  }

  function row(c) {
    return el("tr", { class: "clickable", onclick: () => openHistory(c) },
      el("td", {}, el("div", { class: "person" },
        el("div", { class: "avatar" }, initials(c.name)),
        el("div", {}, el("strong", {}, c.name), el("span", {}, c.email || "Tanpa email")))),
      el("td", { class: "mono", "data-label": "Telepon" }, c.phone),
      el("td", { class: "mono muted", "data-label": "Identitas" }, maskId(c.identity_number)),
      el("td", { "data-label": "Riwayat" }, orderCell(c)),
      el("td", { class: "muted", "data-label": "Terdaftar", style: "white-space:nowrap" }, fmtDate(c.created_at)),
      el("td", { class: "t-acts" }, el("div", { class: "acts" },
        el("button", { class: "btn ghost sm", type: "button", onclick: (e) => { e.stopPropagation(); openHistory(c); } }, "Riwayat"),
        el("button", { class: "round sm danger", type: "button", title: "Hapus", "aria-label": "Hapus " + c.name, html: icon("trash"),
          onclick: (e) => { e.stopPropagation(); removeCustomer(c); } }))));
  }

  function render() {
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
    if (page > pages) page = pages;

    $("resultCount").textContent = customers.length ? "(" + list.length + ")" : "";
    $("pagerMount").replaceChildren();

    if (!customers.length) {
      $("tableMount").replaceChildren(emptyState({
        ic: "users", title: "Belum ada pelanggan",
        text: "Pelanggan akan tercatat otomatis saat ada pesanan masuk dari katalog."
      }));
      return;
    }
    if (!list.length) {
      $("tableMount").replaceChildren(emptyState({ ic: "search", title: "Tidak ada hasil", text: "Coba kata kunci lain." }));
      return;
    }

    const slice = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    $("tableMount").replaceChildren(el("table", { class: "tbl" },
      el("thead", {}, el("tr", {}, ...["Pelanggan", "Telepon", "Identitas", "Riwayat", "Terdaftar", ""].map((h) => el("th", {}, h)))),
      el("tbody", {}, ...slice.map(row))));

    if (list.length > PER_PAGE) {
      const from = (page - 1) * PER_PAGE + 1;
      const to = Math.min(page * PER_PAGE, list.length);
      $("pagerMount").append(el("div", { class: "pager" },
        el("span", {}, `Menampilkan ${from}–${to} dari ${list.length} pelanggan`),
        el("div", { class: "pager-btns" },
          el("button", { class: "btn ghost sm", type: "button", disabled: page <= 1, onclick: () => { page--; render(); } }, "Sebelumnya"),
          el("button", { class: "btn ghost sm", type: "button", disabled: page >= pages, onclick: () => { page++; render(); } }, "Berikutnya"))));
    }
  }

  $("searchForm").addEventListener("submit", (e) => e.preventDefault());
  $("searchInput").addEventListener("input", () => { page = 1; render(); });

  // =========================================================
  // 3. RIWAYAT SEWA
  // =========================================================
  function openHistory(c) {
    const list = rentalsOf(c);
    const counted = list.filter((r) => r.status === "active" || r.status === "returned");
    const value = counted.reduce((sum, r) => sum + Number(r.total_amount || 0), 0);

    let body;
    if (rentals === null) {
      body = el("div", { class: "callout bad" }, "Riwayat sewa tidak dapat dimuat. Muat ulang halaman ini.");
    } else if (!list.length) {
      body = el("div", { class: "hist-list" }, el("div", { class: "hist-empty" }, "Belum ada riwayat sewa."));
    } else {
      body = el("div", { class: "hist-list" }, ...list.map((r) =>
        el("a", { class: "drow", href: "rentals.html?id=" + r.id },
          el("div", { class: "drow-main" },
            el("div", { class: "drow-title" }, r.rental_code),
            el("div", { class: "drow-sub" }, r.items.map((i) => i.camera_name).join(", ") + " · " + fmtDay(r.start_date) + " – " + fmtDay(r.end_date))),
          el("div", { class: "drow-end" },
            el("strong", {}, rupiah(r.total_amount)),
            el("span", { class: "st " + r.status }, STATUS[r.status] || r.status)))));
    }

    history.replaceChildren(
      el("div", { class: "modal-head" },
        el("div", { class: "person" }, el("div", { class: "avatar" }, initials(c.name))),
        el("button", { class: "round", type: "button", "aria-label": "Tutup", html: icon("x"), onclick: () => history.close() })),
      el("div", { class: "modal-body" },
        el("h2", { class: "d-name", id: "hName" }, c.name),
        el("div", { class: "kv" },
          el("div", {}, el("span", {}, "Nomor HP"), el("strong", {}, c.phone)),
          el("div", {}, el("span", {}, "Terdaftar"), el("strong", {}, fmtDate(c.created_at))),
          c.email ? el("div", {}, el("span", {}, "Email"), el("strong", {}, c.email)) : null,
          c.identity_number ? el("div", {}, el("span", {}, "Identitas"), el("strong", {}, maskId(c.identity_number))) : null,
          rentals !== null ? el("div", {}, el("span", {}, "Total pesanan"), el("strong", {}, String(list.length))) : null,
          rentals !== null ? el("div", {}, el("span", {}, "Nilai sewa disetujui"), el("strong", {}, rupiah(value))) : null),
        c.address ? el("p", { class: "muted", style: "margin:-4px 0 0;font-size:13.5px" }, c.address) : null,
        el("h3", { class: "hist-title" }, "Riwayat sewa"),
        body),
      el("div", { class: "modal-foot wrapf" },
        el("a", { class: "btn ghost sm left", target: "_blank", rel: "noopener", html: icon("chat") + "<span>Hubungi via WhatsApp</span>",
          href: "https://wa.me/" + waNumber(c.phone) }),
        el("button", { class: "btn dark sm", type: "button", onclick: () => history.close() }, "Tutup")));
    history.showModal();
  }
  history.addEventListener("click", (e) => { if (e.target === history) history.close(); });

  // =========================================================
  // 4. HAPUS
  // =========================================================
  async function removeCustomer(c) {
    const yes = await confirmDialog({
      title: "Hapus pelanggan ini?",
      message: `Data "${c.name}" akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`,
      confirmText: "Ya, hapus", danger: true
    });
    if (!yes) return;

    try {
      const res = await fetch(`${API}/${c.id}`, { method: "DELETE" });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || "Gagal menghapus pelanggan.");
      toast(result.message || "Pelanggan dihapus");
      await load();
    } catch (err) {
      console.error("DELETE CUSTOMER ERROR:", err);
      toast(err.message || "Gagal menghapus pelanggan.", "error");
    }
  }

  // =========================================================
  hydrate();
  load();
})();
