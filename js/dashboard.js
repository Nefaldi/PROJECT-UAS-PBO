/* ============================================================
   WARUNG PALU — dashboard.js  (versi API)
   Perubahan: semua data diambil dari API (async)
   ============================================================ */

'use strict';

// Auth guard
(async function () {
  if (!(await Session.isCashier())) { window.location.href = 'index.html'; }
})();

// ============================================================
// StatsComponent — mengambil stats dari API
// ============================================================
class StatsComponent extends UIComponent {
  constructor() { super('statsRow'); }

  async render() {
    try {
      const s = await Orders.stats();
      document.getElementById('statWaiting').textContent = s.menunggu;
      document.getElementById('statProcess').textContent = s.diproses;
      document.getElementById('statDone').textContent    = s.selesai;
      document.getElementById('statRevenue').textContent = Formatter.rupiah(s.pendapatan_hari_ini);

      const badge   = document.getElementById('sidebarBadge');
      const pending = s.menunggu + s.diproses;
      badge.textContent   = pending;
      badge.style.display = pending ? 'inline' : 'none';
    } catch (err) {
      console.error('Gagal memuat stats:', err);
    }
  }
}

// ============================================================
// OrdersGridComponent
// ============================================================
class OrdersGridComponent extends UIComponent {
  #currentFilter = 'semua';

  constructor() { super('ordersGrid'); }
  setFilter(filter) { this.#currentFilter = filter; }

  async render() {
    try {
      const params = this.#currentFilter !== 'semua' ? { status: this.#currentFilter } : {};
      const orders = await Orders.getAll(params);

      if (!orders.length) {
        this.setHTML('<div class="empty-state full-width"><p>Tidak ada pesanan</p></div>');
        return;
      }

      this.setHTML(orders.map((o, i) => this.#createCardHTML(o, i)).join(''));
    } catch (err) {
      this.setHTML(`<div class="empty-state"><p>Gagal memuat pesanan: ${err.message}</p></div>`);
    }
  }

  #createCardHTML(order, index) {
    const itemsHtml = order.items.map(i => `<span>${i.nama} ×${i.qty}</span>`).join('');
    const nextBtn   = this.#getNextStatusBtn(order);

    return `
      <div class="order-card" style="animation-delay:${index * 0.05}s">
        <div class="order-card-header">
          <div>
            <div class="meja-label">Meja</div>
            <div class="meja-num">${order.nomor_meja}</div>
          </div>
          ${StatusBadge.render(order.status)}
        </div>
        <div class="order-card-body">
          <div class="order-card-items">${itemsHtml}</div>
          ${order.catatan ? `<div class="order-card-note">${order.catatan}</div>` : ''}
          <div class="order-card-total">${Formatter.rupiah(order.total_harga)}</div>
          <div class="order-card-time">${Formatter.time(order.dibuat_at)}</div>
        </div>
        <div class="order-card-footer">
          <button class="btn-status btn-detail" onclick="dashPage.openOrderModal('${order.id}')">Detail</button>
          <div>${nextBtn}</div>
        </div>
      </div>
    `;
  }

  #getNextStatusBtn(order) {
    const handlers = {
      menunggu: `<button class="btn-status btn-process" onclick="dashPage.updateStatus('${order.id}','diproses')">Proses</button>`,
      diproses: `<button class="btn-status btn-done"    onclick="dashPage.updateStatus('${order.id}','selesai')">Selesai</button>`,
      selesai:  `<span style="font-size:.82rem;color:var(--clr-success);font-weight:700;">Selesai ✓</span>`,
    };
    return handlers[order.status] || '';
  }
}

// ============================================================
// OrderModalComponent
// ============================================================
class OrderModalComponent extends UIComponent {
  #currentOrder = null;

  constructor() { super('orderModal'); }

