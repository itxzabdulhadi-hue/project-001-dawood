// Checkout page — Pakistan-first. COD + bank transfer. No payment simulation.
let STATE = { cart: null, settings: null, coupon: null, pay: 'cod' };

function shipFor(city, subtotalAfterDisc) {
  const s = STATE.settings;
  if (subtotalAfterDisc >= parseFloat(s.free_shipping_threshold || 1e9)) return 0;
  let zones = []; try { zones = JSON.parse(s.shipping_zones || '[]'); } catch { zones = []; }
  const m = zones.find(z => city && z.city && city.toLowerCase().includes(z.city.toLowerCase()));
  return m ? parseFloat(m.rate) : parseFloat(s.flat_shipping || 250);
}

async function renderSummary() {
  const c = STATE.cart; const panel = document.getElementById('summaryPanel');
  if (!c || !c.items.length) {
    document.getElementById('checkoutRoot').innerHTML = '<div class="panel"><p>Your cart is empty. <a href="/shop" style="color:var(--gold)">Browse fragrances →</a></p></div>';
    return;
  }
  const sub = c.subtotal;
  const disc = STATE.coupon ? STATE.coupon.discount : 0;
  const city = (document.getElementById('citySel') || {}).value || '';
  const ship = shipFor(city, sub - disc);
  const total = Math.max(0, sub - disc + ship);
  panel.innerHTML = `
    <h3 style="font-family:'Cormorant Garamond',serif;font-size:22px;margin:0 0 12px">Order Summary</h3>
    ${c.items.map(it => `<div class="summary-line"><span>${it.name} · ${it.sizeMl}ml × ${it.qty}</span><span>${window.money((it.salePrice || it.price) * it.qty)}</span></div>`).join('')}
    <div class="summary-line"><span>Subtotal</span><span>${window.money(sub)}</span></div>
    ${disc ? `<div class="summary-line"><span>Discount (${STATE.coupon.code})</span><span>-${window.money(disc)}</span></div>` : ''}
    <div class="summary-line"><span>Shipping</span><span>${ship === 0 ? 'Free' : window.money(ship)}</span></div>
    <div class="summary-total"><span>Total</span><span>${window.money(total)}</span></div>`;
}

async function loadSettings() {
  STATE.settings = (await api.get('/api/store/settings')).settings;
  const s = STATE.settings;
  const sel = document.getElementById('citySel');
  let zones = []; try { zones = JSON.parse(s.shipping_zones || '[]'); } catch { zones = []; }
  sel.innerHTML = zones.map(z => `<option value="${z.city}">${z.city}</option>`).join('') + '<option value="Other">Other</option>';
  sel.addEventListener('change', renderSummary);
  // payment methods
  const pm = document.getElementById('payMethods');
  let html = '';
  if (s.cod_enabled) html += payOpt('cod', 'Cash on Delivery', 'Pay with cash when your order is delivered.');
  if (s.bank_enabled) html += payOpt('bank', 'Bank Transfer', 'Transfer to our account and share the receipt. Order confirmed on verification.', s.bank_details);
  pm.innerHTML = html;
  pm.querySelectorAll('.pay-opt').forEach(o => o.addEventListener('click', () => {
    STATE.pay = o.dataset.pay;
    pm.querySelectorAll('.pay-opt').forEach(x => x.classList.remove('active'));
    o.classList.add('active');
  }));
  if (s.cod_enabled) pm.querySelector('[data-pay="cod"]').classList.add('active');
  else if (s.bank_enabled) { STATE.pay = 'bank'; pm.querySelector('[data-pay="bank"]').classList.add('active'); }
}
function payOpt(id, title, desc, details) {
  return `<div class="pay-opt ${''}" data-pay="${id}"><div class="dot"></div><div><h4>${title}</h4><p>${desc}</p>${details ? `<div class="bank-box">${details.replace(/\n/g, '<br>')}</div>` : ''}</div></div>`;
}

document.addEventListener('DOMContentLoaded', async () => {
  Cart.init(); Cart.sync();
  STATE.cart = await api.get('/api/cart');
  await loadSettings();
  renderSummary();

  document.getElementById('applyCoupon').addEventListener('click', async () => {
    const code = document.getElementById('coupon').value.trim();
    const msg = document.getElementById('couponMsg');
    if (!code) { STATE.coupon = null; msg.textContent = ''; return renderSummary(); }
    try {
      const d = await api.get('/api/discount/' + encodeURIComponent(code.toUpperCase()) + '?subtotal=' + STATE.cart.subtotal);
      if (d.discount > 0) { STATE.coupon = d; msg.style.color = 'green'; msg.textContent = `Applied: ${d.code} (-${window.money(d.discount)})`; }
      else { STATE.coupon = null; msg.style.color = 'var(--muted)'; msg.textContent = 'No discount applied.'; }
    } catch (e) { STATE.coupon = null; msg.style.color = '#a23'; msg.textContent = e.message; }
    renderSummary();
  });

  document.getElementById('checkoutForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const body = {
      name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(),
      address: f.address.value.trim(), city: f.city.value, postal: f.postal.value.trim(),
      payment_method: STATE.pay, coupon: STATE.coupon ? STATE.coupon.code : ''
    };
    if (!body.name || !body.phone || !body.address || !body.city || !body.postal) { window.toast('Please fill all fields', 'error'); return; }
    const btn = document.getElementById('placeBtn'); btn.disabled = true; btn.textContent = 'Placing…';
    try {
      const r = await api.post('/api/checkout', body);
      showConfirmation(r.order);
    } catch (err) { window.toast(err.message || 'Checkout failed', 'error'); btn.disabled = false; btn.textContent = 'Place Order'; }
  });
});

function showConfirmation(order) {
  const s = STATE.settings;
  let note = '';
  if (order.payment_method === 'cod') note = 'Cash on Delivery selected. Our team will confirm your order and you pay when it arrives.';
  else if (order.payment_method === 'bank') note = 'Please transfer Rs ' + window.money(order.total) + ' to the account below and share the receipt. We confirm your order on verification.\n\n' + (s.bank_details || 'Contact us for bank details.');
  document.getElementById('checkoutRoot').innerHTML = `
    <div class="panel" style="grid-column:1/-1;text-align:center;padding:40px">
      <div style="font-size:46px">✓</div>
      <h2 style="font-family:'Cormorant Garamond',serif;font-size:34px;margin:10px 0">Order placed</h2>
      <p style="color:var(--muted)">Order <strong>${order.order_number}</strong> · Total <strong>${window.money(order.total)}</strong></p>
      <div class="bank-box" style="text-align:left;margin:18px auto;max-width:460px;white-space:pre-wrap">${note}</div>
      <div style="display:flex;gap:12px;justify-content:center;margin-top:10px">
        <a class="btn btn-dark" href="/shop">Continue shopping</a>
        <a class="btn btn-ghost" href="/">Back home</a>
      </div>
    </div>`;
  Cart.sync();
}
