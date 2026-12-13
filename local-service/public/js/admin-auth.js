/* =========================================================
   LENSORA – Penjaga sesi admin (dipakai semua halaman admin)
   - Sesi habis / belum masuk (API membalas 401) -> ke halaman login.
   - Menambahkan tombol "Keluar" bila kata sandi admin diaktifkan.
   ========================================================= */
(function () {
  "use strict";

  const nativeFetch = window.fetch.bind(window);

  window.fetch = async function (input, init) {
    const res = await nativeFetch(input, init);
    try {
      const url = new URL(typeof input === "string" ? input : input.url, location.href);
      const local = url.origin === location.origin && url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/admin/");
      if (res.status === 401 && local) {
        const page = location.pathname.replace(/^\//, "") || "index.html";
        location.replace("/login.html?next=" + encodeURIComponent(page));
      }
    } catch (e) { /* abaikan */ }
    return res;
  };

  // tombol "Keluar" hanya muncul bila kata sandi admin diaktifkan
  document.addEventListener("DOMContentLoaded", async function () {
    const nav = document.querySelector(".admin-nav");
    if (!nav) return;
    try {
      const me = await (await nativeFetch("/api/admin/me")).json();
      if (!me.locked) return;
    } catch (err) { return; }

    const out = document.createElement("a");
    out.href = "#";
    out.className = "logout";
    out.textContent = "Keluar";
    out.addEventListener("click", async function (e) {
      e.preventDefault();
      try { await nativeFetch("/api/admin/logout", { method: "POST" }); } catch (err) { /* abaikan */ }
      location.href = "/login.html";
    });
    nav.append(out);
  });
})();
