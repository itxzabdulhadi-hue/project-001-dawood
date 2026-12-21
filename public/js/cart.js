// 3MEEM cart drawer + badge (persistent, API-backed)
window.Cart = (function () {
  let data = { items: [], subtotal: 0, count: 0 };
  let open = false;

  function badge() { const b = document.getElementById('badge'); if (b) b.textContent = data.count || 0; }
  async function sync() {
    try { data = await api.get('/api/cart'); }
    catch (e) { data = { items: [], subtotal: 0, count: 0 }; }
    badge();
    if (open) render();
    return data;
  }
  function render() {
    const box = document.getElementById('cartItems'); if (!box) return;
    if (!data.items.length) { box.innerHTML = '<div class="ec-empty">Your cart is empty.</div>'; }
    else {
      box.innerHTML = data.items.map(it => `
        <div class="ec-cart-item">
          <img src="${it.image || ''}" alt="">
          <div class="ec-ci-body">
            <div class="ec-ci-name">${it.name} · ${it.sizeMl}ml</div>
            <div class="ec-ci-price">${window.money(it.salePrice || it.price)} × ${it.qty}</div>
            <div class="ec-qty"><button data-dec="${it.sizeId}">−</button><span>${it.qty}</span><button data-inc="${it.sizeId}">+</button></div>
          </div>
          <button class="ec-ci-rm" data-rm="${it.sizeId}">Remove</button>
        </div>`).join('');
    }
    const st = document.getElementById('cartSubtotal');
    if (st) st.textContent = window.money(data.subtotal);
  }
  function openDrawer() { open = true; document.getElementById('cartDrawer').classList.add('open'); document.getElementById('cartOverlay').classList.add('open'); render(); }
  function closeDrawer() { open = false; document.getElementById('cartDrawer').classList.remove('open'); document.getElementById('cartOverlay').classList.remove('open'); }

  async function add(sizeId, qty) {
    qty = qty || 1;
    try {
      await api.post('/api/cart/add', { sizeId, qty });
      window.toast('Added to cart');
      await sync();
    } catch (e) { window.toast(e.message || 'Could not add', 'error'); }
  }
  async function dec(sizeId) {
    const it = data.items.find(x => x.sizeId == sizeId); if (!it) return;
    if (it.qty <= 1) { await api.post('/api/cart/remove', { sizeId }); }
    else { await api.post('/api/cart/update', { sizeId, qty: it.qty - 1 }); }
    await sync();
  }
  async function incQty(sizeId) {
    const it = data.items.find(x => x.sizeId == sizeId); if (!it) return;
    await api.post('/api/cart/update', { sizeId, qty: it.qty + 1 }); await sync();
  }
  async function remove(sizeId) { await api.post('/api/cart/remove', { sizeId }); await sync(); }

  function bind() {
    const b = document.getElementById('basket'); if (b) b.addEventListener('click', openDrawer);
    const o = document.getElementById('cartOverlay'); if (o) o.addEventListener('click', closeDrawer);
    const c = document.getElementById('cartClose'); if (c) c.addEventListener('click', closeDrawer);
    const co = document.getElementById('cartCheckout'); if (co) co.addEventListener('click', () => { window.location.href = '/checkout'; });
    const esc = (e) => { if (e.key === 'Escape' && open) closeDrawer(); }; window.addEventListener('keydown', esc);
    document.addEventListener('click', (e) => {
      const d = e.target.closest('[data-dec]'); if (d) { dec(+d.dataset.dec); return; }
      const ic = e.target.closest('[data-inc]'); if (ic) { incQty(+ic.dataset.inc); return; }
      const rm = e.target.closest('[data-rm]'); if (rm) { remove(+rm.dataset.rm); return; }
    });
  }

  return { init: bind, sync, add, open: openDrawer, close: closeDrawer, get data() { return data; } };
})();
