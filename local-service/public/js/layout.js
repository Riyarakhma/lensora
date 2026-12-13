/* =========================================================
   LENSORA UI KIT  (dipakai semua halaman)
   ========================================================= */
(function () {

  // 1. KONFIGURASI -> ubah di SINI saja saat cloud sudah di-deploy
  const CONFIG = {
    CLOUD_URL: window.LENSORA_CLOUD_URL || "https://lensora-mu.vercel.app",
    LOCAL_URL: ""
  };

  // 2. IKON SVG
  const ICONS = {
    aperture: '<circle cx="12" cy="12" r="9"/><path d="m14.31 8 5.74 9.94M9.69 8h11.48M7.38 12l5.74-9.94M9.69 16 3.95 6.06M14.31 16H2.83M16.62 12l-5.74 9.94"/>',
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    camera: '<path d="M14.5 4h-5L8 6H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="12.5" r="3.5"/>',
    users: '<path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M21 20v-1.5a4 4 0 0 0-3-3.87M16 4.13a3.5 3.5 0 0 1 0 6.75"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 13h6M9 17h4"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
    chart: '<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-9"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5M3 12A9 9 0 0 1 18.5 5.8L21 8M21 3v5h-5"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
    arrow: '<path d="M5 12h14M13 5l7 7-7 7"/>',
    box: '<path d="m21 8-9-5-9 5v8l9 5 9-5z"/><path d="m3.3 7.5 8.7 5 8.7-5M12 22V12.5"/>',
    trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    receipt: '<path d="M4 2v20l3-2 2.5 2 2.5-2 2.5 2L17 20l3 2V2l-3 2-2.5-2L12 4 9.5 2 7 4z"/><path d="M8 9h8M8 13h5"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>'
  };

  function icon(name, extraClass) {
    return '<svg class="i ' + (extraClass || "") + '" viewBox="0 0 24 24" aria-hidden="true">' +
      (ICONS[name] || "") + "</svg>";
  }

  // 3. HELPER
  const rupiah = (v) => new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0
  }).format(Number(v) || 0);

  const imageURL = (u) => !u ? null : (/^https?:/.test(u) ? u : CONFIG.CLOUD_URL + u);

  // buat elemen DOM dengan aman (tanpa innerHTML untuk data => aman dari XSS)
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "html") node.innerHTML = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  const initials = (name) => (name || "?").trim().split(/\s+/).slice(0, 2)
    .map((w) => w[0]).join("").toUpperCase();

  // SQLite CURRENT_TIMESTAMP = UTC "YYYY-MM-DD HH:MM:SS"
  function parseDate(s) {
    if (!s) return null;
    const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : String(s).replace(" ", "T") + "Z");
    return isNaN(d) ? null : d;
  }
  const formatDate = (s) => {
    const d = parseDate(s);
    return d ? d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-";
  };

  // 4. TOAST
  function toast(message, type) {
    let box = document.querySelector(".toasts");
    if (!box) { box = el("div", { class: "toasts", "aria-live": "polite" }); document.body.append(box); }
    const t = el("div", { class: "toast " + (type || "success"), role: "status" },
      el("span", { html: icon(type === "error" ? "alert" : "check") }),
      el("span", {}, message));
    box.append(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 3600);
  }

  // 5. DIALOG KONFIRMASI
  function confirmDialog({ title, message, confirmText = "Ya, lanjutkan", danger = false }) {
    return new Promise((resolve) => {
      const dlg = el("dialog", { class: "modal sm" },
        el("div", { class: "confirm-body" + (danger ? " danger" : "") },
          el("div", { class: "state-icon", html: icon(danger ? "trash" : "alert") }),
          el("h3", {}, title),
          el("p", {}, message)),
        el("div", { class: "modal-foot" },
          el("button", { class: "btn btn-ghost", type: "button", onclick: () => dlg.close("no") }, "Batal"),
          el("button", { class: "btn " + (danger ? "btn-danger" : "btn-primary"), type: "button", onclick: () => dlg.close("yes") }, confirmText)));
      dlg.addEventListener("close", () => { resolve(dlg.returnValue === "yes"); dlg.remove(); });
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close("no"); });
      document.body.append(dlg);
      dlg.showModal();
    });
  }

  // 6. MENU SIDEBAR (satu-satunya tempat menu didefinisikan)
  const MENU = [
    { group: "Menu Utama" },
    { key: "dashboard", label: "Dashboard",   href: "index.html",     icon: "dashboard" },
    { key: "cameras",   label: "Data Kamera", href: "cameras.html",   icon: "camera" },
    { key: "customers", label: "Pelanggan",   href: "customers.html", icon: "users" },
    { key: "rentals",   label: "Penyewaan",   href: "rentals.html", icon: "clipboard" },
    { key: "returns",   label: "Pengembalian",icon: "undo", soon: true },
    { key: "payments",  label: "Pembayaran",  icon: "card", soon: true },
    { key: "history",   label: "Riwayat",     icon: "clock", soon: true },
    { group: "Pengelolaan" },
    { key: "maintenance", label: "Maintenance", icon: "wrench", soon: true },
    { key: "reports",   label: "Laporan",     icon: "chart", soon: true },
    { key: "settings",  label: "Pengaturan",  icon: "sliders", soon: true }
  ];

  function buildSidebar(active) {
    const nav = el("nav", { class: "nav", "aria-label": "Navigasi utama" });
    MENU.forEach((m) => {
      if (m.group) { nav.append(el("div", { class: "nav-label" }, m.group.toUpperCase())); return; }
      if (m.soon) {
        nav.append(el("span", { class: "nav-item is-soon", "aria-disabled": "true", title: "Modul ini akan hadir di tahap berikutnya" },
          el("span", { html: icon(m.icon) }), m.label, el("span", { class: "nav-soon" }, "SEGERA")));
      } else {
        nav.append(el("a", { class: "nav-item" + (m.key === active ? " active" : ""), href: m.href, "aria-current": m.key === active ? "page" : null },
          el("span", { html: icon(m.icon) }), m.label));
      }
    });

    return el("aside", { class: "sidebar", id: "sidebar" },
      el("div", { class: "brand" },
        el("div", { class: "brand-mark", html: icon("aperture") }),
        el("div", {}, el("div", { class: "brand-name" }, "LENSORA"), el("div", { class: "brand-sub" }, "CAMERA RENTAL"))),
      nav,
      el("div", { class: "sidebar-foot" },
        el("strong", {}, "Capture Moments."), "Manage Everything.",
        el("div", { style: "margin-top:8px" }, "© 2026 LENSORA")));
  }

  function buildTopbar(eyebrow) {
    const date = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return el("header", { class: "topbar" },
      el("div", { class: "topbar-left" },
        el("button", { class: "menu-btn", id: "menuBtn", type: "button", "aria-label": "Buka menu", html: icon("menu") }),
        el("div", {}, el("div", { class: "crumb" }, eyebrow))),
      el("div", { class: "topbar-right" },
        el("div", { class: "chip date", html: icon("calendar") + "<span>" + date + "</span>" }),
        el("div", { class: "chip me" },
          el("div", { class: "avatar" }, "A"),
          el("div", { class: "me-text" }, el("div", { class: "me-name" }, "Administrator"), el("div", { class: "me-role" }, "Admin LENSORA")))));
  }

  function mountShell() {
    const body = document.body;
    const active = body.dataset.page;
    const crumb = body.dataset.crumb || "Workspace";

    const sidebar = buildSidebar(active);
    const scrim = el("div", { class: "scrim", id: "scrim" });
    document.getElementById("sidebar-mount").replaceWith(sidebar, scrim);
    document.getElementById("topbar-mount").replaceWith(buildTopbar(crumb));

    const open = (v) => { sidebar.classList.toggle("open", v); scrim.classList.toggle("show", v); };
    document.getElementById("menuBtn").addEventListener("click", () => open(true));
    scrim.addEventListener("click", () => open(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") open(false); });
  }

  // 7. KOMPONEN STATE
  function stateBox({ icon: ic = "box", title, text, type = "", compact = false, action }) {
    const box = el("div", { class: "state " + type + (compact ? " compact" : "") },
      el("div", { class: "state-icon", html: icon(ic) }),
      el("h4", {}, title),
      text ? el("p", {}, text) : null);
    if (action) box.append(el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: action.onClick }, action.label));
    return box;
  }

  // 8. PAGINATION
  function pager({ total, page, perPage, onChange, noun = "data" }) {
    const pages = Math.max(1, Math.ceil(total / perPage));
    const from = total ? (page - 1) * perPage + 1 : 0;
    const to = Math.min(total, page * perPage);
    const wrap = el("div", { class: "pager" },
      el("div", { class: "pager-info" }, `Menampilkan ${from}–${to} dari ${total} ${noun}`));
    if (pages <= 1) return wrap;
    const btns = el("div", { class: "pager-btns" });
    btns.append(el("button", { class: "page-btn", type: "button", disabled: page === 1, onclick: () => onChange(page - 1) }, "‹"));
    for (let p = 1; p <= pages; p++) {
      btns.append(el("button", { class: "page-btn" + (p === page ? " on" : ""), type: "button", onclick: () => onChange(p) }, p));
    }
    btns.append(el("button", { class: "page-btn", type: "button", disabled: page === pages, onclick: () => onChange(page + 1) }, "›"));
    wrap.append(btns);
    return wrap;
  }

  // 9. VALIDASI FORM (visual)
  function setFieldError(input, message) {
    const field = input.closest(".field");
    if (!field) return;
    field.classList.toggle("invalid", !!message);
    const err = field.querySelector(".err");
    if (err) err.textContent = message || "";
  }
  function clearErrors(form) { form.querySelectorAll(".field.invalid").forEach((f) => f.classList.remove("invalid")); }

  // begitu pengguna mengetik / memilih ulang, tanda merah pada kolom itu hilang
  ["input", "change"].forEach((ev) =>
    document.addEventListener(ev, (e) => e.target.closest?.(".field.invalid")?.classList.remove("invalid")));

  window.LENSORA = {
    CONFIG, icon, el, rupiah, imageURL, initials, formatDate, parseDate,
    toast, confirmDialog, stateBox, pager, setFieldError, clearErrors
  };

  // ganti <i data-icon="nama"></i> menjadi SVG
  function hydrateIcons(root) {
    (root || document).querySelectorAll("[data-icon]").forEach((n) => {
      n.outerHTML = icon(n.dataset.icon);
    });
  }
  window.LENSORA.hydrateIcons = hydrateIcons;

  mountShell();
  hydrateIcons();
})();