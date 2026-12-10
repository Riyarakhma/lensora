/* =========================================================
   LENSORA – Kelola Kamera (admin)
   Bicara ke cloud-service lewat REST API:
   GET / POST / PUT / DELETE  {CLOUD_URL}/api/cameras
   Halaman ini berdiri sendiri (tidak butuh layout.js).
   ========================================================= */
(function () {
  "use strict";

  const CLOUD_URL = window.LENSORA_CLOUD_URL || "https://lensora-mu.vercel.app";
  const API = CLOUD_URL + "/api/cameras";
  const STEP = 8;
  const MAX_SIZE = 4 * 1024 * 1024;
  const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

  // ---------- ikon ----------
  const I = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    camera: '<path d="M14.5 4h-5L8 6H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="12.5" r="3.5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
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
  const hydrate = (root) => (root || document).querySelectorAll("i[data-icon]").forEach((n) => { n.outerHTML = icon(n.dataset.icon); });
  const rupiah = (v) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(v) || 0);
  const imgURL = (u) => (!u ? null : /^https?:/.test(u) ? u : CLOUD_URL + u);
  const formatDate = (v) => {
    const d = new Date(v);
    return isNaN(d) ? "-" : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  };

  function toast(msg, type) {
    const t = el("div", { class: "toast " + (type || ""), role: "status" },
      el("span", { html: icon(type === "error" ? "alert" : "check") }), el("span", {}, msg));
    $("toasts").append(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 3200);
  }

  // dialog konfirmasi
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
    return el("div", { class: "empty wide-col" },
      el("div", { class: "empty-ic" + (bad ? " bad" : ""), html: icon(ic) }),
      el("h4", {}, title),
      el("p", {}, text),
      action ? el("button", { class: "btn dark", type: "button", onclick: action.onClick }, action.label) : null);
  }

  // ---------- state ----------
  const state = { cameras: [], cat: "Semua", q: "", sort: "new", limit: STEP };
  let editId = null;
  let originalImage = null;   // foto lama saat edit
  let blobURL = null;         // preview foto baru

  const grid = $("grid");
  const form = $("cameraForm");
  const modal = $("cameraModal");
  const fileInput = $("cameraImage");

  // =========================================================
  // 1. LOAD DATA
  // =========================================================
  async function load() {
    grid.replaceChildren(...[1, 2, 3, 4].map(() => el("div", { class: "pcard skel", "aria-hidden": "true" })));
    $("moreWrap").hidden = true;

    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error("HTTP " + res.status);
      state.cameras = await res.json();
      renderCats();
      render();
    } catch (err) {
      console.error("LOAD CAMERAS ERROR:", err);
      $("resultCount").textContent = "";
      $("summary").textContent = "";
      grid.replaceChildren(emptyState({
        ic: "alert", bad: true,
        title: "Data kamera tidak dapat dimuat",
        text: "Cloud-service tidak dapat dihubungi. Periksa koneksi internet, lalu coba lagi.",
        action: { label: "Coba lagi", onClick: load }
      }));
    }
  }

  function renderCats() {
    const cats = ["Semua", ...[...new Set(state.cameras.map((c) => c.category).filter(Boolean))].sort()];
    if (!cats.includes(state.cat)) state.cat = "Semua";
    $("cats").replaceChildren(...cats.map((c) =>
      el("button", {
        class: "pill" + (c === state.cat ? " on" : ""), type: "button",
        onclick: () => { state.cat = c; state.limit = STEP; renderCats(); render(); }
      }, c)));
  }

  // =========================================================
  // 2. FILTER + SORT + RENDER
  // =========================================================
  function visible() {
    const q = state.q.toLowerCase().trim();
    const list = state.cameras.filter((c) =>
      (state.cat === "Semua" || c.category === state.cat) &&
      (!q || [c.name, c.brand, c.category].some((v) => (v || "").toLowerCase().includes(q))));
    const by = {
      "new": (a, b) => b.id - a.id,
      "price-asc": (a, b) => a.daily_rate - b.daily_rate,
      "price-desc": (a, b) => b.daily_rate - a.daily_rate,
      "name": (a, b) => a.name.localeCompare(b.name)
    }[state.sort];
    return list.sort(by);
  }

  function photoBox(c, big) {
    const ph = el("div", { class: "ph" + (big ? " big" : "") }, el("div", { class: "ph-empty", html: icon("camera") }));
    const src = imgURL(c.image_url);
    if (src) {
      const img = el("img", { src, alt: c.name, loading: "lazy", draggable: "false" });
      img.addEventListener("load", () => ph.querySelector(".ph-empty")?.remove());
      img.addEventListener("error", () => img.remove());
      ph.append(img);
    }
    return ph;
  }

  function card(c) {
    const stock = Number(c.stock);
    const ph = photoBox(c);
    ph.append(el("div", { class: "ph-badges" },
      stock === 0 ? el("span", { class: "chip bad" }, "Stok habis")
        : stock <= 2 ? el("span", { class: "chip warn" }, "Sisa " + stock)
        : el("span", { class: "chip" }, c.category || "Camera")));

    return el("article", {
      class: "pcard", tabindex: "0", role: "button", "aria-label": "Lihat detail " + c.name,
      onclick: () => openDetail(c),
      onkeydown: (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); openDetail(c); } }
    },
      ph,
      el("div", { class: "pbody" },
        el("div", { class: "brand-t" }, c.brand),
        el("h3", {}, c.name),
        el("div", { class: "pfoot" },
          el("div", {},
            el("div", { class: "price" }, rupiah(c.daily_rate), el("small", {}, " / hari")),
            el("div", { class: "stock-line" }, stock + " unit")),
          el("div", { class: "acts" },
            el("button", { class: "round sm", type: "button", title: "Edit", "aria-label": "Edit " + c.name, html: icon("edit"),
              onclick: (e) => { e.stopPropagation(); openModal(c); } }),
            el("button", { class: "round sm danger", type: "button", title: "Hapus", "aria-label": "Hapus " + c.name, html: icon("trash"),
              onclick: (e) => { e.stopPropagation(); removeCamera(c); } })))));
  }

  function render() {
    const list = visible();
    const units = state.cameras.reduce((s, c) => s + Number(c.stock || 0), 0);

    $("summary").textContent = state.cameras.length
      ? `${state.cameras.length} jenis kamera · ${units} unit di inventaris` : "";
    $("resultCount").textContent = state.cameras.length ? `(${list.length})` : "";

    grid.replaceChildren();
    $("moreWrap").hidden = true;

    if (!state.cameras.length) {
      grid.append(emptyState({
        ic: "camera", title: "Belum ada kamera",
        text: "Mulai dengan menambahkan kamera pertama ke inventaris.",
        action: { label: "Tambah kamera", onClick: () => openModal() }
      }));
      return;
    }
    if (!list.length) {
      grid.append(emptyState({ ic: "search", title: "Tidak ada hasil", text: "Coba ubah kata kunci atau pilih kategori lain." }));
      return;
    }

    grid.append(...list.slice(0, state.limit).map(card));
    $("moreWrap").hidden = list.length <= state.limit;
  }

  $("searchForm").addEventListener("submit", (e) => e.preventDefault());
  $("searchInput").addEventListener("input", (e) => { state.q = e.target.value; state.limit = STEP; render(); });
  $("sortBy").addEventListener("change", (e) => { state.sort = e.target.value; state.limit = STEP; render(); });
  $("moreBtn").addEventListener("click", () => { state.limit += STEP; render(); });

  // =========================================================
  // 3. DETAIL (klik kartu)
  // =========================================================
  function openDetail(c) {
    const dlg = $("detail");
    const stock = Number(c.stock);
    dlg.replaceChildren(
      el("div", { class: "modal-head" },
        el("span", { class: "chip" }, c.category || "Camera"),
        el("button", { class: "round", type: "button", "aria-label": "Tutup", html: icon("x"), onclick: () => dlg.close() })),
      el("div", { class: "modal-body" },
        photoBox(c, true),
        el("div", { class: "brand-t" }, c.brand),
        el("h2", { class: "d-name", id: "dName" }, c.name),
        el("div", { class: "d-price" }, rupiah(c.daily_rate), el("small", {}, " / hari")),
        el("div", { class: "d-grid" },
          el("div", {}, el("span", {}, "Stok"), el("strong", {}, stock === 0 ? "Habis" : stock + " unit")),
          el("div", {}, el("span", {}, "Kategori"), el("strong", {}, c.category || "-")),
          el("div", {}, el("span", {}, "Ditambahkan"), el("strong", {}, formatDate(c.created_at)))),
        el("p", { class: "d-desc" }, c.description || "Belum ada deskripsi untuk kamera ini.")),
      el("div", { class: "modal-foot" },
        el("button", { class: "btn ghost", type: "button", onclick: () => { dlg.close(); removeCamera(c); } }, "Hapus"),
        el("button", { class: "btn dark", type: "button", onclick: () => { dlg.close(); openModal(c); } }, "Edit kamera")));
    dlg.showModal();
  }
  $("detail").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // =========================================================
  // 4. FORM + PREVIEW FOTO
  // =========================================================
  function setPreview(url) {
    const box = $("dropPreview");
    box.replaceChildren();
    if (url) {
      box.append(el("img", { src: url, alt: "Preview foto kamera" }));
      $("dropTitle").textContent = "Foto dipilih";
      $("dropHint").textContent = "Klik area ini untuk mengganti foto.";
    } else {
      box.innerHTML = icon("image");
      $("dropTitle").textContent = "Pilih atau seret foto ke sini";
      $("dropHint").textContent = "Foto produk dengan latar bersih terlihat paling baik.";
    }
  }

  function imageError(msg) {
    const e = $("imageErr");
    e.textContent = msg;
    e.classList.toggle("show", Boolean(msg));
  }

  function clearNewImage() {
    fileInput.value = "";
    if (blobURL) { URL.revokeObjectURL(blobURL); blobURL = null; }
    $("removeImage").hidden = true;
    imageError("");
    setPreview(originalImage ? imgURL(originalImage) : null);
  }

  function handleFile(file) {
    if (!file) return;
    if (!ALLOWED.includes(file.type)) { clearNewImage(); imageError("Format foto harus JPG, PNG, atau WEBP."); return; }
    if (file.size > MAX_SIZE) { clearNewImage(); imageError("Ukuran foto maksimal 4 MB."); return; }
    imageError("");
    if (blobURL) URL.revokeObjectURL(blobURL);
    blobURL = URL.createObjectURL(file);
    setPreview(blobURL);
    $("removeImage").hidden = false;
  }

  fileInput.addEventListener("change", () => handleFile(fileInput.files[0]));
  $("removeImage").addEventListener("click", (e) => { e.preventDefault(); clearNewImage(); });

  const drop = $("drop");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, () => drop.classList.add("drag")));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove("drag")));

  function clearErrors() {
    form.querySelectorAll(".field.invalid").forEach((f) => f.classList.remove("invalid"));
    form.querySelectorAll(".field .err").forEach((e) => { if (e.id !== "imageErr") e.textContent = ""; });
  }
  function setFieldError(input, msg) {
    const field = input.closest(".field");
    field.classList.add("invalid");
    field.querySelector(".err").textContent = msg;
  }

  function openModal(camera) {
    editId = camera ? camera.id : null;
    originalImage = camera ? camera.image_url || null : null;

    form.reset();
    clearErrors();
    clearNewImage();

    $("modalTitle").textContent = camera ? "Edit kamera" : "Tambah kamera";
    $("submitBtn").textContent = camera ? "Simpan perubahan" : "Simpan kamera";

    if (camera) {
      const f = form.elements;
      f.name.value = camera.name;
      f.brand.value = camera.brand;
      f.category.value = camera.category || "Mirrorless";
      f.daily_rate.value = Math.round(Number(camera.daily_rate));
      f.stock.value = camera.stock;
      f.description.value = camera.description || "";
    }
    setPreview(originalImage ? imgURL(originalImage) : null);
    modal.showModal();
    form.elements.name.focus();
  }

  function closeModal() { modal.close(); }
  $("addBtn").addEventListener("click", () => openModal());
  $("closeModal").addEventListener("click", closeModal);
  $("cancelForm").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });

  // =========================================================
  // 5. VALIDASI + SIMPAN (POST / PUT dengan FormData)
  // =========================================================
  function validate() {
    clearErrors();
    let ok = true;
    const f = form.elements;
    const fail = (input, msg) => { setFieldError(input, msg); ok = false; };

    if (!f.name.value.trim()) fail(f.name, "Nama kamera wajib diisi.");
    if (!f.brand.value.trim()) fail(f.brand, "Merek wajib diisi.");

    const rate = Number(f.daily_rate.value);
    if (!f.daily_rate.value || !Number.isFinite(rate) || rate <= 0) fail(f.daily_rate, "Masukkan harga sewa lebih dari 0.");

    const stock = Number(f.stock.value);
    if (f.stock.value === "" || !Number.isInteger(stock) || stock < 0) fail(f.stock, "Stok harus bilangan bulat 0 atau lebih.");

    if ($("imageErr").textContent) ok = false;

    if (!ok) form.querySelector(".field.invalid .input")?.focus();
    return ok;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!validate()) return;

    const btn = $("submitBtn");
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      const data = new FormData();
      const f = form.elements;
      data.append("name", f.name.value.trim());
      data.append("brand", f.brand.value.trim());
      data.append("category", f.category.value);
      data.append("daily_rate", String(Number(f.daily_rate.value)));
      data.append("stock", String(Number(f.stock.value)));
      data.append("description", f.description.value.trim());
      if (fileInput.files.length) data.append("image", fileInput.files[0]);

      const res = await fetch(editId !== null ? `${API}/${editId}` : API, {
        method: editId !== null ? "PUT" : "POST",
        body: data
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || "Gagal menyimpan kamera.");

      toast(result.message || "Kamera tersimpan");
      closeModal();
      await load();
    } catch (err) {
      console.error("SAVE CAMERA ERROR:", err);
      toast(err.message || "Terjadi kesalahan.", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });

  // =========================================================
  // 6. HAPUS
  // =========================================================
  async function removeCamera(camera) {
    const yes = await confirmDialog({
      title: "Hapus kamera ini?",
      message: `"${camera.name}" akan dihapus dari inventaris beserta fotonya. Tindakan ini tidak dapat dibatalkan.`,
      confirmText: "Ya, hapus", danger: true
    });
    if (!yes) return;

    try {
      const res = await fetch(`${API}/${camera.id}`, { method: "DELETE" });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || "Gagal menghapus kamera.");
      toast(result.message || "Kamera dihapus");
      await load();
    } catch (err) {
      console.error("DELETE CAMERA ERROR:", err);
      toast(err.message || "Gagal menghapus kamera.", "error");
    }
  }

  // =========================================================
  // START  (?new=1 membuka form, ?id=.. membuka detail; dipakai Dasbor)
  // =========================================================
  hydrate();
  load().then(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("new") === "1") {
      history.replaceState(null, "", location.pathname);
      openModal();
    } else if (params.get("id")) {
      const target = state.cameras.find((c) => String(c.id) === params.get("id"));
      history.replaceState(null, "", location.pathname);
      if (target) openDetail(target);
    }
  });
})();
