/* ============================================================
   WARUNG PALU — app.js  (versi backend / API)
   Menggantikan localStorage dengan REST API calls.
   Arsitektur OOP tetap dipertahankan.
   ============================================================ */

'use strict';

// ============================================================
// KONFIGURASI
// Sesuaikan BASE_URL dengan lokasi folder api/ di server Anda
// ============================================================
const API_BASE = 'http://localhost/warung-palu/api'; // contoh XAMPP

// ============================================================
// ABSTRACTION — ApiClient
// Semua komunikasi HTTP terpusat di satu kelas
// ============================================================
class ApiClient {
  static async request(method, path, body = null) {
    const opts = {
      method,
      credentials: 'include', // kirim cookie sesi
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    };
    if (body) opts.body = JSON.stringify(body);

    const res = await fetch(API_BASE + path, opts);
    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  static get(path, params = {})      {
    const qs = new URLSearchParams(params).toString();
    return this.request('GET', path + (qs ? '?' + qs : ''));
  }
  static post(path, body)            { return this.request('POST',   path, body); }
  static put(path, body)             { return this.request('PUT',    path, body); }
  static patch(path, body)           { return this.request('PATCH',  path, body); }
  static delete(path)                { return this.request('DELETE', path); }
}

// ============================================================
// ENCAPSULATION — SessionManager (berbasis cookie/server)
// ============================================================
class SessionManager {
  #cache = null;

