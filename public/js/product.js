// Product detail page
let SEL = { slug: null, sizeId: null, qty: 1, sizes: [] };

async function loadProduct() {
  const slug = new URLSearchParams(location.search).get('slug');
  if (!slug) { location.href = '/shop'; return; }
  SEL.slug = slug;
  const d = await api.get('/api/store/products/' + encodeURIComponent(slug));
  const p = d.product;
  SEL.sizes = p.sizes || [];
  const img = p.images && p.images.length ? p.images[0].url : p.image;
  const gallery = (p.images || []).map(im => `<img src="${im.url}" alt="" onerror="this.style.opacity=.2">`).join('');
  const priceBlock = p.sizes.map(s => {
    const was = s.sale_price ? `<span class="sale">${window.money(s.price)}</span>` : '';
    const now = window.money(s.sale_price || s.price);
    return `<button class="size-btn ${s.stock > 0 ? '' : 'out'}" data-size="${s.id}" data-price="${s.sale_price || s.price}" ${s.stock > 0 ? '' : 'disabled'}>${s.size_ml} ml<small>${now} ${was}</small></button>`;
  }).join('');

  document.getElementById('prodRoot').innerHTML = `
    <div class="prod">
      <div class="prod-media">
        <div id="gal">${gallery || '<img src="' + img + '">'}</div>
      </div>
      <div class="prod-info">
        <span class="kicker">${p.family} · Eau de Parfum</span>
        <h1 class="prod-name">${p.name}</h1>
        <div class="ec-rating">${window.stars(d.rating)} <span>${d.rating} (${d.rating_count} reviews)</span></div>
        <div class="prod-price" id="prodPrice">${window.money(p.price_from)}</div>
        <div class="prod-meta">
          <span>Family: ${p.family}</span><span>Longevity: ${p.longevity || '—'}</span><span>Projection: ${p.projection || '—'}</span>
        </div>
        <p style="color:var(--muted);line-height:1.6">${p.description}</p>
        <div class="prod-section">
          <h3>Choose size</h3>
          <div class="size-row" id="sizeRow">${priceBlock}</div>
        </div>
        <div class="prod-section">
          <h3>Fragrance notes</h3>
          <div class="notes">
            <div class="note"><strong>Top</strong><br>${p.notes_top || '—'}</div>
            <div class="note"><strong>Heart</strong><br>${p.notes_middle || '—'}</div>
            <div class="note"><strong>Base</strong><br>${p.notes_base || '—'}</div>
          </div>
        </div>
        <div class="buy-row">
          <div class="qty"><button id="qMinus">−</button><span id="qVal">1</span><button id="qPlus">+</button></div>
          <button class="btn btn-dark" id="addBtn" disabled>Add to Cart</button>
          <button class="btn btn-ghost" id="buyBtn" disabled>Buy Now</button>
        </div>
        <div id="stockMsg" class="prod-meta" style="margin-top:10px"></div>
      </div>
    </div>`;

  // reviews
  let revHtml = '<div class="ec-head"><span class="ec-kicker">Reviews</span><h2 class="ec-h2">What people say</h2></div>';
  if (d.reviews && d.reviews.length) {
    revHtml += '<div class="ec-rev-grid">' + d.reviews.map(r => `
      <article class="ec-rev"><div class="ec-stars">${window.stars(r.rating)}</div>
      <p>${r.body || r.title}</p><div class="ec-rev-by">${r.featured ? 'Featured review' : 'Verified purchase'}</div></article>`).join('') + '</div>';
  } else { revHtml += '<p style="color:var(--muted)">No reviews yet. Be the first.</p>'; }
  const revSection = document.createElement('section'); revSection.className = 'ec-section ec-section--alt'; revSection.style.marginTop = '50px';
  revSection.innerHTML = revHtml;
  document.getElementById('related').before(revSection);

  // related
  document.getElementById('relatedGrid').innerHTML = (d.related || []).map(x => window.Store.card(x)).join('');

  // interactions
  const sizeRow = document.getElementById('sizeRow');
  sizeRow.addEventListener('click', (e) => {
    const b = e.target.closest('.size-btn'); if (!b || b.disabled) return;
    sizeRow.querySelectorAll('.size-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    SEL.sizeId = +b.dataset.size;
    document.getElementById('prodPrice').innerHTML = window.money(b.dataset.price);
    const stock = (p.sizes.find(s => s.id == SEL.sizeId) || {}).stock || 0;
    document.getElementById('stockMsg').innerHTML = stock > 0 ? `<span class="instock">In stock · ${stock} units</span>` : `<span class="outstock">Out of stock</span>`;
    document.getElementById('addBtn').disabled = stock <= 0;
    document.getElementById('buyBtn').disabled = stock <= 0;
  });
  const qVal = document.getElementById('qVal');
  document.getElementById('qPlus').onclick = () => { SEL.qty++; qVal.textContent = SEL.qty; };
  document.getElementById('qMinus').onclick = () => { if (SEL.qty > 1) { SEL.qty--; qVal.textContent = SEL.qty; } };
  document.getElementById('addBtn').onclick = async () => {
    if (!SEL.sizeId) { window.toast('Select a size', 'error'); return; }
    await Cart.add(SEL.sizeId, SEL.qty);
  };
  document.getElementById('buyBtn').onclick = async () => {
    if (!SEL.sizeId) { window.toast('Select a size', 'error'); return; }
    await Cart.add(SEL.sizeId, SEL.qty);
    location.href = '/checkout';
  };
}

document.addEventListener('DOMContentLoaded', () => {
  Cart.init(); Cart.sync();
  loadProduct().catch(e => { document.getElementById('prodRoot').innerHTML = '<p style="color:var(--muted)">Product not found.</p>'; });
});