  async render(orderId) {
    try {
      // Ambil data fresh dari API
      const orders = await Orders.getAll();
      const order  = orders.find(o => o.id === orderId);
      if (!order) return;
      this.#currentOrder = order;

      const content = `
        <div style="margin-bottom:1rem;">
          <p style="font-size:.8rem;color:var(--clr-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.25rem;">ID Pesanan</p>
          <p style="font-weight:700;color:var(--clr-dark);">#${order.id}</p>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem;">
          <div>
            <p style="font-size:.8rem;color:var(--clr-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.25rem;">Meja</p>
            <p style="font-size:1.5rem;font-weight:700;font-family:var(--ff-display);color:var(--clr-dark);">${order.nomor_meja}</p>
          </div>
          <div>
            <p style="font-size:.8rem;color:var(--clr-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.4rem;">Status</p>
            ${StatusBadge.render(order.status)}
          </div>
        </div>
        <div style="margin-bottom:1rem;">
          <p style="font-size:.8rem;color:var(--clr-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.5rem;">Item Pesanan</p>
          <div style="background:var(--clr-bg);border-radius:var(--radius-sm);padding:.75rem;">
            ${order.items.map(i => `
              <div style="display:flex;justify-content:space-between;padding:.35rem 0;border-bottom:1px solid var(--clr-border);">
                <span>${i.nama} ×${i.qty}</span>
                <span style="font-weight:600;">${Formatter.rupiah(i.harga * i.qty)}</span>
              </div>
            `).join('')}
            <div style="display:flex;justify-content:space-between;padding:.5rem 0 0;font-weight:700;color:var(--clr-primary);">
              <span>Total</span>
              <span>${Formatter.rupiah(order.total_harga)}</span>
            </div>
          </div>
        </div>
        ${order.catatan ? `<div style="margin-bottom:1rem;"><p style="font-size:.8rem;color:var(--clr-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.25rem;">Catatan</p><p style="font-style:italic;color:var(--clr-mid);">${order.catatan}</p></div>` : ''}
        <p style="font-size:.75rem;color:var(--clr-muted);">Dipesan: ${Formatter.time(order.dibuat_at)}</p>
      `;

      const actionMap = {
        menunggu: `<button class="btn-status btn-process" onclick="dashPage.updateStatusAndClose('${orderId}','diproses')">Proses Sekarang</button>`,
        diproses: `<button class="btn-status btn-done"    onclick="dashPage.updateStatusAndClose('${orderId}','selesai')">Tandai Selesai</button>`,
      };

      document.getElementById('orderModalContent').innerHTML = content;
      document.getElementById('orderModalActions').innerHTML = actionMap[order.status] || '';

      this.el.classList.add('open');
      document.getElementById('modalOverlay').classList.add('active');
    } catch (err) {
      toast.error('Gagal memuat detail pesanan: ' + err.message);
    }
  }

  close() {
    this.el?.classList.remove('open');
    document.getElementById('modalOverlay')?.classList.remove('active');
    this.#currentOrder = null;
  }
}

// ============================================================
// MenuManagerComponent
// ============================================================
class MenuManagerComponent extends UIComponent {
  #currentFilter = 'semua';
  #editingId     = null;

