/* DATA KAMERA — bicara ke cloud-service (Neon) lewat REST API */
(function () {
  const L = window.LENSORA;
  const { el, icon, rupiah, imageURL, formatDate, toast, confirmDialog, stateBox, pager, setFieldError, clearErrors } = L;

  const API = L.CONFIG.CLOUD_URL + "/api/cameras";
  const PER_PAGE = 9;
  const MAX_SIZE = 5 * 1024 * 1024;
  const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

  const $ = (id) => document.getElementById(id);
  const grid = $("cameraGrid");
  const form = $("cameraForm");
  const modal = $("cameraModal");
  const fileInput = $("cameraImage");

  let cameras = [];
  let page = 1;
  let editId = null;
  let originalImage = null;
  let blobURL = null;

  // 1. LOAD DATA
  async function loadCameras() {
    grid.replaceChildren(el("div", { class: "camera-grid" },
      ...[1, 2, 3].map(() => el("div", { class: "skeleton sk-card" }))));

    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error("HTTP " + res.status);
      cameras = await res.json();
      $("totalCameras").textContent = cameras.length;
      $("totalStock").textContent = cameras.reduce((s, c) => s + Number(c.stock || 0), 0);
      fillFilters();
      render();
    } catch (err) {
      console.error("LOAD CAMERAS ERROR:", err);
      grid.replaceChildren(el("div", { class: "card" }, stateBox({
        icon: "alert", type: "error",
        title: "Katalog tidak dapat dimuat",
        text: "Pastikan cloud-service berjalan di port 4000, lalu coba lagi.",
        action: { label: "Coba lagi", onClick: loadCameras }
      })));
      $("pagerMount").replaceChildren();
    }
  }

  function fillFilters() {
    const fill = (select, values, placeholder) => {
      const current = select.value;
      select.replaceChildren(el("option", { value: "" }, placeholder),
        ...[...new Set(values.filter(Boolean))].sort().map((v) => el("option", { value: v }, v)));
      select.value = values.includes(current) ? current : "";
    };
    fill($("filterCategory"), cameras.map((c) => c.category), "Semua kategori");
    fill($("filterBrand"), cameras.map((c) => c.brand), "Semua merek");
  }

  // 2. FILTER + SORT + RENDER
  function visibleCameras() {
    const q = $("searchCamera").value.toLowerCase().trim();
    const cat = $("filterCategory").value;
    const brand = $("filterBrand").value;
    const sort = $("sortBy").value;

    const list = cameras.filter((c) =>
      (!cat || c.category === cat) &&
      (!brand || c.brand === brand) &&
      (!q || [c.name, c.brand, c.category].some((v) => (v || "").toLowerCase().includes(q))));

    const by = {
      "newest": (a, b) => b.id - a.id,
      "price-asc": (a, b) => a.daily_rate - b.daily_rate,
      "price-desc": (a, b) => b.daily_rate - a.daily_rate,
      "name": (a, b) => a.name.localeCompare(b.name)
    }[sort];
    return list.sort(by);
  }

  function cameraCard(c) {
    const photo = el("div", { class: "camera-photo", html: icon("camera") });
    const src = imageURL(c.image_url);
    if (src) {
      const img = el("img", { src, alt: c.name, loading: "lazy" });
      img.addEventListener("error", () => img.remove());
      img.addEventListener("load", () => photo.querySelector("svg")?.remove());
      photo.append(img);
    }
    const soldOut = Number(c.stock) === 0;
    photo.append(el("span", { class: "badge " + (soldOut ? "bad" : "") }, soldOut ? "Stok habis" : c.category || "Camera"));

    return el("article", {
      class: "card camera-card", tabindex: "0", role: "button",
      "aria-label": "Lihat detail " + c.name,
      onclick: () => openDetail(c),
      onkeydown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) { e.preventDefault(); openDetail(c); } }
    },
      photo,
      el("div", { class: "camera-body" },
        el("div", { class: "camera-brand" }, c.brand),
        el("h3", { class: "camera-name" }, c.name),
        c.description ? el("p", { class: "camera-desc" }, c.description) : null,
        el("div", { class: "camera-foot" },
          el("div", {},
            el("div", { class: "price" }, rupiah(c.daily_rate), el("small", {}, " / hari")),
            el("div", { class: "stock-note" }, `${c.stock} unit terdaftar`)),
          el("div", { class: "cell-actions" },
            el("button", { class: "icon-btn", type: "button", title: "Edit", "aria-label": "Edit " + c.name, html: icon("edit"), onclick: (e) => { e.stopPropagation(); openModal(c); } }),
            el("button", { class: "icon-btn danger", type: "button", title: "Hapus", "aria-label": "Hapus " + c.name, html: icon("trash"), onclick: (e) => { e.stopPropagation(); removeCamera(c); } })))));
  }

  function render() {
    const list = visibleCameras();
    const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
    if (page > pages) page = pages;

    grid.replaceChildren();
    $("pagerMount").replaceChildren();

    if (!cameras.length) {
      grid.append(el("div", { class: "card" }, stateBox({
        icon: "camera", title: "Belum ada kamera",
        text: "Mulai dengan menambahkan kamera pertama Anda ke inventaris.",
        action: { label: "Tambah kamera", onClick: () => openModal() }
      })));
      return;
    }
    if (!list.length) {
      grid.append(el("div", { class: "card" }, stateBox({
        icon: "search", title: "Tidak ada hasil",
        text: "Coba ubah kata kunci atau reset filter."
      })));
      return;
    }

    const slice = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    grid.append(el("div", { class: "camera-grid" }, ...slice.map(cameraCard)));
    $("pagerMount").append(pager({
      total: list.length, page, perPage: PER_PAGE, noun: "kamera",
      onChange: (p) => { page = p; render(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    }));
  }

  ["searchCamera", "filterCategory", "filterBrand", "sortBy"].forEach((id) =>
    $(id).addEventListener("input", () => { page = 1; render(); }));

  // 3. MODAL + PREVIEW FOTO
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

  function clearNewImage() {
    fileInput.value = "";
    if (blobURL) { URL.revokeObjectURL(blobURL); blobURL = null; }
    $("removeImage").hidden = true;
    $("imageErr").textContent = "";
    $("imageErr").style.display = "";
    setPreview(originalImage ? imageURL(originalImage) : null);
  }

  function imageError(msg) {
    const e = $("imageErr");
    e.textContent = msg;
    e.style.display = msg ? "block" : "";
  }

  function handleFile(file) {
    if (!file) return;
    if (!ALLOWED.includes(file.type)) { clearNewImage(); imageError("Format foto harus JPG, PNG, atau WEBP."); return; }
    if (file.size > MAX_SIZE)        { clearNewImage(); imageError("Ukuran foto maksimal 5 MB."); return; }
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

  function openModal(camera) {
    editId = camera ? camera.id : null;
    originalImage = camera ? camera.image_url || null : null;

    form.reset();
    clearErrors(form);
    clearNewImage();

    $("modalTitle").textContent = camera ? "Edit kamera" : "Tambah kamera";
    $("submitBtn").textContent = camera ? "Simpan perubahan" : "Simpan kamera";

    if (camera) {
      form.elements.name.value = camera.name;
      form.elements.brand.value = camera.brand;
      form.elements.category.value = camera.category || "Mirrorless";
      form.elements.daily_rate.value = Math.round(Number(camera.daily_rate));
      form.elements.stock.value = camera.stock;
      form.elements.description.value = camera.description || "";
    }
    setPreview(originalImage ? imageURL(originalImage) : null);
    modal.showModal();
    form.elements.name.focus();
  }

  function closeModal() { modal.close(); }
  $("addBtn").addEventListener("click", () => openModal());
  $("closeModal").addEventListener("click", closeModal);
  $("cancelForm").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });

  // DETAIL KAMERA (klik kartu)
  function openDetail(c) {
    const photo = el("div", { class: "detail-photo", html: icon("camera") });
    const src = imageURL(c.image_url);
    if (src) {
      const img = el("img", { src, alt: c.name });
      img.addEventListener("error", () => img.remove());
      img.addEventListener("load", () => photo.querySelector("svg")?.remove());
      photo.append(img);
    }
    const info = (label, value) => el("div", {}, el("span", {}, label), el("strong", {}, value));

    const dlg = el("dialog", { class: "modal" },
      el("div", { class: "modal-head" },
        el("h3", {}, "Detail kamera"),
        el("button", { class: "icon-btn", type: "button", "aria-label": "Tutup", html: icon("x"), onclick: () => dlg.close() })),
      el("div", { class: "modal-body" },
        photo,
        el("div", { class: "detail-meta" },
          el("span", { class: "tag" }, c.category || "Camera"),
          el("span", { class: "camera-brand" }, c.brand)),
        el("h2", { class: "detail-name" }, c.name),
        el("div", { class: "detail-grid" },
          info("Harga sewa", rupiah(c.daily_rate) + " / hari"),
          info("Stok", c.stock + " unit"),
          info("Ditambahkan", formatDate(c.created_at))),
        el("p", { class: "detail-desc" }, c.description || "Belum ada deskripsi untuk kamera ini.")),
      el("div", { class: "modal-foot" },
        el("button", { class: "btn btn-ghost", type: "button", onclick: () => { dlg.close(); removeCamera(c); } }, "Hapus"),
        el("button", { class: "btn btn-primary", type: "button", onclick: () => { dlg.close(); openModal(c); } }, "Edit kamera")));

    dlg.addEventListener("close", () => dlg.remove());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    dlg.showModal();
  }

  // 4. VALIDASI + SIMPAN
  function validate() {
    clearErrors(form);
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
      await loadCameras();
    } catch (err) {
      console.error("SAVE CAMERA ERROR:", err);
      toast(err.message || "Terjadi kesalahan.", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });

  // 5. HAPUS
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
      await loadCameras();
    } catch (err) {
      console.error("DELETE CAMERA ERROR:", err);
      toast(err.message || "Gagal menghapus kamera.", "error");
    }
  }

  // START (?new=1 buka form tambah, ?id=5 buka detail kamera nomor 5)
  loadCameras().then(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("new") === "1") {
      history.replaceState(null, "", location.pathname);
      openModal();
    } else if (params.get("id")) {
      const target = cameras.find((c) => String(c.id) === params.get("id"));
      history.replaceState(null, "", location.pathname);
      if (target) openDetail(target);
    }
  });
})();