/* 3MEEM Admin SPA — auth, RBAC-aware nav, 14 modules. Talks to real /api/admin. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 });
  const fmt = (s) => (s ? String(s).replace('T', ' ').slice(0, 16) : '—');
  const can = (cap) => !!(state.perms && state.perms[cap]);
  const getCsrf = () => { const m = document.cookie.match(/(?:^|; )csrf=([^;]+)/); return m ? decodeURIComponent(m[1]) : ''; };

  const state = { user: null, perms: {}, ready: false };

  // ---------- API ----------
  async function api(path, opts = {}) {
    const method = opts.method || 'GET';
    const res = await fetch('/api/admin' + path, {
      method, credentials: 'same-origin',
      headers: Object.assign({ 'x-csrf-token': getCsrf() }, method !== 'GET' && opts.body ? { 'Content-Type': 'application/json' } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    if (res.status === 401) { showLogin(); throw new Error('Session expired'); }
    let j = {}; try { j = await res.json(); } catch (e) {}
    if (!res.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + res.status));
    return j;
  }
  async function uploadFile(file) {
    const fd = new FormData(); fd.append('file', file);
    const res = await fetch('/api/admin/upload', { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': getCsrf() }, body: fd });
    const j = await res.json(); if (!res.ok) throw new Error(j.error || 'upload failed'); return j.url;
  }

  // ---------- toast ----------
  function toast(msg, kind) {
    const t = document.createElement('div'); t.className = 'toast ' + (kind || '');
    t.textContent = msg; $('#toastRoot').appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
  }

  // ---------- icons ----------
  const ICONS = {
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    cart: 'M3 4h2l2 12h11l2-8H6 M9 20a1.5 1.5 0 100-.01M17 20a1.5 1.5 0 100-.01',
    box: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7 M12 11v10',
    cube: 'M12 2l9 5v10l-9 5-9-5V7z',
    layers: 'M12 2l9 5-9 5-9-5z M3 12l9 5 9-5 M3 17l9 5 9-5',
    users: 'M8 11a3 3 0 100-6 3 3 0 000 6zM2 20c0-3 3-5 6-5s6 2 6 5 M17 11a3 3 0 100-6 M16 15c3 0 6 2 6 5',
    tag: 'M3 12l9-9 9 9-9 9z M7 7h.01',
    mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
    star: 'M12 3l2.6 5.6L21 9.5l-4.5 4.3L17.8 21 12 17.6 6.2 21l1.3-7.2L3 9.5l5.4-.9z',
    doc: 'M6 2h8l4 4v16H6z M14 2v4h4 M9 12h6 M9 16h6',
    chart: 'M4 20V4 M4 20h16 M8 16v-5 M12 16V8 M16 16v-9',
    truck: 'M2 6h11v9H2z M13 9h4l3 3v3h-7z M6 18a1.5 1.5 0 100-.01 M17 18a1.5 1.5 0 100-.01',
    shield: 'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z',
    gear: 'M12 8a4 4 0 100 8 4 4 0 000-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
    bell: 'M6 16V10a6 6 0 1112 0v6l2 2H4z M10 20a2 2 0 004 0',
    list: 'M4 6h16 M4 12h16 M4 18h16'
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[n] || ICONS.box}"/></svg>`;

  // ---------- modal ----------
  function modal({ title, body, foot, onMount, wide }) {
    const root = $('#modalRoot');
    const ov = document.createElement('div'); ov.className = 'modal-overlay';
    ov.innerHTML = `<div class="modal${wide ? ' wide' : ''}"><div class="modal-head"><h3>${esc(title)}</h3><button class="x">&times;</button></div><div class="modal-body">${body}</div><div class="modal-foot">${foot || ''}</div></div>`;
    root.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('.x').onclick = close;
    ov.onclick = (e) => { if (e.target === ov) close(); };
    if (onMount) onMount(ov, close);
    return { close };
  }
  // generic form modal from field defs
  function formModal(title, fields, initial, { submitLabel = 'Save', onSubmit, wide } = {}) {
    const body = fields.map(f => {
      let control;
      const val = initial ? initial[f.name] : '';
      if (f.type === 'select') control = `<select name="${f.name}">${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(val) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
      else if (f.type === 'textarea') control = `<textarea name="${f.name}">${esc(val)}</textarea>`;
      else if (f.type === 'checkbox') control = `<input type="checkbox" name="${f.name}" ${val ? 'checked' : ''}>`;
      else control = `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(val)}" ${f.required ? 'required' : ''}>`;
      return `<div class="form-row"><label>${esc(f.label)}${f.required ? ' *' : ''}</label>${control}${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}</div>`;
    }).join('');
    const m = modal({
      title, body,
      foot: `<button class="btn" data-cancel>Cancel</button><button class="btn gold" data-save>${submitLabel}</button>`,
      onMount: (ov, close) => {
        ov.querySelector('[data-cancel]').onclick = close;
        ov.querySelector('[data-save]').onclick = async () => {
          const fd = {};
          fields.forEach(f => {
            const el = ov.querySelector(`[name="${f.name}"]`);
            if (f.type === 'checkbox') fd[f.name] = el.checked ? 1 : 0;
            else fd[f.name] = el.value;
          });
          try { await onSubmit(fd, close, ov); } catch (e) { toast(e.message, 'error'); }
        };
      }
    });
    return m;
  }
  function confirmDialog(msg, { danger } = {}) {
    return new Promise(res => {
      const m = modal({
        title: 'Confirm', body: `<p style="color:var(--muted);line-height:1.6">${esc(msg)}</p>`,
        foot: `<button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'gold'}" data-yes>Confirm</button>`,
        onMount: (ov, close) => {
          ov.querySelector('[data-no]').onclick = () => { close(); res(false); };
          ov.querySelector('[data-yes]').onclick = () => { close(); res(true); };
        }
      });
    });
  }

  // ---------- tables ----------
  function table(headers, rows) {
    if (!rows.length) return '<div class="empty">No records found.</div>';
    return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
  function badge(s) { return `<span class="badge ${esc(s)}">${esc(s)}</span>`; }

  /* ============================ NAV ============================ */
  const MODULES = [
    { key: 'dashboard', label: 'Dashboard', icon: 'grid', perm: 'dashboard:view', group: 'Overview' },
    { key: 'analytics', label: 'Analytics', icon: 'chart', perm: 'dashboard:view', group: 'Overview' },
    { key: 'orders', label: 'Orders', icon: 'cart', perm: 'orders:view', group: 'Commerce' },
    { key: 'products', label: 'Products', icon: 'box', perm: 'products:manage', group: 'Catalog' },
    { key: 'inventory', label: 'Inventory', icon: 'cube', perm: 'inventory:manage', group: 'Catalog' },
    { key: 'collections', label: 'Collections', icon: 'layers', perm: 'collections:manage', group: 'Catalog' },
    { key: 'categories', label: 'Categories', icon: 'tag', perm: 'categories:manage', group: 'Catalog' },
    { key: 'customers', label: 'Customers', icon: 'users', perm: 'customers:view', group: 'CRM' },
    { key: 'discounts', label: 'Discounts', icon: 'tag', perm: 'discounts:manage', group: 'Marketing' },
    { key: 'newsletter', label: 'Newsletter', icon: 'mail', perm: 'newsletter:manage', group: 'Marketing' },
    { key: 'banners', label: 'Banners', icon: 'star', perm: 'cms:manage', group: 'Marketing' },
    { key: 'reviews', label: 'Reviews', icon: 'star', perm: 'reviews:manage', group: 'Content' },
    { key: 'cms', label: 'CMS', icon: 'doc', perm: 'cms:manage', group: 'Content' },
    { key: 'shipping', label: 'Shipping', icon: 'truck', perm: 'shipping:manage', group: 'Settings' },
    { key: 'admins', label: 'Admins & Roles', icon: 'shield', perm: 'admins:manage', group: 'Settings' },
    { key: 'settings', label: 'Business Settings', icon: 'gear', perm: 'settings:manage', group: 'Settings' },
    { key: 'notifications', label: 'Notifications', icon: 'bell', perm: 'notifications:view', group: 'System' },
    { key: 'audit', label: 'Audit Logs', icon: 'list', perm: 'audit:view', group: 'System' }
  ];
  function renderNav() {
    const items = MODULES.filter(m => m.perm === 'dashboard:view' ? can('dashboard:view') : can(m.perm));
    const groups = {};
    items.forEach(m => { (groups[m.group] = groups[m.group] || []).push(m); });
    const nav = $('#nav');
    nav.innerHTML = Object.keys(groups).map(g => `<div class="nav-group">${g}</div>` + groups[g].map(m =>
      `<div class="nav-item" data-mod="${m.key}">${icon(m.icon)}<span>${esc(m.label)}</span></div>`).join('')).join('');
    $$('.nav-item', nav).forEach(el => el.onclick = () => location.hash = '#/' + el.dataset.mod);
  }
  function setActive(key) {
    $$('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.mod === key));
  }

  /* ============================ ROUTER ============================ */
  const VIEWS = {
    dashboard: viewDashboard, analytics: viewAnalytics, orders: viewOrders, products: viewProducts,
    inventory: viewInventory, collections: viewCollections, categories: viewCategories,
    customers: viewCustomers, discounts: viewDiscounts, newsletter: viewNewsletter, banners: viewBanners,
    reviews: viewReviews, cms: viewCms, shipping: viewShipping, admins: viewAdmins, settings: viewSettings,
    notifications: viewNotifications, audit: viewAudit
  };
  let loading = false;
  async function route() {
    const key = (location.hash.replace('#/', '') || 'dashboard');
    const view = VIEWS[key] || viewDashboard;
    setActive(VIEWS[key] ? key : 'dashboard');
    const lbl = (MODULES.find(m => m.key === key) || {}).label || 'Dashboard';
    $('#crumb').textContent = lbl;
    const root = $('#view');
    root.innerHTML = skeleton();
    if (loading) return; loading = true;
    try { await view(root); }
    catch (e) { root.innerHTML = `<div class="empty">Failed to load: ${esc(e.message)}</div>`; }
    finally { loading = false; }
  }
  function skeleton() {
    return '<div class="grid stat-grid">' + Array(4).fill('<div class="card skel skel-card"></div>').join('') + '</div><div class="card skel" style="height:240px"></div>';
  }

  /* ============================ DASHBOARD ============================ */
  let dash = { range: 'last30', from: '', to: '' };
  async function viewDashboard(root) {
    const q = `?range=${dash.range}${dash.range === 'custom' ? `&from=${dash.from}&to=${dash.to}` : ''}`;
    const d = await api('/dashboard' + q);
    const k = d.kpis;
    root.innerHTML = `
      <div class="filters">
        <select id="dashRange">
          ${['today', 'yesterday', 'last7', 'last30', 'thisMonth', 'lastMonth', 'custom'].map(r => `<option value="${r}" ${r === dash.range ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
        ${dash.range === 'custom' ? `<input type="date" id="dashFrom" value="${dash.from}"><input type="date" id="dashTo" value="${dash.to}">` : ''}
      </div>
      <div class="grid stat-grid">
        ${stat('Revenue (range)', money(k.rangeRevenue), `${k.rangeOrders} orders`)}
        ${stat('Today', money(k.todayRevenue), 'today')}
        ${stat('This month', money(k.monthRevenue), 'MTD')}
        ${stat('Avg order value', money(k.avgOrderValue), 'AOV')}
        ${stat('Pending orders', k.pendingOrders, 'need attention', k.pendingOrders ? 'gold' : '')}
        ${stat('Customers', k.totalCustomers, `${k.newCustomers} new (range)`)}
        ${stat('Low stock', k.lowStock, `${k.outOfStock} out`, k.lowStock ? 'gold' : '')}
        ${stat('Products in stock', k.productsInStock, 'variants')}
      </div>
      <div class="grid" style="grid-template-columns:2fr 1fr;gap:20px">
        <div class="panel"><div class="ph"><div><h3>Revenue</h3><div class="muted-note">paid orders over period</div></div></div>${lineChart(d.charts.revenue.map(p => ({ label: p.day.slice(5), value: p.value })))}</div>
        <div class="panel"><div class="ph"><div><h3>Order status</h3></div></div>${statusBars(d.statusDist)}</div>
      </div>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:20px;margin-top:20px">
        <div class="panel"><div class="ph"><h3>Top products</h3></div>${d.topProducts.length ? d.topProducts.map(p => `<div class="pill">${esc(p.name)} · ${money(p.revenue)}</div>`).join('') : '<div class="muted-note">No paid orders yet.</div>'}</div>
        <div class="panel"><div class="ph"><h3>By family</h3></div>${d.charts.byFamily.length ? barList(d.charts.byFamily.map(x => ({ label: x.family, value: x.revenue }))) : '<div class="muted-note">—</div>'}</div>
      </div>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:20px;margin-top:20px">
        <div class="panel"><div class="ph"><h3>Recent orders</h3><button class="btn sm" data-go="orders">View all</button></div>${recentOrdersTable(d.recentOrders)}</div>
        <div class="panel"><div class="ph"><h3>Stock alerts</h3></div>${d.alerts.length ? d.alerts.map(a => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)"><span>${esc(a.name)} ${a.size_ml}ml</span>${badge('stock ' + a.stock)}</div>`).join('') : '<div class="muted-note">No low-stock items. 🎉</div>'} ${d.alerts.length ? '<button class="btn sm" data-go="inventory" style="margin-top:12px">Manage inventory</button>' : ''}</div>
      </div>`;
    $('#dashRange').onchange = (e) => { dash.range = e.target.value; route(); };
    if (dash.range === 'custom') { $('#dashFrom').onchange = e => { dash.from = e.target.value; route(); }; $('#dashTo').onchange = e => { dash.to = e.target.value; route(); }; }
    $$('[data-go]', root).forEach(b => b.onclick = () => location.hash = '#/' + b.dataset.go);
  }
  function stat(label, val, sub, cls) { return `<div class="card stat ${cls || ''}"><div class="label">${esc(label)}</div><div class="val">${val}</div><div class="sub">${esc(sub || '')}</div></div>`; }
  function recentOrdersTable(orders) {
    if (!orders.length) return '<div class="muted-note">No orders yet.</div>';
    return table(['#', 'Customer', 'Total', 'Status'], orders.map(o => `<tr><td class="code">${esc(o.order_number)}</td><td>${esc(o.customer_name)}</td><td>${money(o.total)}</td><td>${badge(o.status)}</td></tr>`));
  }
  function statusBars(dist) {
    const total = dist.reduce((s, x) => s + x.c, 0) || 1;
    return dist.map(d => `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-size:12.5px"><span>${esc(d.status)}</span><span class="muted-note">${d.c}</span></div><div style="height:6px;background:var(--panel2);border-radius:99px;overflow:hidden"><div style="width:${(d.c / total * 100)}%;height:100%;background:var(--gold)"></div></div></div>`).join('') || '<div class="muted-note">No orders.</div>';
  }
  function barList(items) {
    const max = Math.max(1, ...items.map(i => i.value));
    return items.map(i => `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-size:12.5px"><span>${esc(i.label)}</span><span class="muted-note">${money(i.value)}</span></div><div style="height:6px;background:var(--panel2);border-radius:99px;overflow:hidden"><div style="width:${(i.value / max * 100)}%;height:100%;background:var(--gold)"></div></div></div>`).join('');
  }
  function lineChart(series) {
    if (!series.length) return '<div class="muted-note">No data.</div>';
    const W = 600, H = 200, pad = 24;
    const max = Math.max(1, ...series.map(s => s.value));
    const n = series.length;
    const x = i => pad + (i / Math.max(1, n - 1)) * (W - pad * 2);
    const y = v => H - pad - (v / max) * (H - pad * 2);
    const pts = series.map((s, i) => `${x(i)},${y(s.value)}`).join(' ');
    const area = `${pad},${H - pad} ${pts} ${W - pad},${H - pad}`;
    const labels = series.map((s, i) => (n <= 14 || i % Math.ceil(n / 8) === 0) ? `<text class="lbl" x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(s.label)}</text>` : '').join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="${area}" fill="rgba(201,162,74,.15)"/><polyline class="line" points="${pts}"/><line class="axis" x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}"/>${labels}</svg>`;
  }

  /* ============================ ANALYTICS ============================ */
  async function viewAnalytics(root) {
    const d = await api('/dashboard?range=last30');
    root.innerHTML = `
      <div class="btn-row" style="margin-bottom:16px"><button class="btn gold" id="expOrders">Export orders CSV</button><button class="btn" id="expCust" disabled title="Customers export via CRM">Customers: use CRM</button></div>
      <div class="grid stat-grid">
        ${stat('Revenue (30d)', money(d.kpis.rangeRevenue), `${d.kpis.rangeOrders} orders`)}
        ${stat('New customers', d.kpis.newCustomers, '30d')}
        ${stat('Avg order value', money(d.kpis.avgOrderValue), '')}
        ${stat('Conversion note', '—', 'real data only')}
      </div>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:20px">
        <div class="panel"><h3>Revenue trend</h3>${lineChart(d.charts.revenue.map(p => ({ label: p.day.slice(5), value: p.value })))}</div>
        <div class="panel"><h3>Orders trend</h3>${lineChart(d.charts.orders.map(p => ({ label: p.day.slice(5), value: p.value })))}</div>
      </div>
      <div class="panel" style="margin-top:20px"><h3>Revenue by city</h3>${d.charts.byCity.length ? barList(d.charts.byCity.map(x => ({ label: x.city, value: x.revenue }))) : '<div class="muted-note">No sales yet.</div>'}</div>`;
    $('#expOrders').onclick = async () => {
      const res = await fetch('/api/admin/orders/export', { credentials: 'same-origin', headers: { 'x-csrf-token': getCsrf() } });
      const blob = await res.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'orders.csv'; a.click();
      toast('Orders CSV downloaded');
    };
  }

  /* ============================ ORDERS ============================ */
  async function viewOrders(root) {
    root.innerHTML = `
      <div class="filters">
        <select id="oStatus"><option value="">All statuses</option>${['pending','confirmed','processing','shipped','delivered','cancelled','returned'].map(s => `<option>${s}</option>`).join('')}</select>
        <select id="oPay"><option value="">All payments</option>${['unpaid','paid','refunded','failed'].map(s => `<option>${s}</option>`).join('')}</select>
        <input id="oSearch" placeholder="search # / name / phone">
        <button class="btn" id="oExp">Export CSV</button>
      </div>
      <div id="oList"><div class="card skel" style="height:200px"></div></div>`;
    const reload = async () => {
      const s = $('#oStatus').value, p = $('#oPay').value, q = $('#oSearch').value.trim();
      let u = '/orders?limit=200'; if (s) u += '&status=' + s; if (p) u += '&payment_status=' + p; if (q) u += '&search=' + encodeURIComponent(q);
      const d = await api(u);
      $('#oList').innerHTML = table(['Order', 'Customer', 'City', 'Total', 'Status', 'Payment', 'Date', ''],
        d.orders.map(o => `<tr><td class="code">${esc(o.order_number)}</td><td>${esc(o.customer_name)}</td><td>${esc(o.city)}</td><td>${money(o.total)}</td><td>${badge(o.status)}</td><td>${badge(o.payment_status)}</td><td class="muted-note">${fmt(o.created_at)}</td><td><button class="btn sm" data-view="${o.id}">Open</button></td></tr>`).join(''));
      $$('[data-view]', $('#oList')).forEach(b => b.onclick = () => openOrder(b.dataset.view));
    };
    $('#oStatus').onchange = reload; $('#oPay').onchange = reload;
    let t; $('#oSearch').oninput = () => { clearTimeout(t); t = setTimeout(reload, 350); };
    $('#oExp').onclick = async () => { const r = await fetch('/api/admin/orders/export', { credentials: 'same-origin', headers: { 'x-csrf-token': getCsrf() } }); const b = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'orders.csv'; a.click(); };
    await reload();
  }
  async function openOrder(id) {
    const d = await api('/orders/' + id); const o = d.order;
    const items = o.items.map(it => `<tr><td>${esc(it.name)}</td><td>${it.size_ml}ml</td><td>${it.qty}</td><td>${money(it.line_total)}</td></tr>`).join('');
    const hist = o.history.map(h => `<div style="display:flex;gap:10px;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px"><span class="badge ${h.status}">${esc(h.status)}</span><span class="muted-note">${fmt(h.created_at)}</span><span>${esc(h.note || '')}</span></div>`).join('') || '<div class="muted-note">No history.</div>';
    const noteForm = can('orders:view') ? `<div class="form-row"><textarea id="noteBody" placeholder="Add note…"></textarea><label style="margin-top:8px"><input type="checkbox" id="noteInternal"> internal note</label><button class="btn sm" id="addNote" style="margin-top:8px">Add note</button></div>` : '';
    const statusSel = can('orders:manage') ? `<div class="form-row"><label>Update status</label><div class="btn-row"><select id="newStatus">${['pending','confirmed','processing','shipped','delivered','cancelled','returned'].map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn gold sm" id="setStatus">Apply</button></div><input id="statusNote" class="hint" placeholder="note (optional)" style="margin-top:6px;width:100%;background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"></div>` : '';
    const paySel = can('orders:refund') ? `<div class="form-row"><label>Payment status</label><div class="btn-row"><select id="newPay">${['unpaid','paid','refunded','failed'].map(s => `<option ${s === o.payment_status ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn sm" id="setPay">Update</button></div></div>` : '';
    const track = can('orders:manage') ? `<div class="form-row"><label>Tracking</label><div class="btn-row"><input id="courier" value="${esc(o.courier || '')}" placeholder="courier" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><input id="tracking" value="${esc(o.tracking || '')}" placeholder="tracking #" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><button class="btn sm" id="setTrack">Save</button></div></div>` : '';
    modal({
      title: 'Order ' + o.order_number, wide: true,
      body: `<div class="detail-grid"><div><div class="k">Customer</div><div class="v">${esc(o.customer_name)}</div></div><div><div class="k">Phone</div><div class="v">${esc(o.phone)}</div></div><div><div class="k">City</div><div class="v">${esc(o.city)} ${esc(o.postal)}</div></div><div><div class="k">Payment</div><div class="v">${badge(o.payment_method)} / ${badge(o.payment_status)}</div></div><div><div class="k">Subtotal</div><div class="v">${money(o.subtotal)}</div></div><div><div class="k">Discount</div><div class="v">${money(o.discount)}</div></div><div><div class="k">Shipping</div><div class="v">${money(o.shipping)}</div></div><div><div class="k">Total</div><div class="v">${money(o.total)}</div></div></div>
      <div class="panel" style="padding:14px"><h3 style="font-size:16px">Items</h3>${table(['Product', 'Size', 'Qty', 'Line'], items)}</div>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:16px"><div><h3 style="font-size:16px">Status history</h3>${hist}</div><div><h3 style="font-size:16px">Notes</h3>${(o.notes || []).map(n => `<div style="padding:6px 0;border-bottom:1px solid var(--line);font-size:13px"><span class="muted-note">${fmt(n.created_at)}</span> ${n.internal ? '<span class="badge draft">internal</span>' : ''} ${esc(n.body)}</div>`).join('') || '<div class="muted-note">None.</div>'}</div></div>
      ${statusSel}${paySel}${track}${noteForm}`,
      foot: '<button class="btn" data-c>Close</button>',
      onMount: (ov, close) => {
        ov.querySelector('[data-c]').onclick = close;
        const sv = ov.querySelector('#setStatus'); if (sv) sv.onclick = async () => { await api('/orders/' + id + '/status', { method: 'POST', body: { status: ov.querySelector('#newStatus').value, note: ov.querySelector('#statusNote').value } }); toast('Status updated'); close(); openOrder(id); };
        const pv = ov.querySelector('#setPay'); if (pv) pv.onclick = async () => { await api('/orders/' + id + '/payment', { method: 'POST', body: { payment_status: ov.querySelector('#newPay').value } }); toast('Payment updated'); close(); openOrder(id); };
        const tr = ov.querySelector('#setTrack'); if (tr) tr.onclick = async () => { await api('/orders/' + id + '/tracking', { method: 'POST', body: { courier: ov.querySelector('#courier').value, tracking: ov.querySelector('#tracking').value } }); toast('Tracking saved'); close(); openOrder(id); };
        const an = ov.querySelector('#addNote'); if (an) an.onclick = async () => { await api('/orders/' + id + '/note', { method: 'POST', body: { body: ov.querySelector('#noteBody').value, internal: ov.querySelector('#noteInternal').checked } }); toast('Note added'); close(); openOrder(id); };
      }
    });
  }

  /* ============================ PRODUCTS ============================ */
  async function viewProducts(root) {
    const collections = await api('/collections').catch(() => ({ collections: [] }));
    window.__colls = collections.collections;
    const d = await api('/products');
    root.innerHTML = `<div class="filters"><button class="btn gold" id="addProd" ${can('products:manage') ? '' : 'disabled'}>+ New product</button></div>` +
      table(['', 'Name', 'Family', 'Price', 'Stock', 'Status', ''], d.products.map(p => {
        const price = `<span class="code">${money(p.price_from || 0)}</span>`;
        const img = p.image ? `<img class="thumb" src="${esc(p.image)}" onerror="this.style.opacity=.2">` : '<div class="thumb"></div>';
        const acts = [];
        if (can('products:manage')) { acts.push(`<button class="btn sm" data-edit="${p.id}">Edit</button>`); acts.push(`<button class="btn sm" data-dup="${p.id}">Duplicate</button>`); acts.push(`<button class="btn sm danger" data-del="${p.id}">Delete</button>`); }
        else acts.push('<span class="muted-note">read-only</span>');
        return `<tr><td>${img}</td><td>${esc(p.name)}<div class="muted-note">${esc(p.slug)}</div></td><td>${esc(p.family)}</td><td>${price}</td><td>${p.stock || 0}</td><td>${badge(p.status)}</td><td><div class="row-actions">${acts.join('')}</div></td></tr>`;
      }).join(''));
    $('#addProd').onclick = () => productModal(null);
    $$('[data-edit]', root).forEach(b => b.onclick = () => productModal(b.dataset.edit));
    $$('[data-dup]', root).forEach(b => b.onclick = async () => { if (!confirm('Duplicate this product?')) return; await api('/products/' + b.dataset.dup + '/duplicate', { method: 'POST' }); toast('Duplicated'); route(); });
    $$('[data-del]', root).forEach(b => b.onclick = async () => { if (!(await confirmDialog('Delete this product permanently?', { danger: true }))) return; await api('/products/' + b.dataset.del, { method: 'DELETE' }); toast('Deleted'); route(); });
  }
  async function productModal(id) {
    let p = { status: 'active', featured: 0, family: 'Woody', gender: 'unisex' };
    let sizes = [], images = [];
    if (id) { const d = await api('/products/' + id); p = d.product; sizes = p.sizes || []; images = p.images || []; }
    const colls = window.__colls || [];
    const fields = [
      { name: 'name', label: 'Name', required: true }, { name: 'slug', label: 'Slug', hint: 'auto from name if empty' },
      { name: 'brand', label: 'Brand' }, { name: 'family', label: 'Family', type: 'select', options: ['Woody', 'Floral', 'Fresh', 'Warm', 'Oriental'].map(f => ({ value: f, label: f })) },
      { name: 'gender', label: 'Gender', type: 'select', options: ['unisex', 'male', 'female'].map(f => ({ value: f, label: f })) },
      { name: 'status', label: 'Status', type: 'select', options: ['active', 'draft'].map(f => ({ value: f, label: f })) },
      { name: 'featured', label: 'Featured', type: 'checkbox' },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'notes_top', label: 'Top notes' }, { name: 'notes_middle', label: 'Heart notes' }, { name: 'notes_base', label: 'Base notes' },
      { name: 'longevity', label: 'Longevity' }, { name: 'projection', label: 'Projection' }
    ];
    const m = modal({
      title: id ? 'Edit product' : 'New product', wide: true,
      body: `<div id="pf"></div>
        <h3 style="font-size:16px;margin:16px 0 8px">Sizes / variants</h3>
        <div id="szList"></div><button class="btn sm" id="addSz" type="button">+ Add size</button>
        <h3 style="font-size:16px;margin:16px 0 8px">Images</h3>
        <div id="imgList"></div><div class="btn-row" style="margin-top:8px"><input id="imgUrl" placeholder="image URL" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px;flex:1"><button class="btn sm" id="addImg" type="button">Add URL</button><label class="btn sm">Upload<input id="imgFile" type="file" accept="image/*" hidden></label></div>
        <h3 style="font-size:16px;margin:16px 0 8px">Collections</h3><div id="collList">${colls.map(c => `<label style="margin-right:14px;font-size:13px"><input type="checkbox" value="${c.id}" ${((p.collections || []).includes(c.id)) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>`,
      foot: '<button class="btn" data-c>Cancel</button><button class="btn gold" data-s>Save</button>',
      onMount: (ov, close) => {
        ov.querySelector('#pf').innerHTML = fields.map(f => {
          let c; const v = p[f.name];
          if (f.type === 'select') c = `<select name="${f.name}">${f.options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
          else if (f.type === 'textarea') c = `<textarea name="${f.name}">${esc(v || '')}</textarea>`;
          else if (f.type === 'checkbox') c = `<input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}>`;
          else c = `<input name="${f.name}" value="${esc(v || '')}">`;
          return `<div class="form-row"><label>${esc(f.label)}${f.hint ? ` <span class="hint">${esc(f.hint)}</span>` : ''}</label>${c}</div>`;
        }).join('');
        const szHtml = (s) => `<div class="two-col" data-sz style="align-items:end;margin-bottom:8px"><input placeholder="ml" value="${s.size_ml || ''}" data-k="size_ml" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><input placeholder="price" value="${s.price || ''}" data-k="price" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><input placeholder="sale" value="${s.sale_price ?? ''}" data-k="sale_price" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><input placeholder="stock" value="${s.stock || 0}" data-k="stock" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><input placeholder="low@" value="${s.low_stock_threshold || 5}" data-k="low_stock_threshold" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><button class="btn sm danger" data-rm type="button">×</button></div>`;
        const szBox = ov.querySelector('#szList');
        const renderSz = () => { szBox.innerHTML = sizes.map((s, i) => szHtml(s).replace('<div class="two-col" data-sz', `<div class="two-col" data-sz data-i="${i}"`)); bindSz(); };
        const bindSz = () => { $$('[data-sz]', szBox).forEach(row => { const i = +row.dataset.i; row.querySelector('[data-rm]').onclick = () => { if (sizes[i].id) sizes[i]._del = true; sizes.splice(i, 1); renderSz(); }; $$('[data-k]', row).forEach(inp => inp.oninput = () => sizes[i][inp.dataset.k] = inp.value); }); };
        ov.querySelector('#addSz').onclick = () => { sizes.push({ size_ml: '', price: '', sale_price: '', stock: 0, low_stock_threshold: 5 }); renderSz(); };
        renderSz();
        const imgBox = ov.querySelector('#imgList');
        const renderImg = () => { imgBox.innerHTML = images.map((im, i) => `<div style="display:flex;gap:8px;align-items:center;padding:5px 0"><img src="${esc(im.url)}" style="width:34px;height:44px;object-fit:cover;border-radius:5px"><span class="code">${esc(im.url)}</span><button class="btn sm danger" data-i="${i}" type="button">×</button></div>`).join('') || '<div class="muted-note">No images.</div>'; $$('[data-i]', imgBox).forEach(b => b.onclick = () => { images.splice(+b.dataset.i, 1); renderImg(); }); };
        renderImg();
        ov.querySelector('#addImg').onclick = () => { const u = ov.querySelector('#imgUrl').value.trim(); if (u) { images.push({ url: u, is_primary: images.length === 0 }); renderImg(); ov.querySelector('#imgUrl').value = ''; } };
        ov.querySelector('#imgFile').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const u = await uploadFile(f); images.push({ url: u, is_primary: images.length === 0 }); renderImg(); toast('Uploaded'); } catch (err) { toast(err.message, 'error'); } };
        ov.querySelector('[data-c]').onclick = close;
        ov.querySelector('[data-s]').onclick = async () => {
          const fd = {}; fields.forEach(f => { const el = ov.querySelector(`#pf [name="${f.name}"]`); fd[f.name] = f.type === 'checkbox' ? (el.checked ? 1 : 0) : el.value; });
          fd.collections = $$('#collList input:checked', ov).map(c => +c.value);
          fd.sizes = sizes.filter(s => !s._del).map(s => ({ id: s.id, size_ml: s.size_ml, price: s.price, sale_price: s.sale_price === '' ? null : s.sale_price, stock: s.stock, low_stock_threshold: s.low_stock_threshold }));
          fd.images = images.map((im, i) => ({ url: im.url, is_primary: i === 0 ? 1 : (im.is_primary ? 1 : 0) }));
          try {
            if (id) { await api('/products/' + id, { method: 'PUT', body: fd }); }
            else { const r = await api('/products', { method: 'POST', body: fd }); id = r.product.id; }
            // reconcile sizes
            for (const s of fd.sizes) { if (s.id) await api('/sizes/' + s.id, { method: 'PUT', body: s }); else if (id) await api('/products/' + id + '/sizes', { method: 'POST', body: s }); }
            for (const s of sizes.filter(x => x._del && x.id)) await api('/sizes/' + s.id, { method: 'DELETE' });
            // images
            const existing = (await api('/products/' + id)).product.images || [];
            const keep = fd.images.map(i => i.url);
            for (const im of existing) if (!keep.includes(im.url)) await api('/images/' + im.id, { method: 'DELETE' });
            for (const im of fd.images) if (!existing.some(e => e.url === im.url)) await api('/products/' + id + '/images', { method: 'POST', body: im });
            toast('Saved'); close(); route();
          } catch (e) { toast(e.message, 'error'); }
        };
      }
    });
  }

  /* ============================ INVENTORY ============================ */
  async function viewInventory(root) {
    const d = await api('/inventory');
    root.innerHTML = `<div id="invList">${table(['Product', 'SKU', 'Size', 'Stock', 'Low @', 'Status', ''], d.inventory.map(s => {
      const low = s.stock <= s.low_stock_threshold;
      const acts = can('inventory:manage') ? `<button class="btn sm" data-adj="${s.id}" data-stock="${s.stock}">Adjust</button>` : '';
      return `<tr><td>${esc(s.name)}</td><td class="code">${esc(s.sku)}</td><td>${s.size_ml}ml</td><td style="${low ? 'color:var(--red)' : ''}">${s.stock}</td><td>${s.low_stock_threshold}</td><td>${badge(s.status)}</td><td>${acts}</td></tr>`;
    }).join(''))}</div>
    <div class="panel" style="margin-top:20px"><h3>Recent movements</h3><div id="mvList"><div class="card skel" style="height:80px"></div></div></div>`;
    const mv = await api('/inventory/movements');
    $('#mvList').innerHTML = table(['Date', 'SKU', 'Type', 'Qty', 'Balance', 'Reason'], mv.movements.map(m => `<tr><td class="muted-note">${fmt(m.created_at)}</td><td class="code">${esc(m.sku)}</td><td>${badge(m.type)}</td><td>${m.qty > 0 ? '+' : ''}${m.qty}</td><td>${m.balance}</td><td>${esc(m.reason || '')}</td></tr>`).join(''));
    $$('[data-adj]', root).forEach(b => b.onclick = () => {
      formModal('Adjust stock', [
        { name: 'delta', label: 'Change (+restock / -adjust)', required: true },
        { name: 'reason', label: 'Reason' }
      ], {}, { submitLabel: 'Apply', onSubmit: async (fd) => { await api('/inventory/adjust', { method: 'POST', body: { sizeId: +b.dataset.id, qty: +fd.delta, reason: fd.reason } }); toast('Stock adjusted'); route(); } });
    });
  }

  /* ============================ COLLECTIONS ============================ */
  async function viewCollections(root) {
    const d = await api('/collections');
    root.innerHTML = `<div class="filters"><button class="btn gold" id="addC" ${can('collections:manage') ? '' : 'disabled'}>+ New collection</button></div>` +
      table(['Name', 'Slug', 'Visible', 'Sort', ''], d.collections.map(c => `<tr><td>${esc(c.name)}</td><td class="code">${esc(c.slug)}</td><td>${c.visible ? badge('active') : badge('draft')}</td><td>${c.sort_order}</td><td>${can('collections:manage') ? `<div class="row-actions"><button class="btn sm" data-e="${c.id}">Edit</button><button class="btn sm danger" data-d="${c.id}">Del</button></div>` : ''}</td></tr>`).join(''));
    $('#addC').onclick = () => collModal(null);
    $$('[data-e]', root).forEach(b => b.onclick = () => collModal(b.dataset.e));
    $$('[data-d]', root).forEach(b => b.onclick = async () => { if (!(await confirmDialog('Delete collection?', { danger: true }))) return; await api('/collections/' + b.dataset.d, { method: 'DELETE' }); toast('Deleted'); route(); });
  }
  async function collModal(id) {
    let c = { visible: 1, sort_order: 0 }; if (id) { const d = await api('/collections'); c = d.collections.find(x => x.id == id) || c; }
    formModal(id ? 'Edit collection' : 'New collection', [
      { name: 'name', label: 'Name', required: true }, { name: 'slug', label: 'Slug' },
      { name: 'description', label: 'Description', type: 'textarea' }, { name: 'image', label: 'Image URL' },
      { name: 'sort_order', label: 'Sort order' }, { name: 'visible', label: 'Visible', type: 'checkbox' }
    ], c, { onSubmit: async (fd) => { if (id) await api('/collections/' + id, { method: 'PUT', body: fd }); else await api('/collections', { method: 'POST', body: fd }); toast('Saved'); route(); } });
  }

  /* ============================ CATEGORIES ============================ */
  async function viewCategories(root) {
    const d = await api('/categories');
    root.innerHTML = `<div class="filters"><button class="btn gold" id="addCat" ${can('categories:manage') ? '' : 'disabled'}>+ New category</button></div>` +
      table(['Name', 'Slug', 'Parent', ''], d.categories.map(c => `<tr><td>${esc(c.name)}</td><td class="code">${esc(c.slug)}</td><td>${c.parent_id || '—'}</td><td>${can('categories:manage') ? `<div class="row-actions"><button class="btn sm" data-e="${c.id}">Edit</button><button class="btn sm danger" data-d="${c.id}">Del</button></div>` : ''}</td></tr>`).join(''));
    $('#addCat').onclick = () => catModal(null);
    $$('[data-e]', root).forEach(b => b.onclick = () => catModal(b.dataset.e));
    $$('[data-d]', root).forEach(b => b.onclick = async () => { if (!(await confirmDialog('Delete category?', { danger: true }))) return; await api('/categories/' + b.dataset.d, { method: 'DELETE' }); toast('Deleted'); route(); });
  }
  async function catModal(id) {
    let c = {}; if (id) { const d = await api('/categories'); c = d.categories.find(x => x.id == id) || c; }
    formModal(id ? 'Edit category' : 'New category', [
      { name: 'name', label: 'Name', required: true }, { name: 'slug', label: 'Slug' },
      { name: 'description', label: 'Description', type: 'textarea' }
    ], c, { onSubmit: async (fd) => { if (id) await api('/categories/' + id, { method: 'PUT', body: fd }); else await api('/categories', { method: 'POST', body: fd }); toast('Saved'); route(); } });
  }

  /* ============================ CUSTOMERS ============================ */
  const SEG = { new: 'new', returning: 'returning', high_value: 'high_value', inactive: 'inactive' };
  async function viewCustomers(root) {
    root.innerHTML = `<div class="filters"><select id="cSeg"><option value="">All segments</option>${Object.keys(SEG).map(s => `<option value="${s}">${s}</option>`).join('')}</select><input id="cSearch" placeholder="search name/email/phone"><button class="btn gold" id="addCust" ${can('customers:manage') ? '' : 'disabled'}>+ New</button></div><div id="cList"></div>`;
    const reload = async () => {
      const seg = $('#cSeg').value, q = $('#cSearch').value.trim();
      let u = '/customers'; if (seg) u += '?segment=' + seg; if (q) u += (seg ? '&' : '?') + 'search=' + encodeURIComponent(q);
      const d = await api(u);
      $('#cList').innerHTML = table(['Name', 'Email', 'Phone', 'Orders', 'Spent', 'Segment', ''], d.customers.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.email || '—')}</td><td>${esc(c.phone || '—')}</td><td>${c.orders_count || 0}</td><td>${money(c.total_spent || 0)}</td><td><span class="seg">${esc(c.segment)}</span></td><td><button class="btn sm" data-v="${c.id}">View</button>${can('customers:manage') ? `<button class="btn sm" data-e="${c.id}">Edit</button>` : ''}</td></tr>`).join(''));
      $$('[data-v]', $('#cList')).forEach(b => b.onclick = () => openCustomer(b.dataset.v));
      $$('[data-e]', $('#cList')).forEach(b => b.onclick = () => custModal(b.dataset.e));
    };
    $('#cSeg').onchange = reload; let t; $('#cSearch').oninput = () => { clearTimeout(t); t = setTimeout(reload, 350); };
    $('#addCust').onclick = () => custModal(null);
    await reload();
  }
  async function openCustomer(id) {
    const d = await api('/customers/' + id); const c = d.customer;
    modal({ title: c.name, wide: true, body: `<div class="detail-grid"><div><div class="k">Email</div><div class="v">${esc(c.email || '—')}</div></div><div><div class="k">Phone</div><div class="v">${esc(c.phone || '—')}</div></div><div><div class="k">Orders</div><div class="v">${c.orders_count}</div></div><div><div class="k">Spent</div><div class="v">${money(c.total_spent)}</div></div><div><div class="k">Segment</div><div class="v"><span class="seg">${esc(c.segment)}</span></div><div><div class="k">Status</div><div class="v">${badge(c.status)}</div></div></div><h3 style="font-size:16px;margin:10px 0">Orders</h3>${c.orders.length ? table(['#', 'Status', 'Total', 'Date'], c.orders.map(o => `<tr><td class="code">${esc(o.order_number)}</td><td>${badge(o.status)}</td><td>${money(o.total)}</td><td class="muted-note">${fmt(o.created_at)}</td></tr>`)) : '<div class="muted-note">No orders.</div>'}`, foot: '<button class="btn" data-c>Close</button>', onMount: (ov, close) => ov.querySelector('[data-c]').onclick = close });
  }
  async function custModal(id) {
    let c = { status: 'active' }; if (id) { const d = await api('/customers/' + id); c = d.customer; }
    formModal(id ? 'Edit customer' : 'New customer', [
      { name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email' }, { name: 'phone', label: 'Phone' },
      { name: 'status', label: 'Status', type: 'select', options: ['active', 'inactive'].map(s => ({ value: s, label: s })) },
      { name: 'notes', label: 'Notes', type: 'textarea' }, { name: 'address', label: 'Address (creates home address)' }, { name: 'city', label: 'City' }, { name: 'postal', label: 'Postal' }
    ], c, { onSubmit: async (fd) => { if (id) await api('/customers/' + id, { method: 'PUT', body: fd }); else await api('/customers', { method: 'POST', body: fd }); toast('Saved'); route(); } });
  }

  /* ============================ DISCOUNTS ============================ */
  async function viewDiscounts(root) {
    const d = await api('/discounts');
    root.innerHTML = `<div class="filters"><button class="btn gold" id="addD" ${can('discounts:manage') ? '' : 'disabled'}>+ New discount</button></div>` +
      table(['Code', 'Type', 'Value', 'Min order', 'Uses', 'Active', ''], d.discounts.map(x => `<tr><td class="code">${esc(x.code)}</td><td>${esc(x.type)}</td><td>${x.type === 'percent' ? x.value + '%' : money(x.value)}</td><td>${money(x.min_order || 0)}</td><td>${x.used || 0}${x.max_uses ? '/' + x.max_uses : ''}</td><td>${x.active ? badge('active') : badge('draft')}</td><td>${can('discounts:manage') ? `<div class="row-actions"><button class="btn sm" data-e="${x.id}">Edit</button><button class="btn sm danger" data-d="${x.id}">Del</button></div>` : ''}</td></tr>`).join(''));
    $('#addD').onclick = () => discModal(null);
    $$('[data-e]', root).forEach(b => b.onclick = () => discModal(b.dataset.e));
    $$('[data-d]', root).forEach(b => b.onclick = async () => { if (!(await confirmDialog('Delete discount?', { danger: true }))) return; await api('/discounts/' + b.dataset.d, { method: 'DELETE' }); toast('Deleted'); route(); });
  }
  async function discModal(id) {
    let x = { type: 'percent', active: 1, free_shipping: 0 }; if (id) { const d = await api('/discounts'); x = d.discounts.find(z => z.id == id) || x; }
    formModal(id ? 'Edit discount' : 'New discount', [
      { name: 'code', label: 'Code', required: true }, { name: 'type', label: 'Type', type: 'select', options: [{ value: 'percent', label: 'Percent %' }, { value: 'fixed', label: 'Fixed amount' }, { value: 'free_shipping', label: 'Free shipping' }] },
      { name: 'value', label: 'Value (for percent/fixed)' }, { name: 'min_order', label: 'Min order' }, { name: 'max_uses', label: 'Max uses (blank = unlimited)' },
      { name: 'active', label: 'Active', type: 'checkbox' }, { name: 'free_shipping', label: 'Free shipping', type: 'checkbox' }, { name: 'expires_at', label: 'Expires (date, blank = never)' }
    ], x, { onSubmit: async (fd) => { if (id) await api('/discounts/' + id, { method: 'PUT', body: fd }); else await api('/discounts', { method: 'POST', body: fd }); toast('Saved'); route(); } });
  }

  /* ============================ NEWSLETTER ============================ */
  async function viewNewsletter(root) {
    const d = await api('/newsletter');
    root.innerHTML = `<div class="panel"><div class="ph"><h3>Subscribers</h3><div class="muted-note">${d.active} active / ${d.count} total</div></div>${table(['Email', 'Status', 'Date', ''], d.subscribers.map(s => `<tr><td>${esc(s.email)}</td><td>${badge(s.status)}</td><td class="muted-note">${fmt(s.created_at)}</td><td>${can('newsletter:manage') && s.status === 'subscribed' ? `<button class="btn sm danger" data-u="${s.id}">Unsub</button>` : ''}</td></tr>`).join(''))}</div>`;
    $$('[data-u]', root).forEach(b => b.onclick = async () => { await api('/newsletter/' + b.dataset.u + '/unsubscribe', { method: 'POST' }); toast('Unsubscribed'); route(); });
  }

  /* ============================ BANNERS ============================ */
  async function viewBanners(root) {
    const d = await api('/banners');
    root.innerHTML = `<div class="filters"><button class="btn gold" id="addB" ${can('cms:manage') ? '' : 'disabled'}>+ New banner</button></div>` +
      table(['Title', 'Placement', 'Active', 'Sort', ''], d.banners.map(b => `<tr><td>${esc(b.title)}</td><td>${esc(b.placement)}</td><td>${b.active ? badge('active') : badge('draft')}</td><td>${b.sort_order}</td><td>${can('cms:manage') ? `<div class="row-actions"><button class="btn sm" data-e="${b.id}">Edit</button><button class="btn sm danger" data-d="${b.id}">Del</button></div>` : ''}</td></tr>`).join(''));
    $('#addB').onclick = () => bannerModal(null);
    $$('[data-e]', root).forEach(b => b.onclick = () => bannerModal(b.dataset.e));
    $$('[data-d]', root).forEach(b => b.onclick = async () => { if (!(await confirmDialog('Delete banner?', { danger: true }))) return; await api('/banners/' + b.dataset.d, { method: 'DELETE' }); toast('Deleted'); route(); });
  }
  async function bannerModal(id) {
    let b = { placement: 'homepage', active: 1, sort_order: 0 }; if (id) { const d = await api('/banners'); b = d.banners.find(x => x.id == id) || b; }
    formModal(id ? 'Edit banner' : 'New banner', [
      { name: 'title', label: 'Title', required: true }, { name: 'subtitle', label: 'Subtitle' }, { name: 'cta', label: 'CTA text' }, { name: 'cta_url', label: 'CTA URL' },
      { name: 'image', label: 'Image URL' }, { name: 'placement', label: 'Placement' }, { name: 'sort_order', label: 'Sort order' }, { name: 'active', label: 'Active', type: 'checkbox' }
    ], b, { onSubmit: async (fd) => { if (id) await api('/banners/' + id, { method: 'PUT', body: fd }); else await api('/banners', { method: 'POST', body: fd }); toast('Saved'); route(); } });
  }

  /* ============================ REVIEWS ============================ */
  async function viewReviews(root) {
    root.innerHTML = `<div class="filters"><select id="rStat"><option value="">All</option><option value="pending">pending</option><option value="approved">approved</option><option value="rejected">rejected</option></select></div><div id="rList"></div>`;
    const reload = async () => { const s = $('#rStat').value; const d = await api('/reviews' + (s ? '?status=' + s : '')); $('#rList').innerHTML = table(['Product', 'Rating', 'Title', 'Body', 'Status', ''], d.reviews.map(r => `<tr><td>${esc(r.product)}</td><td>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</td><td>${esc(r.title || '')}</td><td style="max-width:280px">${esc((r.body || '').slice(0, 90))}</td><td>${badge(r.status)}</td><td><div class="row-actions">${can('reviews:manage') ? `<button class="btn sm" data-app="${r.id}">Approve</button><button class="btn sm" data-rej="${r.id}">Reject</button><button class="btn sm" data-feat="${r.id}">${r.featured ? 'Unfeature' : 'Feature'}</button>` : ''}</div></td></tr>`).join('')); bind(); };
    function bind() { $$('[data-app]', root).forEach(b => b.onclick = async () => { await api('/reviews/' + b.dataset.app + '/moderate', { method: 'POST', body: { action: 'approve' } }); reload(); }); $$('[data-rej]', root).forEach(b => b.onclick = async () => { await api('/reviews/' + b.dataset.rej + '/moderate', { method: 'POST', body: { action: 'reject' } }); reload(); }); $$('[data-feat]', root).forEach(b => b.onclick = async () => { await api('/reviews/' + b.dataset.feat + '/moderate', { method: 'POST', body: { action: 'feature' } }); reload(); }); }
    $('#rStat').onchange = reload; await reload();
  }

  /* ============================ CMS ============================ */
  async function viewCms(root) {
    const d = await api('/cms');
    const cms = d.cms || {};
    root.innerHTML = `<form id="cmsForm"><div class="panel"><h3>Store content</h3>
      <div class="form-row"><label>Story / About</label><textarea name="story">${esc(cms.story || '')}</textarea></div>
      <div class="form-row"><label>Home hero headline</label><input name="hero_headline" value="${esc(cms.hero_headline || '')}"></div>
      <div class="form-row"><label>Home hero subtext</label><input name="hero_subtext" value="${esc(cms.hero_subtext || '')}"></div>
      <div class="form-row"><label>Footer text</label><input name="footer_text" value="${esc(cms.footer_text || '')}"></div>
      <button class="btn gold" type="submit">Save content</button></div></form>`;
    $('#cmsForm').onsubmit = async (e) => { e.preventDefault(); const fd = {}; $$('#cmsForm [name]').forEach(el => fd[el.name] = el.value); await api('/cms', { method: 'PUT', body: fd }); toast('CMS saved'); };
  }

  /* ============================ SHIPPING ============================ */
  async function viewShipping(root) {
    const d = await api('/shipping');
    const zones = d.zones || [];
    root.innerHTML = `<form id="shipForm"><div class="panel"><h3>Shipping</h3>
      <div class="two-col"><div class="form-row"><label>Free shipping threshold (PKR)</label><input name="free_shipping_threshold" type="number" value="${esc(d.free_shipping_threshold ?? 15000)}"></div><div class="form-row"><label>Flat shipping (PKR)</label><input name="flat_shipping" type="number" value="${esc(d.flat_shipping ?? 250)}"></div></div>
      <h3 style="font-size:16px;margin:14px 0 8px">City zones</h3><div id="zones"></div><button class="btn sm" id="addZone" type="button">+ Add zone</button>
      <button class="btn gold" type="submit" style="margin-top:14px">Save shipping</button></div></form>`;
    const zb = $('#zones');
    const render = () => { zb.innerHTML = zones.map((z, i) => `<div class="two-col" data-z style="align-items:end;margin-bottom:8px"><input placeholder="city" value="${esc(z.city)}" data-k="city" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><input placeholder="rate" value="${esc(z.rate)}" data-k="rate" style="background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:8px;border-radius:8px"><button class="btn sm danger" data-i="${i}" type="button">×</button></div>`).join(''); $$('[data-z]', zb).forEach(r => { const i = +r.dataset.z; if (isNaN(i)) return; $$('[data-k]', r).forEach(inp => inp.oninput = () => zones[i][inp.dataset.k] = inp.value); }); $$('[data-i]', zb).forEach(b => b.onclick = () => { zones.splice(+b.dataset.i, 1); render(); }); };
    $('#addZone').onclick = () => { zones.push({ city: '', rate: 250 }); render(); }; render();
    $('#shipForm').onsubmit = async (e) => { e.preventDefault(); const fd = { zones, free_shipping_threshold: +$('[name=free_shipping_threshold]').value, flat_shipping: +$('[name=flat_shipping]').value }; await api('/shipping', { method: 'PUT', body: fd }); toast('Shipping saved'); };
  }

  /* ============================ ADMINS & ROLES ============================ */
  async function viewAdmins(root) {
    const [u, r] = await Promise.all([api('/users'), api('/roles')]);
    root.innerHTML = `<div class="filters"><button class="btn gold" id="addU" ${can('admins:manage') ? '' : 'disabled'}>+ New admin user</button></div>
      <div class="panel"><h3>Admin users</h3>${table(['Name', 'Email', 'Role', 'Status', 'Last login', ''], u.users.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.email)}</td><td>${esc(x.role)}</td><td>${badge(x.status)}</td><td class="muted-note">${fmt(x.last_login_at)}</td><td>${can('admins:manage') ? `<div class="row-actions"><button class="btn sm" data-e="${x.id}">Edit</button><button class="btn sm danger" data-d="${x.id}">Del</button></div>` : ''}</td></tr>`).join(''))}</div>
      <div class="panel"><h3>Roles & permissions</h3>${r.roles.map(role => `<div style="margin-bottom:12px"><strong>${esc(role.name)}</strong> <span class="muted-note">(${esc(role.slug)})</span><div>${Object.keys(role.permissions || {}).filter(k => role.permissions[k]).map(k => `<span class="pill">${esc(k)}</span>`).join('')}</div></div>`).join('')}</div>`;
    $('#addU').onclick = () => userModal(null, r.roles);
    $$('[data-e]', root).forEach(b => b.onclick = () => userModal(b.dataset.e, r.roles));
    $$('[data-d]', root).forEach(b => b.onclick = async () => { if (!(await confirmDialog('Delete this admin user?', { danger: true }))) return; await api('/users/' + b.dataset.d, { method: 'DELETE' }); toast('Deleted'); route(); });
  }
  async function userModal(id, roles) {
    let u = { role_slug: 'viewer', status: 'active' }; if (id) { const d = await api('/users'); u = d.users.find(x => x.id == id) || u; }
    formModal(id ? 'Edit admin user' : 'New admin user', [
      { name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email', required: true },
      { name: 'phone', label: 'Phone' }, { name: 'password', label: id ? 'Password (leave blank to keep)' : 'Password', required: !id },
      { name: 'role_slug', label: 'Role', type: 'select', options: roles.map(r => ({ value: r.slug, label: r.name })) },
      { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'active' }, { value: 'disabled', label: 'disabled' }] }
    ], u, { submitLabel: id ? 'Update' : 'Create', onSubmit: async (fd) => { if (id) { delete fd.password; if (!fd.password) delete fd.password; await api('/users/' + id, { method: 'PUT', body: fd }); } else await api('/users', { method: 'POST', body: fd }); toast('Saved'); route(); } });
  }

  /* ============================ SETTINGS ============================ */
  async function viewSettings(root) {
    const d = await api('/settings'); const s = d.settings || {};
    root.innerHTML = `<form id="setForm"><div class="panel"><h3>Business settings</h3>
      <div class="two-col"><div class="form-row"><label>Store name</label><input name="store_name" value="${esc(s.store_name || '3MEEM')}"></div><div class="form-row"><label>Currency</label><input name="currency" value="${esc(s.currency || 'PKR')}"></div></div>
      <div class="two-col"><div class="form-row"><label>Currency symbol</label><input name="currency_symbol" value="${esc(s.currency_symbol || 'Rs')}"></div><div class="form-row"><label>Order prefix</label><input name="order_prefix" value="${esc(s.order_prefix || '3M')}"></div></div>
      <div class="form-row"><label>Contact email</label><input name="contact_email" value="${esc(s.contact_email || '')}"></div>
      <div class="form-row"><label>Contact phone</label><input name="contact_phone" value="${esc(s.contact_phone || '')}"></div>
      <div class="form-row"><label>Address</label><input name="address" value="${esc(s.address || '')}"></div>
      <div class="form-row"><label>Free shipping threshold (PKR)</label><input name="free_shipping_threshold" value="${esc(s.free_shipping_threshold ?? 15000)}"></div>
      <div class="form-row"><label>Flat shipping (PKR)</label><input name="flat_shipping" value="${esc(s.flat_shipping ?? 250)}"></div>
      <div class="form-row"><label>Bank transfer details</label><textarea name="bank_details">${esc(s.bank_details || '')}</textarea></div>
      <button class="btn gold" type="submit">Save settings</button></div></form>`;
    $('#setForm').onsubmit = async (e) => { e.preventDefault(); const fd = {}; $$('#setForm [name]').forEach(el => fd[el.name] = el.value); await api('/settings', { method: 'PUT', body: fd }); toast('Settings saved'); };
  }

  /* ============================ NOTIFICATIONS ============================ */
  async function viewNotifications(root) {
    const d = await api('/notifications');
    root.innerHTML = `<div class="btn-row" style="margin-bottom:12px"><button class="btn" id="readAll">Mark all read</button></div>` +
      (d.notifications.length ? d.notifications.map(n => `<div class="card" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;${n.read ? 'opacity:.55' : ''}"><div><div style="font-weight:500">${esc(n.title)}</div><div class="muted-note">${fmt(n.created_at)}</div></div>${n.read ? '' : '<button class="btn sm" data-r="' + n.id + '">Mark read</button>'}</div>`).join('') : '<div class="empty">No notifications.</div>');
    $('#readAll') && ($('#readAll').onclick = async () => { await api('/notifications/read-all', { method: 'POST' }); toast('All read'); route(); });
    $$('[data-r]', root).forEach(b => b.onclick = async () => { await api('/notifications/' + b.dataset.r + '/read', { method: 'POST' }); route(); });
  }

  /* ============================ AUDIT ============================ */
  async function viewAudit(root) {
    root.innerHTML = `<div class="filters"><input id="aSearch" placeholder="search action/entity"><button class="btn" id="aGo">Search</button></div><div id="aList"></div>`;
    const reload = async () => { const q = $('#aSearch').value.trim(); const d = await api('/audit' + (q ? '?search=' + encodeURIComponent(q) : '')); $('#aList').innerHTML = table(['Time', 'User', 'Action', 'Entity', 'Record', 'Details'], d.logs.map(l => `<tr><td class="muted-note">${fmt(l.created_at)}</td><td>${esc(l.user_name || 'system')}</td><td class="code">${esc(l.action)}</td><td>${esc(l.entity)}</td><td>${l.record_id ?? '—'}</td><td class="muted-note">${esc(l.details ? JSON.stringify(l.details).slice(0, 80) : '')}</td></tr>`).join('')); };
    $('#aGo').onclick = reload; await reload();
  }

  /* ============================ AUTH ============================ */
  function showLogin() {
    $('#app').hidden = true; $('#login').hidden = false;
    const f = $('#loginForm');
    f.onsubmit = async (e) => {
      e.preventDefault(); const btn = $('#loginBtn'); btn.disabled = true; $('#loginErr').textContent = '';
      try {
        await apiRaw('/login', { method: 'POST', body: { email: f.email.value.trim(), password: f.password.value } });
        const me = await api('/me'); state.user = me.user; state.perms = me.permissions || {};
        enterApp();
      } catch (err) { $('#loginErr').textContent = err.message; }
      finally { btn.disabled = false; }
    };
  }
  // raw call without csrf (login is unauthenticated)
  async function apiRaw(path, opts = {}) {
    const res = await fetch('/api/admin' + path, { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    let j = {}; try { j = await res.json(); } catch (e) {}
    if (!res.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + res.status));
    return j;
  }
  async function enterApp() {
    $('#login').hidden = true; $('#app').hidden = false;
    $('#whoName').textContent = state.user.name + ' · ' + state.user.role;
    $('#roleTag').textContent = state.user.role;
    renderNav();
    if (!location.hash) location.hash = '#/dashboard';
    route();
    // notifications dot
    try { const n = await api('/notifications'); const unread = n.notifications.filter(x => !x.read).length; $('#bellDot').hidden = unread === 0; } catch (e) {}
  }
  $('#logoutBtn').onclick = async () => { try { await apiRaw('/logout', { method: 'POST' }); } catch (e) {} location.reload(); };
  $('#bellBtn').onclick = () => location.hash = '#/notifications';

  // ---------- boot ----------
  (async function boot() {
    try {
      const me = await api('/me');
      state.user = me.user; state.perms = me.permissions || {};
      enterApp();
    } catch (e) { showLogin(); }
    window.addEventListener('hashchange', route);
  })();
})();