  constructor() { super('menuManagerBody'); }
  setFilter(filter) { this.#currentFilter = filter; }

  async render() {
    try {
      const items = await MenuStore.byCategory(this.#currentFilter);

      if (!items.length) {
        this.setHTML('<tr><td colspan="6" style="text-align:center;color:var(--clr-muted);padding:2rem;">Tidak ada item</td></tr>');
        return;
      }

      this.setHTML(items.map(item => `
        <tr>
          <td>
            <div class="table-img">
              <img src="${item.gambar_path || ''}" alt="${item.nama}"
                   onload="this.nextElementSibling.style.display='none'"
                   onerror="this.style.display='none'">
              <div class="table-img-placeholder"></div>
            </div>
          </td>
          <td style="font-weight:600;">${item.nama}</td>
          <td><span class="cat-pill ${item.kategori}">${item.kategori}</span></td>
          <td style="font-weight:600;color:var(--clr-primary);">${Formatter.rupiah(item.harga)}</td>
          <td>
            <span class="availability-dot ${item.tersedia ? 'dot-yes' : 'dot-no'}"></span>
            ${item.tersedia ? 'Tersedia' : 'Habis'}
          </td>
          <td>
            <button class="btn-edit"   onclick="dashPage.openEditMenuModal('${item.id}')">Edit</button>
            <button class="btn-delete" onclick="dashPage.deleteMenuItem('${item.id}','${item.nama}')">Hapus</button>
          </td>
        </tr>
      `).join(''));
    } catch (err) {
      this.setHTML(`<tr><td colspan="6" style="text-align:center;color:var(--clr-primary);">Gagal memuat menu: ${err.message}</td></tr>`);
    }
  }

  openAddModal() {
    this.#editingId = null;
    document.getElementById('menuModalTitle').textContent = 'Tambah Item Menu';
    ['editMenuId','menuName','menuPrice','menuDesc','menuImage'].forEach(id => {
      document.getElementById(id).value = '';
    });
    document.getElementById('menuCategory').value = 'makanan';
    document.getElementById('menuAvailable').checked = true;
    this.#showModal();
  }

  async openEditModal(id) {
    try {
      const items = await MenuStore.getAll();
      const item  = items.find(i => i.id === id);
      if (!item) return;
      this.#editingId = id;

      document.getElementById('menuModalTitle').textContent = 'Edit Item Menu';
      document.getElementById('editMenuId').value    = id;
      document.getElementById('menuName').value      = item.nama;
      document.getElementById('menuCategory').value  = item.kategori;
      document.getElementById('menuPrice').value     = item.harga;
      document.getElementById('menuDesc').value      = item.deskripsi || '';
      document.getElementById('menuImage').value     = item.gambar_path || '';
      document.getElementById('menuAvailable').checked = item.tersedia;
      this.#showModal();
    } catch (err) {
      toast.error('Gagal memuat data menu: ' + err.message);
    }
  }

  async save() {
    const nama      = document.getElementById('menuName').value.trim();
    const kategori  = document.getElementById('menuCategory').value;
    const harga     = parseInt(document.getElementById('menuPrice').value, 10);
    const deskripsi = document.getElementById('menuDesc').value.trim();
    const gambar_path = document.getElementById('menuImage').value.trim();
    const tersedia  = document.getElementById('menuAvailable').checked;

    if (!nama || !harga) { toast.error('Nama dan harga wajib diisi'); return; }

    const data = { nama, kategori, harga, deskripsi, gambar_path, tersedia };

    try {
      if (this.#editingId) {
        await MenuStore.update(this.#editingId, data);
        toast.success('Menu berhasil diperbarui');
      } else {
        await MenuStore.add(data);
        toast.success('Menu baru berhasil ditambahkan');
      }
      this.closeModal();
      await this.render();
    } catch (err) {
      toast.error('Gagal menyimpan menu: ' + err.message);
    }
  }

  async delete(id, nama) {
    if (!confirm(`Hapus "${nama}" dari menu?`)) return;
    try {
      const res = await MenuStore.delete(id);
      await this.render();
      toast.show(res.message || `"${nama}" dihapus`);
    } catch (err) {
      toast.error('Gagal menghapus: ' + err.message);
    }
  }

  closeModal() {
    document.getElementById('menuModal').classList.remove('open');
    document.getElementById('menuModalOverlay').classList.remove('active');
    this.#editingId = null;
  }

  #showModal() {
    document.getElementById('menuModal').classList.add('open');
    document.getElementById('menuModalOverlay').classList.add('active');
  }
}

// ============================================================
// HistoryComponent
// ============================================================
class HistoryComponent extends UIComponent {
  constructor() { super('historyList'); }

  async render() {
    try {
      const done = await Orders.getAll({ status: 'selesai' });

      if (!done.length) {
        this.setHTML('<div class="empty-state"><p>Belum ada riwayat pesanan selesai</p></div>');
        return;
      }

      this.setHTML(done.map(o => `
        <div class="history-card">
          <div class="history-meja">M${o.nomor_meja}</div>
          <div class="history-info">
            <div class="history-items">${o.items.map(i => `${i.nama} ×${i.qty}`).join(', ')}</div>
            <div class="history-time">${Formatter.time(o.dibuat_at)}</div>
          </div>
          <div class="history-total">${Formatter.rupiah(o.total_harga)}</div>
        </div>
      `).join(''));
    } catch (err) {
      this.setHTML(`<div class="empty-state"><p>Gagal memuat riwayat: ${err.message}</p></div>`);
    }
  }
}

// ============================================================
// DashboardPage
// ============================================================
class DashboardPage {
  #stats; #ordersGrid; #orderModal; #menuManager; #history;

  constructor() {
    this.#stats       = new StatsComponent();
    this.#ordersGrid  = new OrdersGridComponent();
    this.#orderModal  = new OrderModalComponent();
    this.#menuManager = new MenuManagerComponent();
    this.#history     = new HistoryComponent();
  }

  async init() {
    this.#updateClock();
    setInterval(() => this.#updateClock(), 1000);
    setInterval(() => this.#autoRefresh(), 20000);

    await this.#stats.render();
    await this.#ordersGrid.render();
    await this.#menuManager.render();

    document.addEventListener('click', e => {
      const sidebar = document.getElementById('sidebar');
      if (window.innerWidth <= 900 &&
          sidebar.classList.contains('open') &&
          !sidebar.contains(e.target) &&
          !e.target.closest('.btn-sidebar-toggle')) {
        sidebar.classList.remove('open');
      }
    });
  }

  #updateClock() {
    const el = document.getElementById('topbarTime');
    if (el) el.textContent = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  }

  async #autoRefresh() {
    await this.#stats.render();
    await this.#ordersGrid.render();
  }

  toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); }

