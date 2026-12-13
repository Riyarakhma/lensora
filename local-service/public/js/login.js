/* =========================================================
   LENSORA – Halaman masuk admin
   POST /api/admin/login  ->  cookie sesi (HttpOnly)
   ========================================================= */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const form = $("loginForm");

  // hanya boleh kembali ke halaman admin yang dikenal
  function nextPage() {
    const raw = new URLSearchParams(location.search).get("next") || "";
    return /^(index|cameras|rentals|customers)\.html(\?[A-Za-z0-9=&._-]*)?$/.test(raw) ? raw : "index.html";
  }

  function showError(msg) {
    $("pwField").classList.add("invalid");
    $("pwError").textContent = msg;
  }

  $("password").addEventListener("input", () => $("pwField").classList.remove("invalid"));

  $("togglePw").addEventListener("click", () => {
    const input = $("password");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    $("togglePw").textContent = show ? "Sembunyikan" : "Tampilkan";
    input.focus();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = $("password").value;
    if (!password) return showError("Kata sandi wajib diisi.");

    const btn = $("loginBtn");
    btn.disabled = true;
    btn.textContent = "Memeriksa...";

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal masuk.");
      location.replace(nextPage());
    } catch (err) {
      showError(err.message || "Gagal masuk.");
      btn.disabled = false;
      btn.textContent = "Masuk";
      $("password").select();
    }
  });

  // sudah masuk (atau kata sandi tidak diaktifkan) -> langsung ke tujuan
  fetch("/api/admin/me")
    .then((r) => r.json())
    .then((me) => { if (me.admin) location.replace(nextPage()); })
    .catch(() => {});
})();