  async get() {
    if (this.#cache) return this.#cache;
    try {
      this.#cache = await ApiClient.get('/auth/me');
    } catch {
      this.#cache = null;
    }
    return this.#cache;
  }

  async set(data) {
    // set dipanggil setelah login berhasil — cache langsung dari response
    this.#cache = data;
  }

  clear() { this.#cache = null; }

  async isCustomer() { const s = await this.get(); return s?.role === 'customer'; }
  async isCashier()  { const s = await this.get(); return s?.role === 'cashier';  }
}

// ============================================================
// ENCAPSULATION — MenuRepository (via API)
// ============================================================
class MenuRepository {
  async getAll(params = {}) {
    return ApiClient.get('/menu', params);
  }

  async byCategory(cat) {
    return cat === 'semua'
      ? this.getAll()
      : this.getAll({ kategori: cat });
  }

  async add(item) {
    return ApiClient.post('/menu', item);
  }

  async update(id, data) {
    return ApiClient.put('/menu/' + id, data);
  }

  async delete(id) {
    return ApiClient.delete('/menu/' + id);
  }
}

// ============================================================
// ENCAPSULATION — OrderRepository (via API)
// ============================================================
class OrderRepository {
  async getAll(params = {}) {
    return ApiClient.get('/pesanan', params);
  }

  async add(order) {
    return ApiClient.post('/pesanan', order);
  }

  async updateStatus(id, status) {
    return ApiClient.patch('/pesanan/' + id + '/status', { status });
  }

  async getByMeja(meja) {
    return this.getAll({ meja });
  }

  async stats() {
    return ApiClient.get('/pesanan/stats');
  }
}

// ============================================================
// ENCAPSULATION — CartManager (tetap localStorage, lokal saja)
// ============================================================
class CartManager {
  #items = [];

  constructor() {
    try {
      const saved = localStorage.getItem('wp_cart');
      this.#items = saved ? JSON.parse(saved) : [];
    } catch { this.#items = []; }
  }

  getItems()      { return [...this.#items]; }
  getTotalQty()   { return this.#items.reduce((s, c) => s + c.qty, 0); }
  getTotalPrice() { return this.#items.reduce((s, c) => s + c.harga * c.qty, 0); }

  add(item, qty = 1) {
    const existing = this.#items.find(c => c.id === item.id);
    if (existing) existing.qty += qty;
    else this.#items.push({ ...item, qty });
    this._persist();
  }

  remove(id) {
    this.#items = this.#items.filter(c => c.id !== id);
    this._persist();
  }

  changeQty(id, delta) {
    const item = this.#items.find(c => c.id === id);
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) this.remove(id);
    else this._persist();
  }

  clear() { this.#items = []; localStorage.removeItem('wp_cart'); }
  isEmpty() { return this.#items.length === 0; }

  _persist() { localStorage.setItem('wp_cart', JSON.stringify(this.#items)); }
}

// ============================================================
// UI Helpers (tidak berubah dari versi localStorage)
// ============================================================
class UIComponent {
  constructor(elementId) { this.el = document.getElementById(elementId); }
  render() { throw new Error(`render() harus diimplementasi`); }
  show() { if (this.el) this.el.style.display = ''; }
  hide() { if (this.el) this.el.style.display = 'none'; }
  setHTML(html) { if (this.el) this.el.innerHTML = html; }
  setText(text) { if (this.el) this.el.textContent = text; }
}

class StatusBadge {
  static LABELS = { menunggu: 'Menunggu', diproses: 'Diproses', selesai: 'Selesai' };
  static render(status) {
    const label = this.LABELS[status] || status;
    return `<span class="status-badge ${status}">${label}</span>`;
  }
}

class CartBadgeComponent extends UIComponent {
  constructor() { super('cartBadge'); }
  render(qty) { this.setText(qty); }
}

class MenuCardRenderer {
  static create(item, index, onAdd) {
    const card = document.createElement('div');
    card.className = 'menu-card' + (item.tersedia ? '' : ' unavailable');
    card.style.animationDelay = `${index * 0.05}s`;

    card.innerHTML = `
      <div class="card-img-wrap">
        <img src="${item.gambar_path || ''}" alt="${item.nama}"
             onload="this.nextElementSibling.style.display='none'"
             onerror="this.style.display='none'">
        <div class="card-img-placeholder"></div>
        ${!item.tersedia ? '<div class="card-unavailable-badge">Habis</div>' : ''}
      </div>
      <div class="card-body">
        <div class="card-name">${item.nama}</div>
        <div class="card-desc">${item.deskripsi || ''}</div>
        <div class="card-footer">
          <span class="card-price">${Formatter.rupiah(item.harga)}</span>
          ${item.tersedia
            ? `<button class="btn-add-card" data-id="${item.id}">+</button>`
            : ''}
        </div>
      </div>
    `;

    const btnAdd = card.querySelector('.btn-add-card');
    if (btnAdd) {
      btnAdd.addEventListener('click', e => { e.stopPropagation(); onAdd(item); });
    }
    return card;
  }
}

class Formatter {
  static rupiah(num) {
    return 'Rp ' + Number(num).toLocaleString('id-ID');
  }

  static time(ts) {
    if (!ts) return '-';
    // ts bisa berupa ISO string (dari MySQL) atau timestamp ms
    const d = isNaN(ts) ? new Date(ts) : new Date(Number(ts));
    return d.toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
  }

  static generateId() {
    return 'ORD-' + Date.now().toString(36).toUpperCase()
         + Math.random().toString(36).slice(2, 5).toUpperCase();
  }
}

class Toast {
  #el; #timer = null;
  constructor() { this.#el = document.getElementById('toast'); }

  show(msg, type = '', duration = 2800) {
    if (!this.#el) return;
    if (this.#timer) clearTimeout(this.#timer);
    this.#el.textContent = msg;
    this.#el.className   = 'toast' + (type ? ' ' + type : '');
    requestAnimationFrame(() => this.#el.classList.add('show'));
    this.#timer = setTimeout(() => this.#el.classList.remove('show'), duration);
  }

  success(msg) { this.show(msg, 'success'); }
  error(msg)   { this.show(msg, 'error');   }
}

// ============================================================
// GLOBAL INSTANCES
// ============================================================
const Session   = new SessionManager();
const Orders    = new OrderRepository();
const MenuStore = new MenuRepository();
const toast     = new Toast();

// Legacy wrappers (agar login.js, menu.js, dashboard.js tidak perlu banyak diubah)
function formatRupiah(num)     { return Formatter.rupiah(num); }
function formatTime(ts)        { return Formatter.time(ts); }
function generateId()          { return Formatter.generateId(); }
function showToast(msg, type)  { toast.show(msg, type); }
function statusBadge(status)   { return StatusBadge.render(status); }

async function logout() {
  if (!confirm('Yakin ingin keluar?')) return;
  try { await ApiClient.post('/auth/logout'); } catch {}
  Session.clear();
  window.location.href = 'index.html';
}
