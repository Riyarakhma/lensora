/* DASHBOARD — semua angka berasal dari API (tidak ada data fiktif) */
(function () {
  const { el, icon, rupiah, imageURL, stateBox, CONFIG } = window.LENSORA;

  const CAMERA_API = CONFIG.CLOUD_URL + "/api/cameras";
  const CUSTOMER_API = CONFIG.LOCAL_URL + "/api/customers";

  const $ = (id) => document.getElementById(id);

  function setGreeting() {
    const h = new Date().getHours();
    const word = h < 11 ? "pagi" : h < 15 ? "siang" : h < 18 ? "sore" : "malam";
    $("greeting").textContent = "Selamat " + word + ", Admin";
  }

  function renderRecent(cameras) {
    const box = $("recentCameras");
    box.replaceChildren();

    if (!cameras.length) {
      box.append(stateBox({
        icon: "camera", compact: true,
        title: "Belum ada kamera",
        text: "Tambahkan kamera pertama untuk mulai membangun inventaris.",
        action: { label: "Tambah kamera", onClick: () => (location.href = "cameras.html?new=1") }
      }));
      return;
    }

    const list = el("div", { class: "row-list" });
    cameras.slice(0, 5).forEach((c) => {
      const thumb = el("div", { class: "thumb", html: icon("camera") });
      const src = imageURL(c.image_url);
      if (src) {
        const img = el("img", { src, alt: c.name, loading: "lazy" });
        img.addEventListener("error", () => img.remove());
        img.addEventListener("load", () => thumb.querySelector("svg")?.remove());
        thumb.append(img);
      }
      list.append(el("a", { class: "row-item", href: "cameras.html?id=" + c.id },
        thumb,
        el("div", { class: "row-main" },
          el("div", { class: "row-title" }, c.name),
          el("div", { class: "row-sub" }, [c.brand, c.category].filter(Boolean).join(" · "))),
        el("div", { class: "row-end" },
          el("strong", { class: "num" }, rupiah(c.daily_rate)),
          `${c.stock} unit`)));
    });
    box.append(list);
  }

  function renderCategories(cameras) {
    const box = $("categoryBars");
    box.replaceChildren();

    if (!cameras.length) {
      box.append(stateBox({ icon: "box", compact: true, title: "Belum ada data", text: "Komposisi muncul setelah ada kamera." }));
      return;
    }

    const totals = {};
    cameras.forEach((c) => {
      const k = c.category || "Lainnya";
      totals[k] = (totals[k] || 0) + Number(c.stock || 0);
    });
    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const max = Math.max(...entries.map((e) => e[1]), 1);

    const bars = el("div", { class: "bars" });
    entries.forEach(([name, units]) => {
      const fill = el("div", { class: "bar-fill gold", style: "width:0%" });
      bars.append(el("div", {},
        el("div", { class: "bar-top" }, el("span", {}, name), el("span", {}, units + " unit")),
        el("div", { class: "bar-track" }, fill)));
      requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = (units / max) * 100 + "%")));
    });
    box.append(bars);
  }

  async function loadCameras() {
    $("recentCameras").replaceChildren(...[1, 2, 3].map(() => el("div", { class: "skeleton sk-row" })));
    try {
      const res = await fetch(CAMERA_API);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const cameras = await res.json();

      $("statTypes").textContent = cameras.length;
      $("statUnits").textContent = cameras.reduce((s, c) => s + Number(c.stock || 0), 0);
      ["statTypes", "statUnits"].forEach((id) => $(id).classList.remove("is-empty"));
      renderRecent(cameras);
      renderCategories(cameras);
    } catch (err) {
      console.error("Gagal memuat kamera:", err);
      ["statTypes", "statUnits"].forEach((id) => { $(id).textContent = "—"; $(id).classList.add("is-empty"); });
      const retry = { label: "Coba lagi", onClick: loadAll };
      $("recentCameras").replaceChildren(stateBox({
        icon: "alert", type: "error", compact: true,
        title: "Katalog tidak dapat dimuat",
        text: "Pastikan cloud-service berjalan di port 4000.", action: retry
      }));
      $("categoryBars").replaceChildren(stateBox({ icon: "alert", type: "error", compact: true, title: "Data tidak tersedia" }));
    }
  }

  async function loadCustomers() {
    try {
      const res = await fetch(CUSTOMER_API);
      if (!res.ok) throw new Error("HTTP " + res.status);
      $("statCustomers").textContent = (await res.json()).length;
      $("statCustomers").classList.remove("is-empty");
    } catch (err) {
      console.error("Gagal memuat pelanggan:", err);
      $("statCustomers").textContent = "—";
      $("statCustomers").classList.add("is-empty");
    }
  }

  async function loadAll() {
    const btn = $("refreshBtn");
    btn.disabled = true;
    await Promise.all([loadCameras(), loadCustomers()]);
    btn.disabled = false;
  }

  $("refreshBtn").addEventListener("click", async () => {
    await loadAll();
    window.LENSORA.toast("Data diperbarui");
  });

  setGreeting();
  loadAll();
})();