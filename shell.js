// Ikon garis, menu, dan pemilih jenis transaksi dari tombol +.
window.Icons = (() => {
  const P = {
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    add: 'M12 8v8M8 12h8M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
    budget: 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
    report: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    eyeOff: 'M3 3l18 18M10.5 5.1Q11.200 5 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.700M6.600 6.600A18 18 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4-.8',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.900 4.900l1.500 1.500M17.600 17.600l1.500 1.500M2 12h2M20 12h2M4.900 19.100l1.500-1.500M17.600 6.400l1.500-1.500',
    moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    paste: 'M9 4h6v3H9zM9 5H6v16h12V5h-3M9 12h6M9 16h4',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    funnel: 'M4 5h16l-6 7v6l-4 2v-8z',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
    gear: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
    history: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    assets: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12M17 13.5h.01',
    expense: 'M7 17L17 7M8 7h9v9', income: 'M17 7L7 17M16 17H7V8',
    save: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    transfer: 'M4 8h15l-4-4M20 16H5l4 4', adjust: 'M4 7h16M4 17h16M9 4v6M15 14v6'
  };
  const make = name => {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', P[name]); s.append(p); return s;
  };
  const label = (node, name, text) => { node.replaceChildren(make(name), ...(text ? [document.createTextNode(text)] : [])); };
  return { make, label };
})();

window.Shell = function (ctx) {
  const { $ } = ctx;
  [...$('nav').children].forEach(b => { const span = document.createElement('span'); span.textContent = b.textContent; b.replaceChildren(Icons.make(b.dataset.v), span); });
  Icons.label($('settingsBtn'), 'gear');
  Icons.label($('bellBtn'), 'bell');
  Icons.label($('timeBtn'), 'calendar');
  Icons.label($('rTimeBtn'), 'calendar');
  Icons.label($('shotBtn'), 'camera', 'Impor screenshot riwayat bank / e-wallet');
  Icons.label($('manageBtn'), 'gear', 'Kelola akun & kategori');
  const open = on => { $('chooser').classList.toggle('hide', !on); if (on) $('shotBtn').focus(); };
  Icons.label($('shotOpen'), 'camera');
  // Tombol + langsung membuka form Keluar; impor screenshot ada di dalam form
  $('fab').onclick = () => ctx.pick('expense');
  $('shotOpen').onclick = () => { $('formClose').click(); open(true); $('shotBtn').click(); };
  $('chooserClose').onclick = () => open(false);
  $('chooser').onclick = ev => { if (ev.target === $('chooser')) open(false); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') open(false); });

  // ---------- lembar: fokus pindah ke dalam, tetap di dalam, lalu kembali ke tombol asalnya
  const sheets = [...document.querySelectorAll('.sheet')], from = new Map(), shown = s => !s.classList.contains('hide');
  sheets.forEach(s => {
    const panel = s.firstElementChild; let was = shown(s); panel.tabIndex = -1;
    new MutationObserver(() => {
      const now = shown(s); if (now === was) return; was = now;
      if (now) { from.set(s, document.activeElement); if (!s.contains(document.activeElement)) panel.focus({ preventScroll: true }); return; }
      const f = from.get(s), a = document.activeElement;
      if (f && f.isConnected && f.offsetParent && (!a || a === document.body || s.contains(a))) f.focus({ preventScroll: true });
    }).observe(s, { attributes: true, attributeFilter: ['class'] });
  });
  const topSheet = () => sheets.filter(shown).pop();
  // Tombol kembali: lembar yang terbuka punya satu langkah riwayat sendiri, jadi "kembali" hanya menutup lembar itu
  let wait = 0;
  const guard = () => {
    const st = window.history.state || {}, on = sheets.some(shown);
    try { if (on && !st.sheet) window.history.pushState({ ...st, sheet: 1 }, ''); else if (!on && st.sheet) { window.skipPop = true; window.history.back(); } } catch (e) {}
  };
  sheets.forEach(s => new MutationObserver(() => { clearTimeout(wait); wait = setTimeout(guard, 0); }).observe(s, { attributes: true, attributeFilter: ['class'] }));
  const closeTop = () => { const s = topSheet(); if (!s) return false; const b = s.querySelector('[data-close],[id$="Close"]'); if (b) b.click(); return !!b; };
  document.addEventListener('keydown', ev => {
    const s = topSheet(); if (!s) return;
    if (ev.key === 'Escape' && s.id === 'syncSheet') return void closeTop();
    if (ev.key !== 'Tab') return;
    const list = [...s.querySelectorAll('button,input,select,a[href],summary,[tabindex="0"]')].filter(e => !e.disabled && e.offsetParent);
    if (!list.length) return;
    const a = document.activeElement, first = list[0], last = list[list.length - 1];
    if (ev.shiftKey ? a === first || !list.includes(a) : a === last) { ev.preventDefault(); (ev.shiftKey ? last : first).focus(); }
  });
  window.closeTopSheet = closeTop;
};
