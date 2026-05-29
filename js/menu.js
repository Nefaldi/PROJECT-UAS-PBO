/* ============================================================
   WARUNG PALU — menu.js  (versi API)
   Perubahan dari versi localStorage:
   - Semua data menu & order diambil dari API (async)
   - checkout() mengirim pesanan ke server
   ============================================================ */

'use strict';

// Auth guard (async)
(async function () {
  if (!(await Session.isCustomer())) { window.location.href = 'index.html'; }
})();

// ============================================================
// CartSidebar — tidak berubah secara signifikan
// ============================================================
class CartSidebar extends UIComponent {
  #cart; #badgeComponent;

  constructor(cart) {
    super('cartSidebar');
    this.#cart = cart;
    this.#badgeComponent = new CartBadgeComponent();
  }

  render() {
    const items     = this.#cart.getItems();
    const container = document.getElementById('cartItems');
    const footer    = document.getElementById('cartFooter');

    this.#badgeComponent.render(this.#cart.getTotalQty());
    document.getElementById('cartTotal').textContent = Formatter.rupiah(this.#cart.getTotalPrice());

    if (items.length === 0) {
      container.innerHTML = '<div class="empty-state"><p>Keranjang masih kosong</p></div>';
      footer.style.display = 'none';
      return;
    }

    footer.style.display = 'block';
    container.innerHTML = items.map(item => `
      <div class="cart-item">
        <div class="cart-item-info">
          <div class="cart-item-name">${item.nama}</div>
          <div class="cart-item-price">${Formatter.rupiah(item.harga * item.qty)}</div>
        </div>
        <div class="cart-item-qty">
          <button data-id="${item.id}" data-action="minus">−</button>
          <span>${item.qty}</span>
          <button data-id="${item.id}" data-action="plus">+</button>
        </div>
      </div>
    `).join('');

    container.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const delta = btn.dataset.action === 'plus' ? 1 : -1;
        this.#cart.changeQty(btn.dataset.id, delta);
        this.render();
      });
    });
  }

  toggle() {
    const overlay = document.getElementById('cartOverlay');
    const isOpen  = this.el.classList.contains('open');
    this.el.classList.toggle('open', !isOpen);
    overlay.classList.toggle('active', !isOpen);
    document.body.style.overflow = isOpen ? '' : 'hidden';
  }

  close() {
    this.el.classList.remove('open');
    document.getElementById('cartOverlay').classList.remove('active');
    document.body.style.overflow = '';
  }
}

// ============================================================
// ItemModal
// ============================================================
class ItemModal extends UIComponent {
  #qty = 1; #currentItem = null; #onAdd;

