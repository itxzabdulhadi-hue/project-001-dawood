// 3MEEM storefront API client + toast
(function () {
  const base = '';
  async function req(url, opts) {
    const r = await fetch(base + url, Object.assign({ credentials: 'same-origin' }, opts));
    let j = {};
    try { j = await r.json(); } catch (e) { j = {}; }
    if (!r.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }
  window.api = {
    get: (u) => req(u, { method: 'GET' }),
    post: (u, body) => req(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }),
    del: (u) => req(u, { method: 'DELETE' })
  };

  let toastEl;
  window.toast = function (msg, kind) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.style.background = kind === 'error' ? '#a23' : '#1c1a1f';
    toastEl.classList.add('show');
    clearTimeout(window.__t);
    window.__t = setTimeout(() => toastEl.classList.remove('show'), 2600);
  };
  window.money = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 });
  window.stars = (r) => '★★★★★'.slice(0, Math.round(r || 0)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(r || 0));
})();
