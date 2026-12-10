/* Menu filter tunggal di halaman Data Kamera (kategori + merek + urutan) */
(function () {
  const $ = (id) => document.getElementById(id);
  const btn = $("filterToggle"), panel = $("filterPanel"), count = $("filterCount");
  const cat = $("filterCategory"), brand = $("filterBrand"), sort = $("sortBy");
  if (!btn || !panel) return;

  function setOpen(open) {
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  }

  function refreshCount() {
    const n = (cat.value ? 1 : 0) + (brand.value ? 1 : 0) + (sort.value !== "newest" ? 1 : 0);
    count.textContent = n;
    count.hidden = n === 0;
  }

  btn.addEventListener("click", () => setOpen(panel.hidden));
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !e.target.closest(".filter-wrap")) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) { setOpen(false); btn.focus(); }
  });

  [cat, brand, sort].forEach((s) => s.addEventListener("input", refreshCount));

  $("filterReset").addEventListener("click", () => {
    cat.value = "";
    brand.value = "";
    sort.value = "newest";
    [cat, brand, sort].forEach((s) => s.dispatchEvent(new Event("input", { bubbles: true })));
  });

  refreshCount();
})();