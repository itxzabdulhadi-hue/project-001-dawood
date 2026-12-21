// Shop page: load products, render grid, filters, search
const FAMILIES = ['Woody', 'Floral', 'Fresh', 'Warm'];

async function loadShop() {
  const params = new URLSearchParams(location.search);
  const col = params.get('collection');
  const fam = params.get('family');
  const q = params.get('q');
  let url = '/api/store/products';
  const bits = [];
  if (col) bits.push('collection=' + encodeURIComponent(col));
  if (fam) bits.push('family=' + encodeURIComponent(fam));
  if (q) bits.push('search=' + encodeURIComponent(q));
  if (bits.length) url += '?' + bits.join('&');
  const d = await api.get(url);
  const grid = document.getElementById('shopGrid');
  grid.innerHTML = d.products.length
    ? d.products.map(p => window.Store.card(p)).join('')
    : '<p style="color:var(--muted)">No fragrances found.</p>';
  const title = document.getElementById('shopTitle');
  title.textContent = col ? ('Collection: ' + col.replace(/-/g, ' ')) : (fam ? fam + ' Fragrances' : (q ? 'Results for “' + q + '”' : 'All Fragrances'));
}

async function buildChips() {
  const chips = document.getElementById('chips');
  let html = '<button class="chip active" data-href="/shop">All</button>';
  html += FAMILIES.map(f => `<button class="chip" data-href="/shop?family=${f}">${f}</button>`).join('');
  try {
    const c = await api.get('/api/store/collections');
    html += c.collections.map(x => `<button class="chip" data-href="/shop?collection=${x.slug}">${x.name}</button>`).join('');
  } catch (e) {}
  chips.innerHTML = html;
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    location.href = b.dataset.href;
  });
}

document.addEventListener('DOMContentLoaded', () => {
  Cart.init(); Cart.sync();
  buildChips();
  loadShop();
  const s = document.getElementById('shopSearch');
  let t; s.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { location.href = '/shop?q=' + encodeURIComponent(s.value); }, 400); });
});
