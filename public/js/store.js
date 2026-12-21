// 3MEEM storefront: shared helpers + home page rendering
window.Store = {
  card(p) {
    const size = (p.sizes && p.sizes.length) ? p.sizes[0] : null;
    const price = size ? (size.sale_price || size.price) : p.price_from;
    const img = p.image || (p.images && p.images[0] ? p.images[0].url : '');
    const inStock = size ? size.stock > 0 && size.status === 'active' : p.in_stock;
    return `<article class="ec-card" data-slug="${p.slug}" style="--c:var(--gold)">
      <div class="ec-bottle-wrap"><img class="ec-bottle" src="${img}" alt="${p.name}" onerror="this.style.opacity=.2"></div>
      <div class="ec-eyebrow">Eau de Parfum · ${size ? size.size_ml + ' ML' : '50 ML'}</div>
      <h3 class="ec-name">${p.name}</h3>
      <div class="ec-rating">${window.stars(p.rating)} <span>${p.rating} (${p.rating_count})</span></div>
      <p class="ec-desc">${(p.description || '').slice(0, 92)}…</p>
      <div class="ec-row"><span class="ec-price">${window.money(price)}</span>
        <button class="ec-add" data-size="${size ? size.id : ''}" ${inStock ? '' : 'disabled'}>Add to cart</button></div>
      <a class="ec-view" href="/product?slug=${p.slug}">View details →</a>
    </article>`;
  }
};

document.addEventListener('DOMContentLoaded', function () {
  Cart.init();
  Cart.sync();

  // add-to-cart delegation (cards rendered dynamically)
  document.addEventListener('click', function (e) {
    const btn = e.target.closest('.ec-add[data-size]');
    if (btn && !btn.disabled) { e.preventDefault(); Cart.add(+btn.dataset.size, 1); }
  });

  // home page render (also renders announcement bar)
  if (document.getElementById('featuredGrid')) initHome();

  // newsletter
  const nf = document.getElementById('newsletterForm');
  if (nf) nf.addEventListener('submit', async function (e) {
    e.preventDefault();
    const email = nf.querySelector('input').value.trim();
    const msg = document.getElementById('newsletterMsg');
    try { const r = await api.post('/api/newsletter', { email }); msg.textContent = r.message || 'Subscribed.'; nf.reset(); }
    catch (err) { msg.textContent = err.message; }
  });
});

async function initHome() {
  try {
    const d = await api.get('/api/store/home');
    const fg = document.getElementById('featuredGrid');
    if (fg) fg.innerHTML = d.featured.map(p => Store.card(p)).join('');
    const bg = document.getElementById('bestGrid');
    if (bg) bg.innerHTML = d.bestsellers.map(p => Store.card(p)).join('');
    const cg = document.getElementById('collectionsGrid');
    if (cg) cg.innerHTML = d.collections.map(c => `
      <article class="ec-col" style="--c:var(--gold)">
        <img src="${c.image}" alt="" onerror="this.style.display='none'">
        <h3>${c.name}</h3><p>${c.description}</p>
        <span class="ec-col-items">Curated selection</span>
        <a class="ec-col-btn" href="/shop?collection=${c.slug}">Explore Collection →</a>
      </article>`).join('');
    const rg = document.getElementById('reviewsGrid');
    if (rg) rg.innerHTML = d.reviews.map(r => `
      <article class="ec-rev">
        <div class="ec-stars">${window.stars(r.rating)}</div>
        <p>${r.body || r.title}</p>
        <div class="ec-rev-by">${r.product} · ${r.featured ? 'Featured' : 'Verified'}</div>
      </article>`).join('');

    if (d.announcement) {
      let bar = document.querySelector('.ec-announce');
      if (!bar) { bar = document.createElement('div'); bar.className = 'ec-announce'; document.body.insertBefore(bar, document.body.firstChild); }
      bar.textContent = d.announcement;
    }
  } catch (e) { console.error('home load failed', e); }
}
