/* =========================================================
   LENSORA – Pesan & Lacak pesanan (halaman katalog)
   Bergantung pada katalog.js (window.LensoraStore: isi keranjang).
   Pesanan dikirim ke local-service:
     POST /api/orders         membuat pesanan "menunggu konfirmasi"
     POST /api/orders/track   cek status (kode pesanan + nomor HP)
   Stok baru dikurangi setelah admin menyetujui.
   ========================================================= */
(function () {
  "use strict";

  const S = window.LensoraStore;
  if (!S) return;

  const LOCAL = window.LENSORA_LOCAL_URL || "";
  const LAST_KEY = "lensora_last_order";
  const { icon, toast } = S;

  // ---------- helper ----------
  const $ = (s) => document.querySelector(s);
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
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const today = () => ymd(new Date());
  const addDays = (day, n) => { const [y, m, d] = day.split("-").map(Number); return ymd(new Date(y, m - 1, d + n)); };
  const fmtDay = (day) => {
    const [y, m, d] = String(day).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  };
  const STATUS = { pending: "Menunggu konfirmasi", active: "Disetujui", returned: "Selesai", rejected: "Ditolak", cancelled: "Dibatalkan" };

  async function post(path, body) {
    let res;
    try {
      res = await fetch(LOCAL + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch (e) {
      const err = new Error("Tidak dapat terhubung ke server. Periksa koneksi, lalu coba lagi.");
      err.status = 0;
      throw err;
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* abaikan */ }
    if (!res.ok) {
      const err = new Error((data && data.message) || "Terjadi kesalahan. Coba lagi.");
      err.status = res.status;
      err.errors = (data && data.errors) || {};
      throw err;
    }
    return data;
  }

  function field(label, input, opts) {
    opts = opts || {};
    // pesan galat hilang begitu kolom diperbaiki
    input.addEventListener("input", () => { const f = input.closest(".field"); if (f) f.classList.remove("invalid"); });
    return el("div", { class: "field" + (opts.span ? " span-2" : "") },
      el("label", { for: input.id }, label, opts.optional ? el("span", { class: "opt" }, " · opsional") : null),
      input,
      opts.hint ? el("span", { class: "hint" }, opts.hint) : null,
      el("span", { class: "err" }));
  }
  const setErr = (input, msg) => { const f = input.closest(".field"); f.classList.add("invalid"); f.querySelector(".err").textContent = msg; };
  const clearErrs = (form) => form.querySelectorAll(".field.invalid").forEach((f) => { f.classList.remove("invalid"); f.querySelector(".err").textContent = ""; });

  function closeBtn(dlg) {
    return el("button", { class: "round", type: "button", "aria-label": "Tutup", html: icon("x"), onclick: () => dlg.close() });
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else { const ta = el("textarea", { style: "position:fixed;opacity:0" }); ta.value = text; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      toast("Kode pesanan disalin.");
    } catch (e) { toast("Gagal menyalin kode.", "error"); }
  }

  // =========================================================
  // 1. PESAN
  // =========================================================
  function checkout() {
    const lines = S.cart();
    if (!lines.length) { toast("Keranjang masih kosong.", "error"); return; }

    const dlg = $("#checkout");
    const days = S.days();

    const name = el("input", { class: "input", id: "o-name", name: "name", placeholder: "Nama sesuai identitas", autocomplete: "name", maxlength: "80" });
    const phone = el("input", { class: "input", id: "o-phone", name: "phone", placeholder: "081234567890", type: "tel", inputmode: "tel", autocomplete: "tel", maxlength: "20" });
    const start = el("input", { class: "input", id: "o-start", name: "start_date", type: "date", min: today(), value: today() });
    const notes = el("textarea", { class: "input area", id: "o-notes", name: "notes", rows: "2", maxlength: "300", placeholder: "Keperluan sewa, jam pengambilan, dll." });
    const errBox = el("div", { class: "form-error", role: "alert" });

    const endText = el("strong", {});
    const syncEnd = () => { endText.textContent = start.value ? fmtDay(addDays(start.value, days)) : "-"; };
    start.addEventListener("input", syncEnd);
    syncEnd();

    const summary = el("div", { class: "sum" },
      ...lines.map((l) => el("div", { class: "sum-line" },
        el("span", {}, l.name + " × " + l.qty),
        el("strong", {}, rupiah(l.rate * l.qty * days)))),
      el("div", { class: "sum-line" }, el("span", {}, "Lama sewa"),
        el("strong", {}, days + " hari ", el("button", { class: "link-btn", type: "button", onclick: () => { dlg.close(); S.openCart(); } }, "Ubah"))),
      el("div", { class: "sum-line" }, el("span", {}, "Kembali pada"), endText),
      el("div", { class: "sum-total" }, el("span", {}, "Total perkiraan"), el("strong", {}, rupiah(S.total()))));

    const submit = el("button", { class: "btn dark", type: "submit", id: "o-submit" }, "Kirim pesanan");
    const form = el("form", { novalidate: true },
      el("div", { class: "modal-head" },
        el("h3", { class: "modal-title", id: "checkoutTitle" }, "Pesan sekarang"), closeBtn(dlg)),
      el("div", { class: "modal-body" },
        el("div", { class: "form-grid" },
          field("Nama lengkap", name),
          field("Nomor HP / WhatsApp", phone, { hint: "Admin menghubungi kamu lewat nomor ini." }),
          field("Mulai sewa", start),
          field("Catatan", notes, { optional: true, span: true })),
        summary,
        errBox,
        el("p", { class: "sum-note" }, "Harga final dihitung server. Stok baru dikunci setelah admin menyetujui pesanan.")),
      el("div", { class: "modal-foot end" },
        el("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Batal"),
        submit));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearErrs(form);
      errBox.classList.remove("show");

      let ok = true;
      if (name.value.trim().length < 2) { setErr(name, "Nama lengkap wajib diisi (minimal 2 huruf)."); ok = false; }
      if (!/^[0-9+\-\s()]{9,20}$/.test(phone.value.trim()) || phone.value.replace(/\D/g, "").length < 9) { setErr(phone, "Masukkan nomor HP yang valid, contoh 081234567890."); ok = false; }
      if (!start.value) { setErr(start, "Tanggal mulai sewa wajib diisi."); ok = false; }
      else if (start.value < today()) { setErr(start, "Tanggal mulai tidak boleh sebelum hari ini."); ok = false; }
      if (!ok) { form.querySelector(".field.invalid .input").focus(); return; }

      submit.disabled = true;
      submit.textContent = "Mengirim...";
      try {
        const res = await post("/api/orders", {
          name: name.value.trim(),
          phone: phone.value.trim(),
          start_date: start.value,
          days,
          notes: notes.value.trim(),
          items: lines.map((l) => ({ camera_id: l.id, quantity: l.qty }))
        });
        try { localStorage.setItem(LAST_KEY, res.data.code); } catch (err) { /* abaikan */ }
        S.clear();
        showDone(dlg, res.data, phone.value.trim());
      } catch (err) {
        const map = { name, phone, start_date: start };
        let marked = false;
        for (const [k, msg] of Object.entries(err.errors || {})) {
          if (map[k]) { setErr(map[k], msg); marked = true; }
        }
        if (!marked || (err.errors && err.errors.items)) {
          errBox.textContent = err.message;
          errBox.classList.add("show");
        }
        submit.disabled = false;
        submit.textContent = "Kirim pesanan";
      }
    });

    dlg.replaceChildren(form);
    dlg.showModal();
    name.focus();
  }

  function showDone(dlg, order, phone) {
    const code = el("code", {}, order.code);
    dlg.replaceChildren(
      el("div", { class: "modal-head" }, el("span", { class: "chip" }, "Pesanan terkirim"), closeBtn(dlg)),
      el("div", { class: "modal-body" },
        el("div", { class: "done" },
          el("div", { class: "done-ic", html: icon("check") }),
          el("h3", {}, "Pesananmu sudah masuk"),
          el("p", {}, "Admin LENSORA akan mengonfirmasi lewat nomor HP yang kamu isi. Simpan kode ini untuk melacak status pesanan."),
          el("div", { class: "codebox" }, code, el("button", { type: "button", onclick: () => copyText(order.code) }, "Salin kode"))),
        el("div", { class: "sum" },
          ...order.items.map((i) => el("div", { class: "sum-line" }, el("span", {}, i.camera_name + " × " + i.quantity), el("strong", {}, rupiah(i.subtotal)))),
          el("div", { class: "sum-line" }, el("span", {}, "Periode"), el("strong", {}, fmtDay(order.start_date) + " – " + fmtDay(order.end_date))),
          el("div", { class: "sum-total" }, el("span", {}, "Total"), el("strong", {}, rupiah(order.total_amount))))),
      el("div", { class: "modal-foot end" },
        el("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Selesai"),
        el("button", { class: "btn dark", type: "button", onclick: () => { dlg.close(); track({ code: order.code, phone, auto: true }); } }, "Lacak pesanan")));
  }

  // =========================================================
  // 2. LACAK PESANAN
  // =========================================================
  function track(prefill) {
    prefill = prefill || {};
    const dlg = $("#track");
    let saved = "";
    try { saved = localStorage.getItem(LAST_KEY) || ""; } catch (e) { /* abaikan */ }

    const code = el("input", { class: "input", id: "t-code", name: "code", placeholder: "LNS-20261211-A1B2C3", autocomplete: "off", spellcheck: "false", value: prefill.code || saved });
    const phone = el("input", { class: "input", id: "t-phone", name: "phone", placeholder: "081234567890", type: "tel", inputmode: "tel", autocomplete: "tel", value: prefill.phone || "" });
    const errBox = el("div", { class: "form-error", role: "alert" });
    const result = el("div", { class: "track-result", "aria-live": "polite" });
    const submit = el("button", { class: "btn dark", type: "submit" }, "Cek status");

    const form = el("form", { novalidate: true },
      el("div", { class: "modal-head" }, el("h3", { class: "modal-title" }, "Lacak pesanan"), closeBtn(dlg)),
      el("div", { class: "modal-body" },
        el("div", { class: "form-grid" },
          field("Kode pesanan", code),
          field("Nomor HP saat memesan", phone)),
        errBox, result),
      el("div", { class: "modal-foot end" },
        el("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Tutup"),
        submit));

    async function run() {
      clearErrs(form);
      errBox.classList.remove("show");
      result.replaceChildren();

      let ok = true;
      if (!code.value.trim()) { setErr(code, "Masukkan kode pesanan."); ok = false; }
      if (!phone.value.trim()) { setErr(phone, "Masukkan nomor HP yang dipakai saat memesan."); ok = false; }
      if (!ok) return;

      submit.disabled = true;
      submit.textContent = "Memeriksa...";
      try {
        const order = await post("/api/orders/track", { code: code.value.trim(), phone: phone.value.trim() });
        renderStatus(result, order);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.add("show");
      } finally {
        submit.disabled = false;
        submit.textContent = "Cek status";
      }
    }
    form.addEventListener("submit", (e) => { e.preventDefault(); run(); });

    dlg.replaceChildren(form);
    dlg.showModal();
    if (prefill.auto && code.value && phone.value) run();
    else (code.value ? phone : code).focus();
  }

  function renderStatus(box, o) {
    const st = o.status;
    const bad = st === "rejected" || st === "cancelled";
    const s2 = st === "pending" ? "" : bad ? "bad" : "on";
    const flow = el("div", { class: "flow" },
      el("div", { class: "on" }, "Pesanan diterima", el("small", {}, "Menunggu admin")),
      el("div", { class: s2 }, st === "rejected" ? "Ditolak" : st === "cancelled" ? "Dibatalkan" : "Disetujui", el("small", {}, bad ? "Tidak dilanjutkan" : "Stok dikunci")),
      el("div", { class: st === "returned" ? "on" : "" }, "Selesai", el("small", {}, "Kamera kembali")));

    let callout = null;
    if (st === "pending") callout = el("div", { class: "callout" }, el("strong", {}, "Menunggu konfirmasi. "), "Admin akan menghubungi lewat nomor HP yang kamu isi.");
    else if (st === "active") callout = el("div", { class: "callout" }, el("strong", {}, "Pesanan disetujui. "), "Ambil kamera mulai " + fmtDay(o.start_date) + ", dan kembalikan paling lambat " + fmtDay(o.end_date) + ".");
    else if (st === "returned") callout = el("div", { class: "callout" }, el("strong", {}, "Selesai. "), "Kamera sudah dikembalikan. Terima kasih sudah menyewa di LENSORA.");
    else callout = el("div", { class: "callout bad" }, el("strong", {}, STATUS[st] + ". "), o.admin_note ? "Alasan: " + o.admin_note : "Hubungi admin bila kamu butuh penjelasan.");
    if (st === "active" && o.admin_note) callout.append(el("div", { style: "margin-top:6px" }, "Catatan admin: " + o.admin_note));

    box.replaceChildren(
      el("div", { class: "track-head" }, el("code", {}, o.code), el("span", { class: "st " + st }, STATUS[st] || st)),
      flow,
      el("div", { class: "sum" },
        ...o.items.map((i) => el("div", { class: "sum-line" }, el("span", {}, i.camera_name + " × " + i.quantity), el("strong", {}, rupiah(i.subtotal)))),
        el("div", { class: "sum-line" }, el("span", {}, "Periode"), el("strong", {}, fmtDay(o.start_date) + " – " + fmtDay(o.end_date) + " (" + o.days + " hari)")),
        el("div", { class: "sum-total" }, el("span", {}, "Total"), el("strong", {}, rupiah(o.total_amount)))),
      callout);
  }

  // ---------- pasang ----------
  ["#checkout", "#track"].forEach((s) => $(s).addEventListener("click", (e) => { if (e.target === $(s)) $(s).close(); }));
  $("#trackOpen").addEventListener("click", () => track());

  window.LensoraOrder = { checkout, track };
})();
