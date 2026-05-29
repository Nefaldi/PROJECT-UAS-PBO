/* ============================================================
   WARUNG PALU — login.js  (versi API)
   ============================================================ */

'use strict';

// Redirect jika sudah login
(async function () {
  const s = await Session.get();
  if (s?.role === 'customer') { window.location.href = 'menu.html'; return; }
  if (s?.role === 'cashier')  { window.location.href = 'dashboard.html'; return; }
})();

async function loginCustomer() {
  const tableInput = document.getElementById('tableNumber');
  const nameInput  = document.getElementById('customerName');
  const table      = parseInt(tableInput.value, 10);

  if (!table || table < 1 || table > 50) {
    showToast('Masukkan nomor meja yang valid (1–50)', 'error');
    tableInput.focus();
    tableInput.style.borderColor = 'var(--clr-primary)';
    setTimeout(() => { tableInput.style.borderColor = ''; }, 1500);
    return;
  }

  try {
    const res = await ApiClient.post('/auth/login-customer', {
      meja: table,
      nama: nameInput.value.trim() || 'Tamu',
    });
    await Session.set(res.session);
    showToast(res.message, 'success');
    setTimeout(() => { window.location.href = 'menu.html'; }, 600);
  } catch (err) {
    showToast(err.message || 'Login gagal', 'error');
  }
}

async function loginCashier() {
  const user     = document.getElementById('cashierUser').value.trim();
  const pass     = document.getElementById('cashierPass').value;
  const passInput = document.getElementById('cashierPass');

  if (!user || !pass) {
    showToast('Username dan password wajib diisi', 'error');
    return;
  }

  try {
    const res = await ApiClient.post('/auth/login-kasir', { username: user, password: pass });
    await Session.set(res.session);
    showToast(res.message, 'success');
    setTimeout(() => { window.location.href = 'dashboard.html'; }, 600);
  } catch (err) {
    showToast(err.message || 'Username atau password salah', 'error');
    passInput.style.borderColor = 'var(--clr-primary)';
    setTimeout(() => { passInput.style.borderColor = ''; }, 1500);
  }
}

// Izinkan Enter key
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter') return;
  const id = document.activeElement?.id;
  if (['tableNumber', 'customerName'].includes(id)) loginCustomer();
  if (['cashierUser', 'cashierPass'].includes(id))  loginCashier();
});