  constructor(onAdd) { super('itemModal'); this.#onAdd = onAdd; }

  render(item) {
    this.#currentItem = item;
    this.#qty = 1;

    const img = document.getElementById('modalImg');
    img.src = item.gambar_path || '';
    const placeholder = document.getElementById('modalImgPlaceholder');
    img.onload  = () => { if (placeholder) placeholder.style.display = 'none'; };
    img.onerror = () => { img.style.display = 'none'; };

    document.getElementById('modalName').textContent  = item.nama;
    document.getElementById('modalDesc').textContent  = item.deskripsi || '';
    document.getElementById('modalPrice').textContent = Formatter.rupiah(item.harga);
    document.getElementById('modalQty').textContent   = this.#qty;

    this.el.classList.add('open');
    document.getElementById('modalOverlay').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  close() {
    this.el.classList.remove('open');
    document.getElementById('modalOverlay').classList.remove('active');
    document.body.style.overflow = '';
    this.#currentItem = null;
  }

  changeQty(delta) {
    this.#qty = Math.max(1, this.#qty + delta);
    document.getElementById('modalQty').textContent = this.#qty;
  }

  confirmAdd() {
    if (!this.#currentItem) return;
    this.#onAdd(this.#currentItem, this.#qty);
    this.close();
  }
}

// ============================================================
// MenuGridComponent
// ============================================================
class MenuGridComponent extends UIComponent {
  #onCardClick;

  constructor(elementId, onCardClick) {
    super(elementId);
    this.#onCardClick = onCardClick;
  }

  render(items) {
    if (!this.el) return;
    this.el.innerHTML = '';
    if (!items.length) {
      this.setHTML('<div class="empty-state"><p>Tidak ada item</p></div>');
      return;
    }
    items.forEach((item, i) => {
      const card = MenuCardRenderer.create(item, i, this.#onCardClick);
      this.el.appendChild(card);
    });
  }
}

// ============================================================
// OrderStatusComponent
// ============================================================
class OrderStatusComponent extends UIComponent {
  constructor() { super('orderStatusList'); }

  render(orders) {
    if (!orders.length) {
      this.setHTML('<div class="empty-state"><p>Belum ada pesanan</p></div>');
      return;
    }

    this.setHTML(orders.map(order => `
      <div class="order-status-card">
        <div class="order-head">
          <span class="order-id">#${order.id}</span>
          ${StatusBadge.render(order.status)}
        </div>
        <div class="order-items">
          ${order.items.map(i => `${i.nama} ×${i.qty}`).join('<br>')}
        </div>
        ${order.catatan ? `<div style="font-size:.82rem;color:var(--clr-muted);font-style:italic;margin-bottom:.5rem;">${order.catatan}</div>` : ''}
        <div class="order-total">${Formatter.rupiah(order.total_harga)}</div>
        <div style="font-size:.75rem;color:var(--clr-muted);margin-top:.3rem;">
          Dipesan: ${Formatter.time(order.dibuat_at)}
        </div>
      </div>
    `).join(''));
  }
}

// ============================================================
// MenuPage
// ============================================================
class MenuPage {
  #cart; #cartSidebar; #itemModal; #grids = {}; #orderStatus; #session;

  constructor() {
    this.#cart        = new CartManager();
    this.#cartSidebar = new CartSidebar(this.#cart);
    this.#itemModal   = new ItemModal(this.#handleAddToCart.bind(this));
    this.#orderStatus = new OrderStatusComponent();
    this.#grids = {
      makanan:      new MenuGridComponent('gridMakanan',      this.#handleCardClick.bind(this)),
      minuman:      new MenuGridComponent('gridMinuman',      this.#handleCardClick.bind(this)),
      pencuciMulut: new MenuGridComponent('gridPencuciMulut', this.#handleCardClick.bind(this)),
    };
  }

  async init() {
    this.#session = await Session.get();
    const mejaNum = this.#session?.meja;

    document.getElementById('navMeja').textContent       = `Meja #${mejaNum}`;
    document.getElementById('cartMejaNum').textContent   = mejaNum;
    document.getElementById('statusMejaNum').textContent = mejaNum;

    await this.#renderMenus();
    this.#cartSidebar.render();

    setInterval(async () => {
      const statusSection = document.getElementById('sectionStatus');
      if (statusSection?.classList.contains('active')) await this.#refreshOrderStatus();
    }, 15000);
  }

  async #renderMenus() {
    try {
      const items = await MenuStore.getAll();
      this.#grids.makanan.render(items.filter(i => i.kategori === 'makanan'));
      this.#grids.minuman.render(items.filter(i => i.kategori === 'minuman'));
      this.#grids.pencuciMulut.render(items.filter(i => i.kategori === 'pencuci-mulut'));
    } catch (err) {
      toast.error('Gagal memuat menu: ' + err.message);
    }
  }

  #handleCardClick(item)       { this.#itemModal.render(item); }
  #handleAddToCart(item, qty)  {
    this.#cart.add(item, qty);
    this.#cartSidebar.render();
    toast.success(`${item.nama} ditambahkan ke keranjang`);
  }

  async #refreshOrderStatus() {
    try {
      const orders = await Orders.getByMeja(this.#session.meja);
      this.#orderStatus.render(orders);
    } catch {}
  }

  filterCategory(cat) {
    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    document.querySelectorAll('.menu-section').forEach(sec => {
      if (cat === 'semua') sec.classList.remove('hidden');
      else sec.classList.toggle('hidden', sec.dataset.category !== cat);
    });
  }

  showSection(name) {
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    if (event?.target?.classList.contains('nav-link')) event.target.classList.add('active');

    const menuSec   = document.getElementById('sectionMenu');
    const statusSec = document.getElementById('sectionStatus');

    if (name === 'menu') {
      menuSec.classList.add('active');
      statusSec.classList.remove('active');
    } else {
      menuSec.classList.remove('active');
      statusSec.classList.add('active');
      this.#refreshOrderStatus();
    }
  }

  async checkout() {
    if (this.#cart.isEmpty()) { toast.error('Keranjang masih kosong'); return; }

    const catatan = document.getElementById('orderNote').value.trim();

    // Format items sesuai yang diharapkan API
    const items = this.#cart.getItems().map(c => ({ id: c.id, qty: c.qty }));

    try {
      await Orders.add({
        meja: this.#session?.meja,
        nama_pelanggan: this.#session?.nama || 'Tamu',
        catatan,
        items,
      });

      this.#cart.clear();
      document.getElementById('orderNote').value = '';
      this.#cartSidebar.render();
      this.#cartSidebar.close();

      // Pindah ke tab status
      document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
      document.querySelectorAll('.nav-link')[1]?.classList.add('active');
      document.getElementById('sectionMenu').classList.remove('active');
      document.getElementById('sectionStatus').classList.add('active');
      await this.#refreshOrderStatus();

      toast.success('Pesanan berhasil dikirim!');
    } catch (err) {
      toast.error('Gagal mengirim pesanan: ' + err.message);
    }
  }

  toggleCart()       { this.#cartSidebar.toggle(); }
  closeModal()       { this.#itemModal.close(); }
  changeModalQty(d)  { this.#itemModal.changeQty(d); }
  addFromModal()     { this.#itemModal.confirmAdd(); }
}

// Bootstrap
const menuPage = new MenuPage();
document.addEventListener('DOMContentLoaded', () => menuPage.init());

// Expose ke HTML onclick
function filterCategory(cat) { menuPage.filterCategory(cat); }
function showSection(name)   { menuPage.showSection(name); }
function toggleCart()        { menuPage.toggleCart(); }
function closeModal()        { menuPage.closeModal(); }
function changeModalQty(d)   { menuPage.changeModalQty(d); }
function addFromModal()      { menuPage.addFromModal(); }
function checkout()          { menuPage.checkout(); }
