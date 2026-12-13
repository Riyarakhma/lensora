/* =========================================================
   LENSORA – Halaman Katalog (untuk pelanggan)
   Data kamera diambil dari cloud-service. Ubah alamatnya di SINI
   saja setelah cloud-service di-deploy.
   ========================================================= */
(function () {
  "use strict";

  const CLOUD_URL = window.LENSORA_CLOUD_URL || "https://lensora-mu.vercel.app";
  const API = CLOUD_URL + "/api/cameras";
  const CART_KEY = "lensora_cart_v1";

  // ---------- ikon ----------
  const I = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    cart: '<path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    camera: '<path d="M14.5 4h-5L8 6H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="12.5" r="3.5"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
    bag: '<path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/>'
  };
  const icon = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (I[n] || "") + "</svg>";

  // ---------- helper ----------
  const $ = (s, r) => (r || document).querySelector(s);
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
  const rupiah = (v) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(v) || 0);
  const imgURL = (u) => (!u ? null : /^https?:/.test(u) ? u : CLOUD_URL + u);
  const rate = (c) => Number(c.daily_rate) || 0;

  function toast(msg, type) {
    const t = el("div", { class: "toast " + (type || ""), role: "status" }, el("span", { html: icon(type === "error" ? "alert" : "check") }), el("span", {}, msg));
    $("#toasts").append(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 3000);
  }

  // ---------- state ----------
  const state = { cameras: [], cat: "Semua", q: "", sort: "new", limit: 8, cart: { items: [], days: 1 } };

  function loadCart() {
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || "null");
      if (raw && Array.isArray(raw.items)) {
        state.cart.items = raw.items.filter((l) => l && l.id != null && l.qty > 0);
        state.cart.days = Math.min(30, Math.max(1, Number(raw.days) || 1));
      }
    } catch (e) { /* abaikan */ }
  }
  function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) { /* abaikan */ } }

  // ---------- carousel (geser otomatis + bisa diseret) ----------
  function carousel(scroller, opts) {
    opts = opts || {};
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer = null, held = false;

    const step = () => {
      const first = scroller.firstElementChild;
      if (!first) return 0;
      const gap = parseFloat(getComputedStyle(scroller).columnGap) || 0;
      return first.getBoundingClientRect().width + gap;
    };
    const atEnd = () => scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 4;
    const atStart = () => scroller.scrollLeft <= 4;

    function next() {
      if (atEnd()) scroller.scrollTo({ left: 0, behavior: "smooth" });
      else scroller.scrollBy({ left: step(), behavior: "smooth" });
    }
    function prev() {
      if (atStart()) scroller.scrollTo({ left: scroller.scrollWidth, behavior: "smooth" });
      else scroller.scrollBy({ left: -step(), behavior: "smooth" });
    }
    function play() {
      stop();
      if (!opts.auto || reduce) return;
      timer = setInterval(() => { if (!held && !document.hidden && scroller.scrollWidth > scroller.clientWidth + 4) next(); }, opts.interval || 5000);
    }
    function stop() { clearInterval(timer); timer = null; }

    // berhenti saat kursor/fokus di atasnya
    const pause = () => { held = true; };
    const resume = () => { held = false; };
    scroller.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") pause(); });
    scroller.addEventListener("pointerleave", resume);
    scroller.addEventListener("focusin", pause);
    scroller.addEventListener("focusout", resume);

    // seret dengan mouse (sentuhan sudah native)
    let down = false, moved = false, sx = 0, sl = 0;
    scroller.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      down = true; moved = false; sx = e.clientX; sl = scroller.scrollLeft;
    });
    window.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (!moved && Math.abs(dx) > 6) { moved = true; scroller.classList.add("dragging"); scroller.style.scrollSnapType = "none"; }
      if (moved) scroller.scrollLeft = sl - dx;
    });
    window.addEventListener("pointerup", () => {
      if (!down) return;
      down = false;
      if (moved) {
        scroller.classList.remove("dragging");
        scroller.style.scrollSnapType = "";
        const s = step() || 1;
        scroller.scrollTo({ left: Math.round(scroller.scrollLeft / s) * s, behavior: "smooth" });
        setTimeout(() => { moved = false; }, 0);
      }
    });
    // klik setelah menyeret tidak boleh membuka kartu
    scroller.addEventListener("click", (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);

    document.addEventListener("visibilitychange", () => { held = document.hidden; });
    play();
    return { next, prev, play, stop, step };
  }

  // ---------- keranjang ----------
  const lineCamera = (l) => state.cameras.find((c) => String(c.id) === String(l.id));
  const cartLines = () => state.cart.items.map((l) => ({ line: l, cam: lineCamera(l) })).filter((x) => x.cam);
  const cartTotal = () => cartLines().reduce((s, x) => s + rate(x.cam) * x.line.qty, 0) * state.cart.days;
  const cartQty = () => cartLines().reduce((s, x) => s + x.line.qty, 0);

  function addToCart(id, qty) {
    const cam = state.cameras.find((c) => String(c.id) === String(id));
    if (!cam) return;
    if (cam.stock < 1) { toast("Stok " + cam.name + " sedang habis.", "error"); return; }
    let line = state.cart.items.find((l) => String(l.id) === String(id));
    if (!line) { line = { id: cam.id, qty: 0 }; state.cart.items.push(line); }
    const want = line.qty + (qty || 1);
    if (want > cam.stock) { line.qty = cam.stock; toast("Stok " + cam.name + " hanya " + cam.stock + " unit.", "error"); }
    else { line.qty = want; toast(cam.name + " masuk keranjang."); }
    saveCart(); renderCartBadge(); if ($("#cart").open) renderCart();
  }
  function setQty(id, qty) {
    const cam = state.cameras.find((c) => String(c.id) === String(id));
    const i = state.cart.items.findIndex((l) => String(l.id) === String(id));
    if (i < 0) return;
    if (qty <= 0) state.cart.items.splice(i, 1);
    else state.cart.items[i].qty = Math.min(qty, cam ? cam.stock : qty);
    saveCart(); renderCartBadge(); renderCart();
  }
  function renderCartBadge() {
    const n = cartQty(), b = $("#cartCount");
    b.textContent = n; b.hidden = n === 0;
  }

  function renderCart() {
    const body = $("#cartBody"), foot = $("#cartFoot");
    body.replaceChildren(); foot.replaceChildren();
    const lines = cartLines();
    if (!lines.length) {
      body.append(el("div", { class: "empty" },
        el("div", { class: "empty-ic", html: icon("bag") }),
        el("h4", {}, "Keranjang masih kosong"),
        el("p", {}, "Tambahkan kamera dari katalog untuk menghitung biaya sewa.")));
      foot.append(el("button", { class: "btn dark wide", type: "button", onclick: () => { $("#cart").close(); $("#catalog").scrollIntoView({ behavior: "smooth" }); } }, "Lihat katalog"));
      return;
    }
    lines.forEach(({ line, cam }) => {
      const src = imgURL(cam.image_url);
      body.append(el("div", { class: "cart-line" },
        el("div", { class: "cart-thumb" }, src ? el("img", { src, alt: "" }) : el("span", { html: icon("camera") })),
        el("div", { class: "cart-info" },
          el("strong", {}, cam.name),
          el("span", {}, rupiah(rate(cam)) + " / hari"),
          el("div", { class: "stepper sm" },
            el("button", { type: "button", "aria-label": "Kurangi", onclick: () => setQty(cam.id, line.qty - 1), html: icon("minus") }),
            el("b", {}, line.qty),
            el("button", { type: "button", "aria-label": "Tambah", disabled: line.qty >= cam.stock, onclick: () => setQty(cam.id, line.qty + 1), html: icon("plus") }))),
        el("div", { class: "cart-right" },
          el("strong", {}, rupiah(rate(cam) * line.qty * state.cart.days)),
          el("button", { class: "link-del", type: "button", "aria-label": "Hapus " + cam.name, onclick: () => setQty(cam.id, 0), html: icon("trash") }))));
    });

    const days = el("div", { class: "days" },
      el("span", {}, "Lama sewa"),
      el("div", { class: "stepper" },
        el("button", { type: "button", "aria-label": "Kurangi hari", disabled: state.cart.days <= 1, onclick: () => { state.cart.days--; saveCart(); renderCart(); }, html: icon("minus") }),
        el("b", {}, state.cart.days + " hari"),
        el("button", { type: "button", "aria-label": "Tambah hari", disabled: state.cart.days >= 30, onclick: () => { state.cart.days++; saveCart(); renderCart(); }, html: icon("plus") })));
    foot.append(days,
      el("div", { class: "total" }, el("span", {}, "Total"), el("strong", {}, rupiah(cartTotal()))),
      el("button", { class: "btn dark wide", type: "button", onclick: () => { $("#cart").close(); window.LensoraOrder.checkout(); }, html: icon("bag") + "<span>Pesan sekarang</span>" }),
      el("button", { class: "btn ghost wide", type: "button", onclick: () => { state.cart.items = []; saveCart(); renderCartBadge(); renderCart(); } }, "Kosongkan keranjang"),
      el("p", { class: "note" }, "Pesanan dikirim ke admin untuk dikonfirmasi. Stok baru dikunci setelah disetujui."));
  }

  async function copySummary() {
    const lines = cartLines();
    const text = ["Permintaan sewa LENSORA"]
      .concat(lines.map(({ line, cam }) => "- " + cam.name + " x" + line.qty + " (" + rupiah(rate(cam)) + "/hari)"))
      .concat(["Lama sewa: " + state.cart.days + " hari", "Total: " + rupiah(cartTotal())]).join("\n");
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else { const ta = el("textarea", { style: "position:fixed;opacity:0" }); ta.value = text; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      toast("Ringkasan disalin. Kirim ke admin LENSORA.");
    } catch (e) { toast("Gagal menyalin ringkasan.", "error"); }
  }

  // ---------- kartu & detail ----------
  function photo(cam, cls) {
    const src = imgURL(cam.image_url);
    return el("div", { class: cls || "ph" }, src ? el("img", { src, alt: cam.name, loading: "lazy" }) : el("span", { class: "ph-empty", html: icon("camera") }));
  }

  function card(cam) {
    const out = cam.stock < 1;
    const open = () => openDetail(cam);
    const add = el("button", { class: "add", type: "button", disabled: out, "aria-label": "Tambah " + cam.name + " ke keranjang", html: icon("plus"),
      onclick: (e) => { e.stopPropagation(); addToCart(cam.id, 1); } });
    const badges = el("div", { class: "ph-badges" },
      el("span", { class: "chip" }, cam.category || "Kamera"),
      out ? el("span", { class: "chip bad" }, "Stok habis") : (cam.stock <= 2 ? el("span", { class: "chip warn" }, "Sisa " + cam.stock) : null));
    const ph = photo(cam); ph.append(badges);
    return el("article", { class: "pcard", tabindex: "0", role: "button", "aria-label": "Lihat detail " + cam.name, onclick: open,
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } },
      ph,
      el("div", { class: "pbody" },
        el("span", { class: "brand-t" }, cam.brand || ""),
        el("h3", {}, cam.name),
        el("div", { class: "pfoot" },
          el("div", { class: "price" }, rupiah(rate(cam)), el("small", {}, " / hari")),
          add)));
  }

  function openDetail(cam) {
    const dlg = $("#detail");
    let qty = 1;
    const out = cam.stock < 1;
    const qtyEl = el("b", {}, qty);
    const minus = el("button", { type: "button", "aria-label": "Kurangi", html: icon("minus"), disabled: true });
    const plus = el("button", { type: "button", "aria-label": "Tambah", html: icon("plus"), disabled: cam.stock <= 1 });
    const sync = () => { qtyEl.textContent = qty; minus.disabled = qty <= 1; plus.disabled = qty >= cam.stock; };
    minus.onclick = () => { qty = Math.max(1, qty - 1); sync(); };
    plus.onclick = () => { qty = Math.min(cam.stock, qty + 1); sync(); };

    dlg.replaceChildren(
      el("div", { class: "modal-head" }, el("span", { class: "chip" }, cam.category || "Kamera"),
        el("button", { class: "round", type: "button", "aria-label": "Tutup", onclick: () => dlg.close(), html: icon("x") })),
      el("div", { class: "modal-body" },
        photo(cam, "ph big"),
        el("p", { class: "brand-t" }, cam.brand || ""),
        el("h3", { id: "dName", class: "d-name" }, cam.name),
        el("div", { class: "d-price" }, rupiah(rate(cam)), el("small", {}, " / hari")),
        el("div", { class: "d-grid" },
          el("div", {}, el("span", {}, "Stok"), el("strong", {}, out ? "Habis" : cam.stock + " unit")),
          el("div", {}, el("span", {}, "Merek"), el("strong", {}, cam.brand || "-")),
          el("div", {}, el("span", {}, "Kategori"), el("strong", {}, cam.category || "-"))),
        cam.description ? el("p", { class: "d-desc" }, cam.description) : null),
      el("div", { class: "modal-foot" },
        out ? el("span", { class: "muted" }, "Stok sedang habis") : el("div", { class: "stepper" }, minus, qtyEl, plus),
        el("button", { class: "btn dark", type: "button", disabled: out, onclick: () => { addToCart(cam.id, qty); dlg.close(); }, html: icon("cart") + "<span>Tambah ke keranjang</span>" })));
    dlg.showModal();
  }

  // ---------- banner ----------
  let heroCar = null;
  function slideBrand() {
    return el("div", { class: "slide" },
      el("div", { class: "slide-text" },
        el("h1", {}, "Sewa kamera profesional untuk setiap momen."),
        el("p", {}, "Pilih unit, atur lama sewa, lalu kirim pesanan. Admin akan mengonfirmasi."),
        el("div", { class: "slide-cta" },
          el("button", { class: "btn gold", type: "button", onclick: () => $("#catalog").scrollIntoView({ behavior: "smooth" }) }, "Lihat katalog"))),
      el("div", { class: "slide-art" }, el("img", { class: "art-logo", src: "img/logo.png", alt: "" })));
  }
  function slideCamera(cam) {
    const src = imgURL(cam.image_url);
    return el("div", { class: "slide" },
      el("div", { class: "slide-text" },
        el("span", { class: "chip gold" }, cam.category || "Kamera"),
        el("h2", {}, cam.name),
        el("p", { class: "slide-price" }, rupiah(rate(cam)), el("small", {}, " / hari")),
        el("div", { class: "slide-cta" },
          el("button", { class: "btn gold", type: "button", onclick: () => openDetail(cam) }, "Lihat detail"),
          cam.stock > 0 ? el("button", { class: "btn outline", type: "button", onclick: () => addToCart(cam.id, 1) }, "Tambah ke keranjang") : null)),
      el("div", { class: "slide-art" }, el("div", { class: "art-tile" }, src ? el("img", { src, alt: cam.name }) : el("span", { class: "ph-empty", html: icon("camera") }))));
  }

  function renderHero() {
    const track = $("#heroTrack"), dots = $("#heroDots");
    track.replaceChildren(slideBrand());
    newest(3).forEach((c) => track.append(slideCamera(c)));
    const n = track.children.length;
    dots.replaceChildren();
    for (let i = 0; i < n; i++) {
      dots.append(el("button", { class: "dot" + (i === 0 ? " on" : ""), type: "button", "aria-label": "Slide " + (i + 1),
        onclick: () => track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" }) }));
    }
    if (!heroCar) {
      heroCar = carousel(track, { auto: true, interval: 5500 });
      $("#heroPrev").onclick = () => { heroCar.prev(); heroCar.play(); };
      $("#heroNext").onclick = () => { heroCar.next(); heroCar.play(); };
      let raf = 0;
      track.addEventListener("scroll", () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const i = Math.round(track.scrollLeft / (track.clientWidth || 1));
          [...$("#heroDots").children].forEach((d, k) => d.classList.toggle("on", k === i));
        });
      }, { passive: true });
    }
    $(".hero-ctrl").hidden = n < 2;
  }

  // ---------- daftar ----------
  const newest = (n) => [...state.cameras].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, n);

  function renderCats() {
    const cats = ["Semua"].concat([...new Set(state.cameras.map((c) => c.category).filter(Boolean))].sort());
    const row = $("#cats"); row.replaceChildren();
    cats.forEach((c) => row.append(el("button", { class: "pill" + (c === state.cat ? " on" : ""), type: "button", onclick: () => { state.cat = c; state.limit = 8; renderCats(); renderGrid(); } }, c)));
  }

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let list = state.cameras.filter((c) =>
      (state.cat === "Semua" || c.category === state.cat) &&
      (!q || [c.name, c.brand, c.category].some((v) => String(v || "").toLowerCase().includes(q))));
    const s = state.sort;
    list.sort((a, b) =>
      s === "price-asc" ? rate(a) - rate(b) :
      s === "price-desc" ? rate(b) - rate(a) :
      s === "name" ? String(a.name).localeCompare(String(b.name)) :
      Number(b.id) - Number(a.id));
    return list;
  }

  function renderGrid() {
    const grid = $("#grid"), list = filtered();
    grid.replaceChildren();
    $("#resultCount").textContent = state.cameras.length ? "(" + list.length + ")" : "";
    if (!list.length) {
      grid.append(el("div", { class: "empty wide-col" },
        el("div", { class: "empty-ic", html: icon("search") }),
        el("h4", {}, "Kamera tidak ditemukan"),
        el("p", {}, "Coba kata kunci lain atau pilih kategori Semua."),
        el("button", { class: "btn ghost", type: "button", onclick: () => { state.q = ""; state.cat = "Semua"; $("#searchInput").value = ""; renderCats(); renderGrid(); } }, "Atur ulang")));
      $("#moreWrap").hidden = true; return;
    }
    list.slice(0, state.limit).forEach((c) => grid.append(card(c)));
    $("#moreWrap").hidden = list.length <= state.limit;
  }

  function renderRail() {
    const rail = $("#rail"), items = newest(8);
    $("#newBlock").hidden = items.length < 2;
    rail.replaceChildren(...items.map(card));
  }

  function renderBrands() {
    const brands = [...new Set(state.cameras.map((c) => c.brand).filter(Boolean))].sort();
    $("#brandBlock").hidden = !brands.length;
    $("#brands").replaceChildren(...brands.map((b) => el("button", { class: "pill", type: "button", onclick: () => {
      state.q = b; state.cat = "Semua"; $("#searchInput").value = b; renderCats(); renderGrid(); $("#catalog").scrollIntoView({ behavior: "smooth" }); } }, b)));
  }

  function showSkeleton() {
    $("#grid").replaceChildren(...Array.from({ length: 4 }, () => el("div", { class: "pcard skel" })));
  }
  function showError() {
    $("#grid").replaceChildren(el("div", { class: "empty wide-col" },
      el("div", { class: "empty-ic bad", html: icon("alert") }),
      el("h4", {}, "Katalog belum bisa dimuat"),
      el("p", {}, "Pastikan cloud-service berjalan, lalu coba lagi."),
      el("button", { class: "btn dark", type: "button", onclick: load }, "Coba lagi")));
    $("#moreWrap").hidden = true; $("#newBlock").hidden = true; $("#brandBlock").hidden = true;
  }

  let railCar = null;
  async function load() {
    showSkeleton();
    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      state.cameras = Array.isArray(data) ? data : [];
    } catch (e) { state.cameras = []; renderHero(); renderCats(); renderCartBadge(); showError(); return; }
    renderHero(); renderCats(); renderRail(); renderGrid(); renderBrands(); renderCartBadge();
    if (!railCar) {
      railCar = carousel($("#rail"), { auto: true, interval: 3800 });
      $("#railPrev").onclick = () => { railCar.prev(); railCar.play(); };
      $("#railNext").onclick = () => { railCar.next(); railCar.play(); };
    }
  }

  // ---------- pasang ----------
  document.querySelectorAll("[data-icon]").forEach((n) => { n.outerHTML = icon(n.dataset.icon); });

  $("#searchForm").addEventListener("submit", (e) => e.preventDefault());
  $("#searchInput").addEventListener("input", (e) => { state.q = e.target.value; state.limit = 8; renderGrid(); });
  $("#sortBy").addEventListener("change", (e) => { state.sort = e.target.value; renderGrid(); });
  $("#moreBtn").addEventListener("click", () => { state.limit += 8; renderGrid(); });
  $("#cartBtn").addEventListener("click", () => { renderCart(); $("#cart").showModal(); });
  $("#cartClose").addEventListener("click", () => $("#cart").close());
  ["#cart", "#detail"].forEach((s) => $(s).addEventListener("click", (e) => { if (e.target === $(s)) $(s).close(); }));

  // dipakai pesan.js (formulir pesan & lacak pesanan)
  window.LensoraStore = {
    cart: () => cartLines().map(({ line, cam }) => ({ id: cam.id, name: cam.name, qty: line.qty, rate: rate(cam) })),
    days: () => state.cart.days,
    total: cartTotal,
    clear: () => { state.cart.items = []; saveCart(); renderCartBadge(); },
    openCart: () => { renderCart(); $("#cart").showModal(); },
    icon, toast
  };

  loadCart();
  renderHero();   // banner pertama langsung tampil, sisanya menyusul setelah data tiba
  renderCartBadge();
  load();
})();