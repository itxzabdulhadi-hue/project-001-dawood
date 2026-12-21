// Full cart page
async function renderCart() {
  const d = await api.get('/api/cart');
  const box = document.getElementById('cartLines');
  if (!d.items.length) {
    box.innerHTML = '<p style="color:var(--muted)">Your cart is empty. <a href="/shop" style="color:var(--gold)">Browse fragrances →</a></p>';
    document.getElementById('cartSummary').innerHTML = '';
    return;
  }
  box.innerHTML = d.items.map(it => `
    <div class="ec-cart-item" style="padding:16px 0">
      <img src="${it.image || ''}" alt="" onerror="this.style.opacity=.2">
      <div class="ec-ci-body">
        <div class="ec-ci-name">${it.name} · ${it.sizeMl}ml</div>
        <div class="ec-ci-price">${window.money(it.salePrice || it.price)} × ${it.qty}</div>
        <div class="ec-qty"><button data-dec="${it.sizeId}">−</button><span>${it.qty}</span><button data-inc="${it.sizeId}">+</button></div>
      </div>
      <div style="text-align:right;display:flex;flex-direction:column;justify-content:space-between">
        <div>${window.money((it.salePrice || it.price) * it.qty)}</div>
        <button class="ec-ci-rm" data-rm="${it.sizeId}">Remove</button>
      </div>
    </div>`).join('');
  document.getElementById('cartSummary').innerHTML = `
    <h3 style="font-family:'Cormorant Garamond',serif;font-size:22px;margin:0 0 12px">Summary</h3>
    <div class="summary-line"><span>Subtotal</span><span>${window.money(d.subtotal)}</span></div>
    <div class="summary-line"><span>Shipping</span><span>Calculated at checkout</span></div>
    <div class="summary-total"><span>Total</span><span>${window.money(d.subtotal)}</span></div>
    <a class="btn btn-dark" style="display:block;text-align:center;margin-top:18px" href="/checkout">Proceed to Checkout</a>`;
}

document.addEventListener('DOMContentLoaded', () => {
  Cart.init(); Cart.sync();
  renderCart();
  document.addEventListener('click', async (e) => {
    const dec = e.target.closest('[data-dec]'); if (dec) { await api.post('/api/cart/update', { sizeId: +dec.dataset.dec, qty: (await api.get('/api/cart')).items.find(x => x.sizeId == dec.dataset.dec).qty - 1 }); await Cart.sync(); renderCart(); return; }
    const inc = e.target.closest('[data-inc]'); if (inc) { const it = (await api.get('/api/cart')).items.find(x => x.sizeId == inc.dataset.inc); await api.post('/api/cart/update', { sizeId: +inc.dataset.inc, qty: it.qty + 1 }); await Cart.sync(); renderCart(); return; }
    const rm = e.target.closest('[data-rm]'); if (rm) { await api.post('/api/cart/remove', { sizeId: +rm.dataset.rm }); await Cart.sync(); renderCart(); }
  });
});