  async showSection(name) {
    event.preventDefault();
    const titles    = { orders: 'Order Masuk', 'menu-manager': 'Kelola Menu', history: 'Riwayat' };
    const sectionMap = { orders: 'sectionOrders', 'menu-manager': 'sectionMenuManager', history: 'sectionHistory' };
    const navMap     = { orders: 'navOrders', 'menu-manager': 'navMenu', history: 'navHistory' };

    document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));
    document.getElementById(navMap[name])?.classList.add('active');
    document.getElementById('topbarTitle').textContent = titles[name] || '';

    document.querySelectorAll('.dash-section').forEach(s => s.classList.remove('active'));
    document.getElementById(sectionMap[name])?.classList.add('active');

    if (name === 'orders')        { await this.#stats.render(); await this.#ordersGrid.render(); }
    if (name === 'menu-manager')  { await this.#menuManager.render(); }
    if (name === 'history')       { await this.#history.render(); }

    if (window.innerWidth <= 900) document.getElementById('sidebar').classList.remove('open');
  }

  async filterOrders(filter) {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    this.#ordersGrid.setFilter(filter);
    await this.#ordersGrid.render();
  }

  async updateStatus(id, status) {
    try {
      await Orders.updateStatus(id, status);
      await this.#stats.render();
      await this.#ordersGrid.render();
      const labels = { diproses: 'Pesanan diproses', selesai: 'Pesanan selesai' };
      toast.success(labels[status] || 'Status diperbarui');
    } catch (err) {
      toast.error('Gagal update status: ' + err.message);
    }
  }

  async updateStatusAndClose(id, status) {
    await this.updateStatus(id, status);
    this.closeModal();
  }

  async openOrderModal(id)  { await this.#orderModal.render(id); }
  closeModal()              { this.#orderModal.close(); }

  async filterManagerCat(cat) {
    document.querySelectorAll('.mtab').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    this.#menuManager.setFilter(cat);
    await this.#menuManager.render();
  }

  openAddMenuModal()         { this.#menuManager.openAddModal(); }
  async openEditMenuModal(id){ await this.#menuManager.openEditModal(id); }
  async saveMenuItem()       { await this.#menuManager.save(); }
  async deleteMenuItem(id, nama) { await this.#menuManager.delete(id, nama); }
  closeMenuModal()           { this.#menuManager.closeModal(); }
}

// Bootstrap
const dashPage = new DashboardPage();
document.addEventListener('DOMContentLoaded', () => dashPage.init());

// Expose ke HTML onclick
function toggleSidebar()         { dashPage.toggleSidebar(); }
function showDashSection(name)   { dashPage.showSection(name); }
function filterOrders(f)         { dashPage.filterOrders(f); }
function openOrderModal(id)      { dashPage.openOrderModal(id); }
function closeModal()            { dashPage.closeModal(); }
function filterManagerCat(cat)  { dashPage.filterManagerCat(cat); }
function openAddMenuModal()      { dashPage.openAddMenuModal(); }
function saveMenuItem()          { dashPage.saveMenuItem(); }
function closeMenuModal()        { dashPage.closeMenuModal(); }
