/* PELANGGAN — bicara ke local-service lewat REST API */
(function () {
  const L = window.LENSORA;
  const { el, icon, initials, formatDate, toast, confirmDialog, stateBox, pager, setFieldError, clearErrors } = L;

  const API = L.CONFIG.LOCAL_URL + "/api/customers";
  const PER_PAGE = 10;

  const $ = (id) => document.getElementById(id);
  const form = $("customerForm");
  const modal = $("customerModal");

  let customers = [];
  let page = 1;
  let editId = null;

  // samarkan nomor identitas: tampilkan 4 digit terakhir saja
  const maskId = (v) => !v ? "—" : "•••• " + String(v).slice(-4);

  // 1. LOAD
  async function loadCustomers() {
    $("tableMount").replaceChildren(...[1, 2, 3, 4].map(() => el("div", { class: "skeleton sk-row" })));
    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error("HTTP " + res.status);
      customers = await res.json();
      $("totalCustomers").textContent = customers.length;
      $("latestCustomer").textContent = customers.length ? customers[0].name : "—";
      render();
    } catch (err) {
      console.error("LOAD CUSTOMERS ERROR:", err);
      $("tableMount").replaceChildren(stateBox({
        icon: "alert", type: "error", title: "Data pelanggan tidak dapat dimuat",
        text: "Pastikan local-service berjalan di port 3001, lalu coba lagi.",
        action: { label: "Coba lagi", onClick: loadCustomers }
      }));
      $("pagerMount").replaceChildren();
    }
  }

  // 2. RENDER TABEL
  function filtered() {
    const q = $("searchCustomer").value.toLowerCase().trim();
    if (!q) return customers;
    return customers.filter((c) => [c.name, c.phone, c.email].some((v) => (v || "").toLowerCase().includes(q)));
  }

  function row(c) {
    return el("tr", {},
      el("td", {}, el("div", { class: "cell-person" },
        el("div", { class: "avatar" }, initials(c.name)),
        el("div", {}, el("strong", {}, c.name), el("span", {}, c.email || "Tanpa email")))),
      el("td", { class: "mono" }, c.phone),
      el("td", { class: "mono muted" }, maskId(c.identity_number)),
      el("td", { class: "muted" }, c.address || "—"),
      el("td", { class: "muted", style: "white-space:nowrap" }, formatDate(c.created_at)),
      el("td", {}, el("div", { class: "cell-actions" },
        el("button", { class: "icon-btn", type: "button", title: "Edit", "aria-label": "Edit " + c.name, html: icon("edit"), onclick: () => openModal(c) }),
        el("button", { class: "icon-btn danger", type: "button", title: "Hapus", "aria-label": "Hapus " + c.name, html: icon("trash"), onclick: () => removeCustomer(c) }))));
  }

  function render() {
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
    if (page > pages) page = pages;

    $("pagerMount").replaceChildren();

    if (!customers.length) {
      $("tableMount").replaceChildren(stateBox({
        icon: "users", title: "Belum ada pelanggan",
        text: "Tambahkan pelanggan pertama agar bisa dipilih saat membuat penyewaan.",
        action: { label: "Tambah pelanggan", onClick: () => openModal() }
      }));
      return;
    }
    if (!list.length) {
      $("tableMount").replaceChildren(stateBox({ icon: "search", title: "Tidak ada hasil", text: "Coba kata kunci lain." }));
      return;
    }

    const slice = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    $("tableMount").replaceChildren(el("table", { class: "table" },
      el("thead", {}, el("tr", {},
        ...["Pelanggan", "Telepon", "Identitas", "Alamat", "Terdaftar", ""].map((h) => el("th", {}, h)))),
      el("tbody", {}, ...slice.map(row))));

    $("pagerMount").append(pager({
      total: list.length, page, perPage: PER_PAGE, noun: "pelanggan",
      onChange: (p) => { page = p; render(); }
    }));
  }

  $("searchCustomer").addEventListener("input", () => { page = 1; render(); });

  // 3. MODAL
  function openModal(c) {
    editId = c ? c.id : null;
    form.reset();
    clearErrors(form);

    $("modalTitle").textContent = c ? "Edit pelanggan" : "Tambah pelanggan";
    $("submitBtn").textContent = c ? "Simpan perubahan" : "Simpan pelanggan";

    if (c) {
      form.elements.name.value = c.name;
      form.elements.phone.value = c.phone;
      form.elements.email.value = c.email || "";
      form.elements.identity_number.value = c.identity_number || "";
      form.elements.address.value = c.address || "";
    }
    modal.showModal();
    form.elements.name.focus();
  }
  const closeModal = () => modal.close();

  $("addBtn").addEventListener("click", () => openModal());
  $("closeModal").addEventListener("click", closeModal);
  $("cancelForm").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });

  // 4. VALIDASI + SIMPAN
  function validate() {
    clearErrors(form);
    const f = form.elements;
    let ok = true;
    const fail = (input, msg) => { setFieldError(input, msg); ok = false; };

    if (!f.name.value.trim()) fail(f.name, "Nama lengkap wajib diisi.");

    const phone = f.phone.value.trim();
    if (!phone) fail(f.phone, "Nomor telepon wajib diisi.");
    else if (!/^(\+62|62|0)[0-9\s-]{7,14}$/.test(phone)) fail(f.phone, "Format nomor tidak valid. Contoh: 081234567890");

    const email = f.email.value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(f.email, "Format email tidak valid.");

    const id = f.identity_number.value.trim();
    if (id && !/^[0-9]{8,20}$/.test(id)) fail(f.identity_number, "Nomor identitas hanya berisi angka (8–20 digit).");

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
      const body = Object.fromEntries(new FormData(form).entries());
      const res = await fetch(editId !== null ? `${API}/${editId}` : API, {
        method: editId !== null ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || "Gagal menyimpan pelanggan.");

      toast(result.message || "Pelanggan tersimpan");
      closeModal();
      await loadCustomers();
    } catch (err) {
      console.error("SAVE CUSTOMER ERROR:", err);
      toast(err.message || "Terjadi kesalahan.", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });

  // 5. HAPUS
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
      await loadCustomers();
    } catch (err) {
      console.error("DELETE CUSTOMER ERROR:", err);
      toast(err.message || "Gagal menghapus pelanggan.", "error");
    }
  }

  loadCustomers().then(() => {
    if (new URLSearchParams(location.search).get("new") === "1") {
      history.replaceState(null, "", location.pathname);
      openModal();
    }
  });
})();