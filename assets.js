// Menu Assets (diadaptasi dari Monio): kekayaan bersih = saldo akun + investasi.
window.Assets = function (ctx) {
  const { $, el, rp } = ctx;
  const KINDS = { stock: ['Saham', 'Jumlah lot (1 lot = 100 lembar)', 100, '📈'], fund: ['Reksa dana', 'Jumlah unit', 1, '🧺'], crypto: ['Kripto', 'Jumlah koin', 1, '🪙'], gold: ['Emas', 'Berat (gram)', 1, '🥇'], other: ['Lainnya', 'Jumlah', 1, '📦'] };
  // Koma selalu desimal; titik dianggap pemisah ribuan hanya bila polanya 1.000
  const num = text => {
    let s = String(text).trim().replace(/^rp/i, '').replace(/\s/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
  };
  const show = n => n.toLocaleString('id-ID', { maximumFractionDigits: 8 });
  const valueOf = (a, price) => Math.round(a.qty * KINDS[a.type][2] * price);
  const list = () => ctx.db().assets || [];
  const invested = () => list().reduce((x, a) => x + valueOf(a, a.price), 0);
  let editing = null;
  // Pilihan nama per jenis; aset yang sudah pernah dicatat muncul lebih dulu
  const CHOICES = {
    stock: 'BBCA Bank Central Asia|BBRI Bank Rakyat Indonesia|BMRI Bank Mandiri|BBNI Bank Negara Indonesia|BBTN Bank Tabungan Negara|BRIS Bank Syariah Indonesia|TLKM Telkom Indonesia|ASII Astra International|UNVR Unilever Indonesia|ICBP Indofood CBP|INDF Indofood|KLBF Kalbe Farma|GOTO GoTo|ANTM Aneka Tambang|PTBA Bukit Asam|PGAS Perusahaan Gas Negara|UNTR United Tractors|SMGR Semen Indonesia|CPIN Charoen Pokphand|MDKA Merdeka Copper Gold|AMRT Alfamart|EXCL XL Axiata|ISAT Indosat|JSMR Jasa Marga|SIDO Sido Muncul|MYOR Mayora|MEDC Medco Energi|AMMN Amman Mineral'.split('|').map(x => [x.slice(0, 4), x.slice(5)]),
    crypto: [['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['SOL', 'Solana'], ['BNB', 'BNB'], ['XRP', 'XRP'], ['USDT', 'Tether'], ['USDC', 'USD Coin'], ['ADA', 'Cardano'], ['DOGE', 'Dogecoin'], ['TON', 'Toncoin'], ['TRX', 'Tron']],
    gold: [['Antam'], ['UBS'], ['Galeri24'], ['Tabungan Emas Pegadaian'], ['Emas digital']],
    fund: [['Reksa Dana Pasar Uang'], ['Reksa Dana Pendapatan Tetap'], ['Reksa Dana Campuran'], ['Reksa Dana Saham'], ['Reksa Dana Indeks']],
    other: [['Deposito'], ['SBN Ritel (ORI/SR/ST)'], ['Obligasi'], ['P2P Lending'], ['Properti'], ['Kendaraan']]
  };
  function picks() {
    const type = $('assetType').value, typed = $('assetName').value.trim().toLowerCase();
    const mine = list().filter(a => a.type === type).map(a => [a.name]);
    const seen = new Set(), options = mine.concat(CHOICES[type]).filter(([v]) => !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
    const hit = options.filter(([v, n]) => (v + ' ' + (n || '')).toLowerCase().includes(typed) && v.toLowerCase() !== typed);
    $('assetPick').replaceChildren(...hit.map(([v, n]) => {
      const b = el('button', '', n ? `${v} · ${n}` : v); b.type = 'button'; b.dataset.v = v;
      b.onclick = () => { $('assetName').value = v; picks(); $('assetQty').focus(); };
      return b;
    }));
  }

  const gainText = (value, cost) => `${value >= cost ? '+' : '−'}${rp(Math.abs(value - cost))}${cost ? ` (${value >= cost ? '+' : '−'}${Math.abs((value - cost) / cost * 100).toFixed(1).replace('.', ',')}%)` : ''}`;

  function form(a) {
    editing = a || null;
    $('assetForm').classList.remove('hide'); $('assetAdd').classList.add('hide');
    $('assetForm').reset(); $('assetMsg').textContent = '';
    $('assetTitle').textContent = a ? 'Edit Asset' : 'Add Asset';
    $('assetDel').classList.toggle('hide', !a); $('assetDel').textContent = 'Hapus aset';
    if (a) { $('assetType').value = a.type; $('assetName').value = a.name; $('assetQty').value = show(a.qty); $('assetBuy').value = show(a.buy); $('assetPrice').value = show(a.price); }
    $('assetAuto').checked = a ? !!a.auto : true;
    labels(); picks(); $('assetForm').scrollIntoView({ block: 'nearest' });
  }
  const close = () => { editing = null; $('assetForm').classList.add('hide'); $('assetAdd').classList.remove('hide'); };
  function labels() {
    const k = $('assetType').value;
    $('assetQtyLabel').textContent = KINDS[k][1];
    $('assetBuyLabel').textContent = `Harga beli rata-rata per ${k === 'stock' ? 'lembar' : k === 'gold' ? 'gram' : 'unit'} (Rp)`;
    $('assetAutoWrap').classList.toggle('hide', !Prices.HINT[k]);
    $('assetAutoHint').textContent = Prices.HINT[k] || 'Jenis ini tidak punya sumber harga otomatis, isi harga secara manual.';
  }

  // Ambil harga pasar untuk aset otomatis; paling sering sekali per 5 menit kecuali diminta
  let busy = false;
  const stamp = v => { try { if (v === undefined) return Number(localStorage.getItem('bukukas-price-at')) || 0; localStorage.setItem('bukukas-price-at', v); } catch (e) {} return 0; };
  async function update(force) {
    const mine = list().filter(a => a.auto && Prices.HINT[a.type]);
    if (!mine.length) return void ($('priceMsg').textContent = force ? 'Belum ada aset dengan harga otomatis.' : '');
    if (busy || (!force && Date.now() - stamp() < 3e5)) return;
    busy = true; $('priceMsg').textContent = 'Mengambil harga pasar…';
    try {
      const { prices, problems } = await Prices.get(mine, { fetch: (...x) => window.fetch(...x), stocks: ctx.stockPrices });
      let done = 0;
      for (const a of mine) {
        const price = prices[a.id]; if (!price) continue;
        const now = list().find(x => x.id === a.id); if (!now) continue;
        done++;
        if (now.price !== price || now.updated !== ctx.today()) await ctx.store().saveRow('assets', { ...now, price, updated: ctx.today() });
      }
      if (done) { stamp(Date.now()); ctx.refresh(); }
      const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      $('priceMsg').textContent = [done ? `${done} harga diperbarui pukul ${time}.` : '', ...problems].filter(Boolean).join(' ');
    } catch (e) { $('priceMsg').textContent = 'Harga tidak bisa diambil: ' + e.message; }
    finally { busy = false; }
  }

  function render() {
    const db = ctx.db(), bal = Ledger.balances(db.accounts, db.transactions);
    const cash = Object.values(bal).reduce((a, b) => a + b, 0), inv = invested(), cost = list().reduce((x, a) => x + valueOf(a, a.buy), 0);
    const info = el('div', 'grid split');
    const stat = (n, v) => { const c = el('div'); c.append(el('div', 'mute', n), el('div', 'big', v)); return c; };
    info.append(stat('Saldo akun', rp(cash)), stat('Investasi', rp(inv)));
    const hero = [el('div', 'mute', 'Total net worth'), el('div', 'hero', rp(cash + inv)), info];
    if (list().length) hero.push(el('div', 'mute', `Untung/rugi investasi: ${gainText(inv, cost)}`));
    $('netWorth').replaceChildren(...hero);

    if (!list().length) { const held = [...new Set((db.goals || []).map(g => g.account_id))].reduce((x, id) => x + (bal[id] || 0), 0); info.replaceChildren(stat('Bebas dipakai', rp(cash - held)), stat('Disisihkan', rp(held))); }
    const parts = [['Akun', Math.max(cash, 0)], ...Object.entries(KINDS).map(([k, v]) => [v[0], list().filter(a => a.type === k).reduce((x, a) => x + valueOf(a, a.price), 0)])].filter(p => p[1] > 0);
    const sum = parts.reduce((a, p) => a + p[1], 0), color = i => i < 5 ? `var(--c${i + 1})` : 'var(--other)';
    $('allocWrap').classList.toggle('hide', parts.length < 2);
    if (sum) {
      Charts.donut($('allocDonut'), parts.map(([name, v], i) => ({ share: v / sum, color: color(i), label: `${name} ${rp(v)}`, name, value: Math.round(v / sum * 100) + '%' })), window.PRIVATE ? '•••' : 'Rp' + Charts.short(sum));
      $('allocList').replaceChildren(...parts.map(([name, v], i) => {
        const line = el('div', 'line'), left = el('div'), dot = el('span', 'dot'); dot.style.background = color(i); left.append(dot, name);
        line.append(left, el('div', 'num', `${rp(v)} · ${Math.round(v / sum * 100)}%`)); return line;
      }));
    }

    $('assetList').replaceChildren(...(list().length ? [...list()].sort((a, b) => valueOf(b, b.price) - valueOf(a, a.price)).map(a => {
      const [kind, , , icon] = KINDS[a.type], value = valueOf(a, a.price), paid = valueOf(a, a.buy);
      const row = el('button', 'card assetRow'), who = el('div', 'who'), left = el('div'), right = el('div', 'right');
      row.type = 'button'; row.onclick = () => form(a);
      left.append(el('div', '', a.name), el('div', 'mute', `${kind} · ${show(a.qty)}${a.type === 'stock' ? ' lot' : a.type === 'gold' ? ' g' : ''} · ${a.auto && Prices.HINT[a.type] ? 'otomatis' : 'harga'} ${new Date(a.updated + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}`));
      who.append(el('span', 'tile', icon), left);
      right.append(el('div', 'num', rp(value)), el('div', 'num small ' + (value >= paid ? 'in' : 'out'), gainText(value, paid)));
      row.append(who, right); return row;
    }) : [el('p', 'mute', 'Belum ada investasi. Tambahkan saham, reksa dana, kripto, atau emas.')]));

    // Ringkasan akun: saldo terbesar dulu, dengan arus periode ini
    const { start, end } = Ledger.periodRange(Ledger.periodOf(ctx.today(), ctx.cut()), ctx.cut());
    $('assetAccounts').replaceChildren(...[...db.accounts].sort((a, b) => bal[b.id] - bal[a.id]).map(a => {
      let inn = 0, out = 0;
      db.transactions.filter(t => t.date >= start && t.date <= end && t.type !== 'adjust').forEach(t => {
        if (t.type === 'transfer') { if (t.to_account_id === a.id) inn += t.amount; if (t.account_id === a.id) out += t.amount; return; }
        if (t.account_id !== a.id) return;
        const v = t.type === 'income' ? t.amount : -t.amount; if (v > 0) inn += v; else out -= v;
      });
      const row = el('button', 'card assetRow'), who = el('div', 'who'), left = el('div'), right = el('div', 'right'), flow = el('div', 'mute');
      row.type = 'button'; row.onclick = () => ctx.openAccount(a.id);
      flow.append(...(inn || out ? [inn ? el('span', 'in', 'Masuk ' + rp(inn)) : '', '', inn && out ? el('br') : '', out ? el('span', 'out', 'Keluar ' + rp(out)) : ''] : ['Belum bergerak periode ini']));
      left.append(el('div', '', a.name), flow); who.append(Brand.badge(a.name, true), left);
      right.append(el('div', 'num', rp(bal[a.id]))); row.append(who, right); return row;
    }));
  }

  $('assetType').replaceChildren(...Object.entries(KINDS).map(([k, v]) => new Option(v[0], k)));
  $('assetType').onchange = () => { labels(); picks(); };
  $('assetName').oninput = picks;
  $('assetAdd').onclick = () => form();
  $('assetCancel').onclick = close;
  $('assetForm').onsubmit = async ev => {
    ev.preventDefault();
    const name = $('assetName').value.trim().slice(0, 40), qty = num($('assetQty').value), buy = num($('assetBuy').value), typed = $('assetPrice').value.trim(), price = typed ? num(typed) : buy;
    if (!name) return void ($('assetMsg').textContent = 'Isi nama atau kode aset.');
    if (!qty) return void ($('assetMsg').textContent = 'Jumlah tidak valid. Contoh: 10 atau 0,005');
    if (!buy || !price) return void ($('assetMsg').textContent = 'Harga tidak valid. Contoh: 9.200 atau 1523,45');
    ctx.store().fresh(); const db = ctx.db(); db.assets = db.assets || [];
    // Tanggal harga hanya berubah bila harganya diubah
    const updated = editing && editing.price === price ? editing.updated : ctx.today();
    const auto = !!Prices.HINT[$('assetType').value] && $('assetAuto').checked;
    try { await ctx.store().saveRow('assets', { ...(editing ? { id: editing.id } : {}), type: $('assetType').value, name, qty, buy, price, updated, ...(auto ? { auto } : {}) }); close(); ctx.refresh(); if (auto) update(true); }
    catch (e) { $('assetMsg').textContent = 'Gagal menyimpan: ' + e.message; }
  };
  $('assetDel').onclick = async () => {
    if ($('assetDel').textContent === 'Hapus aset') return void ($('assetDel').textContent = 'Ketuk lagi untuk menghapus');
    await ctx.store().removeRow('assets', editing.id); close(); ctx.refresh();
  };
  $('priceBtn').onclick = () => update(true);
  return { render, close, auto: () => update(false) };
};
