// Patungan: pengeluaran hanya sebesar jatah sendiri. Bagian teman dicatat sebagai pindah uang antar akun, atau menunggu dibayar.
window.Split = function (ctx) {
  const { $, el, rp, today, dmy } = ctx;
  const nameOf = (list, id) => (list.find(x => x.id === id) || {}).name || '';
  const num = v => Ledger.parseAmount(String(v).trim());
  const button = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };
  const labeled = (text, node) => { const l = el('label', '', text); l.append(node); return l; };
  const accountSelect = (value, run) => { const s = el('select'); s.append(...ctx.db().accounts.map(a => new Option(a.name, a.id))); s.value = value; s.onchange = () => run(s.value); return s; };
  const accountField = (text, value, run) => ctx.pilih.account(labeled(text, accountSelect(value, run)).querySelector('select'), /^Kembalian/.test(text) ? 'Change Paid From' : 'Received In');
  let note = '', friends = [], draft = null, even = true, fromForm = false;

  // ---------- isi patungan
  const cash = () => (ctx.db().accounts.find(a => /^(cash|tunai)$/i.test(a.name)) || {}).id;
  const friend = () => ({ name: '', share: '', paid: true, got: '', to: $('splitAcc').value, back: $('splitAcc').value });
  function shareOut() {
    if (!even) return;
    const each = Ledger.evenShare(num($('splitTotal').value) || 0, friends.length);
    friends.forEach(f => { f.share = each ? each.toLocaleString('id-ID') : ''; });
  }
  const values = () => friends.map((f, i) => {
    const share = num(f.share) || 0;
    return { name: f.name.trim() || `Teman ${i + 1}`, share, got: !f.paid ? 0 : String(f.got).trim() ? num(f.got) : share, to: f.to, back: f.back };
  });
  const plan = () => Ledger.splitPlan({ total: num($('splitTotal').value) || 0, account: $('splitAcc').value, friends: values().map(f => ({ ...f, got: f.got || 0 })) });

  function drawFriends() {
    $('splitFriends').replaceChildren(...friends.map((f, i) => {
      const box = el('div', 'draft splitFriend'), head = el('div', 'headRow');
      head.append(el('b', '', `Teman ${i + 1}`));
      const drop = button('mini', '✕', () => { friends.splice(i, 1); shareOut(); drawFriends(); preview(); }); drop.setAttribute('aria-label', `Hapus teman ${i + 1}`);
      if (friends.length > 1) head.append(drop);
      const name = el('input'); name.value = f.name; name.autocomplete = 'off'; name.maxLength = 40; name.placeholder = 'Nama teman'; name.oninput = () => { f.name = name.value; preview(); };
      const share = el('input'); share.inputMode = 'numeric'; share.autocomplete = 'off'; share.value = f.share; share.className = 'splitShare';
      share.oninput = () => { f.share = share.value; even = false; $('splitEven').classList.remove('hide'); preview(); extra(); };
      const duo = el('div', 'duo'); duo.append(labeled('Nama', name), labeled('Bagiannya (Rp)', share));
      const tabs = el('div', 'tabs'); [[true, 'Sudah bayar'], [false, 'Belum bayar']].forEach(([v, text]) => { const b = button(f.paid === v ? 'on' : '', text, () => { f.paid = v; drawFriends(); preview(); }); b.setAttribute('aria-pressed', f.paid === v); tabs.append(b); });
      box.append(head, duo, tabs);
      const got = el('input'), back = accountField('Kembaliannya Anda beri dari', f.back, v => { f.back = v; preview(); });
      const extra = () => { const g = f.paid && String(f.got).trim() ? num(f.got) : null; got.placeholder = f.share || '0'; back.classList.toggle('hide', !(g > (num(f.share) || 0))); };
      if (f.paid) {
        got.inputMode = 'numeric'; got.autocomplete = 'off'; got.value = f.got; got.className = 'splitGot'; got.oninput = () => { f.got = got.value; extra(); preview(); };
        const pay = el('div', 'duo'); pay.append(labeled('Uang diterima (Rp)', got), accountField('Masuk ke', f.to, v => { f.to = v; preview(); })); box.append(pay, back);
      }
      extra(); return box;
    }));
  }
  function preview() {
    const db = ctx.db(), total = num($('splitTotal').value), box = $('splitPreview'); warn([]);
    document.querySelectorAll('#splitFriends .splitShare').forEach((i, k) => { if (document.activeElement !== i && friends[k]) i.value = friends[k].share; });
    if (!total) return box.replaceChildren(el('div', 'mute', 'Isi totalnya dulu.'));
    const p = plan(); if (p.mine < 0) return box.replaceChildren(el('div', 'out', `Bagian teman lebih besar dari total, kelebihan ${rp(-p.mine)}.`));
    const line = (text, amount, cls) => { const l = el('div', 'line'); l.append(el('span', '', text), el('span', 'num ' + (cls || ''), rp(amount))); return l; };
    const rows = [line('Jatah Anda (Keluar)', p.mine, 'out'), ...p.moves.map(m => line(`Transfer ${nameOf(db.accounts, m.from)} → ${nameOf(db.accounts, m.to)}`, m.amount)), ...p.owed.map(o => line(`${o.name} belum bayar`, o.amount))];
    const change = Object.entries(p.change).filter(([, v]) => v).map(([id, v]) => `${nameOf(db.accounts, id)} ${v > 0 ? '+' : ''}${rp(v)}`).join(' · ');
    box.replaceChildren(el('b', '', 'Summary'), ...rows, el('div', 'mute', 'Perubahan saldo: ' + (change || 'tidak ada')));
    const hit = matched(p); if (hit.length) box.append(el('div', 'near', `${hit.length} draf email yang cocok ikut ditutup.`));
  }
  // Peringatan catatan ganda; hilang begitu isian diubah
  function warn(list) {
    $('splitDup').classList.toggle('hide', !list.length); $('splitSave').classList.toggle('hide', !!list.length);
    const db = ctx.db();
    $('splitDupList').replaceChildren(...list.slice(0, 3).map(t => { const l = el('div', 'line'); l.append(el('span', '', [dmy(t.date), nameOf(db.accounts, t.account_id), t.vendor || nameOf(db.categories, t.category_id)].filter(Boolean).join(' · ')), el('span', 'num', rp(t.amount))); return l; }),
      ...(list.length > 3 ? [el('div', 'mute', `dan ${list.length - 3} catatan lain`)] : []));
    if (list.length) $('splitDup').scrollIntoView({ block: 'nearest' });
  }
  const bankLines = p => p.lines.filter(l => l.account !== cash());
  const matched = p => ctx.drafts().match(bankLines(p), $('splitDate').value).filter(x => x !== draft);

  ctx.pilih.attach($('splitCat'), { title: 'Split Category', item: ctx.pilih.cat, freq: true, top: list => ctx.pilih.often(list, t => t.type === 'expense' ? 1 : 0) });
  function open(seed) {
    const db = ctx.db(); draft = seed.draft || null; fromForm = !!seed.form; even = true;
    $('splitTotal').value = seed.amount ? seed.amount.toLocaleString('id-ID') : ''; $('splitDate').value = seed.date || today(); $('splitName').value = seed.vendor || '';
    const cats = db.categories.filter(c => c.kind === 'expense' && (!c.hidden || c.id === seed.category_id)).sort((a, b) => a.name.localeCompare(b.name));
    $('splitCat').replaceChildren(...cats.map(c => new Option(c.name, c.id)));
    $('splitCat').value = cats.some(c => c.id === seed.category_id) ? seed.category_id : '';
    $('splitAcc').replaceChildren(...db.accounts.map(a => new Option(a.name, a.id))); $('splitAcc').value = seed.account_id || db.accounts[0].id; last = $('splitAcc').value;
    note = seed.note || ''; friends = seed.friends ? seed.friends.map(f => ({ ...friend(), ...f })) : [friend()]; shareOut(); $('splitMsg').textContent = ''; $('splitEven').classList.add('hide');
    drawFriends(); preview(); if (!seed.quick) $('splitSheet').classList.remove('hide');
  }
  // Simpan langsung dari form catat; layarnya baru dibuka bila ada yang perlu diperiksa
  async function quick(seed) {
    open({ ...seed, quick: true }); let done = false; await save(false, () => { done = true; });
    if (!done) $('splitSheet').classList.remove('hide');
  }
  const close = () => $('splitSheet').classList.add('hide');
  let last = '';
  $('splitTotal').addEventListener('input', () => { shareOut(); preview(); document.querySelectorAll('#splitFriends .splitGot').forEach((g, k) => { g.placeholder = friends[k] ? friends[k].share || '0' : '0'; }); });
  $('splitDate').onchange = preview;
  $('splitAcc').onchange = () => { const now = $('splitAcc').value; friends.forEach(f => { if (f.to === last) f.to = now; if (f.back === last) f.back = now; }); last = now; drawFriends(); preview(); };
  $('splitAdd').onclick = () => { friends.push(friend()); shareOut(); drawFriends(); preview(); };
  $('splitEven').onclick = () => { even = true; shareOut(); $('splitEven').classList.add('hide'); drawFriends(); preview(); };
  $('splitClose').onclick = close;
  $('splitSheet').onclick = ev => { if (ev.target === $('splitSheet')) close(); };

  async function save(sure, ok) {
    const say = text => { $('splitMsg').textContent = text; if (text) $('splitMsg').scrollIntoView({ block: 'nearest' }); }, total = num($('splitTotal').value), date = $('splitDate').value, people = values();
    if (!total) return say('Isi total yang dibayar.');
    if (!$('splitCat').value) return say('Pilih kategori dulu.');
    if (!date || date < '2000-01-01' || Ledger.daysBetween(today(), date) > 31) return say('Periksa tanggalnya.');
    if (friends.some(f => !num(f.share))) return say('Isi bagian tiap teman.');
    if (people.some(f => f.got === null)) return say('Uang diterima tidak valid.');
    const p = plan(); if (p.mine < 0) return say('Bagian teman lebih besar dari totalnya.');
    say('');
    const twins = sure ? [] : Ledger.splitTwins(ctx.db().transactions, { date, account: $('splitAcc').value, total, mine: p.mine });
    if (twins.length) return warn(twins);
    const what = $('splitName').value.trim() || nameOf(ctx.db().categories, $('splitCat').value), who = people.map(f => f.name).join(', ');
    const make = o => ({ id: crypto.randomUUID(), date, to_account_id: null, category_id: null, vendor: '', ...o });
    const rows = [
      ...(p.mine ? [make({ type: 'expense', account_id: $('splitAcc').value, category_id: $('splitCat').value, vendor: what, note: `Patungan dengan ${who}${note ? `. ${note}` : ''}`, amount: p.mine, tags: ['patungan'] })] : []),
      ...p.moves.map(m => make({ type: 'transfer', account_id: m.from, to_account_id: m.to, note: `Patungan ${what}: ${m.names.join(', ')}`, amount: m.amount, tags: ['patungan'] })),
      ...p.owed.map(o => make({ type: 'expense', account_id: $('splitAcc').value, category_id: $('splitCat').value, vendor: o.name, note: `Patungan ${what}`, amount: o.amount, tags: ['talangan', 'teman'] }))];
    // Mutasi bank yang asli disimpan sebagai tag, supaya draf email yang datang belakangan dikenali
    const drafts = [...(draft ? [draft] : []), ...matched(p)], sources = drafts.map(x => x.source).filter(Boolean).join(' ');
    rows[0].tags = rows[0].tags.concat(bankLines(p).map(l => 'mutasi:' + l.amount));
    if (sources) rows[0].source = sources;
    if (draft && draft.merchant && p.mine) rows[0].merchant = draft.merchant;
    $('splitSave').disabled = $('splitDupGo').disabled = true;
    try {
      await ctx.store().saveMany(rows); ctx.drafts().take(drafts);
      if (ok) ok(); close(); if (fromForm) ctx.leaveForm(); ctx.refresh();
      ctx.toast(`Patungan · jatah Anda ${rp(p.mine)}`, async () => { await ctx.store().removeMany(rows.map(t => t.id)); ctx.drafts().put(drafts); });
    } catch (e) { say('Gagal menyimpan: ' + e.message); }
    finally { $('splitSave').disabled = $('splitDupGo').disabled = false; }
  }
  $('splitSave').onclick = () => save(false);
  $('splitDupGo').onclick = () => save(true);
  $('splitDupNo').onclick = () => warn([]);

  // ---------- teman yang belum bayar
  let picked = new Set(), only = null; // only: dibuka dari form edit bagian teman ini
  const paymentOf = t => { const tag = (t.tags || []).find(x => x.startsWith('cair:')); return (tag && ctx.db().transactions.find(x => x.id === tag.slice(5))) || null; };
  // Bagian yang dulu hanya dicentang lunas (tag 'cair' tanpa pembayaran) tetap bisa dicatat dari form edit
  const owing = () => ctx.db().transactions.filter(t => t.id === only && !paymentOf(t) && !Ledger.friendPending([t]).length).concat(Ledger.friendPending(ctx.db().transactions)).sort((a, b) => a.date.localeCompare(b.date)), sum = list => list.reduce((a, t) => a + t.amount, 0);
  const payment = (t, date, account_id) => {
    const income = ctx.db().categories.filter(c => c.kind === 'income'), cat = income.find(c => c.name === 'Incoming Transfer') || income[0], note = t.note || 'Patungan';
    return { id: crypto.randomUUID(), date, type: 'income', account_id, to_account_id: null, category_id: cat.id, vendor: t.vendor, note: 'Bayar ' + note.slice(0, 1).toLowerCase() + note.slice(1), amount: t.amount, tags: ['ganti', 'teman'] };
  };
  const settled = (t, pay) => ({ ...t, tags: t.tags.filter(x => x !== 'cair' && !x.startsWith('cair:')).concat('cair:' + pay.id) });
  function drawOwed() {
    const list = owing(), db = ctx.db(), count = () => { const c = list.filter(t => picked.has(t.id)); $('oweSum').textContent = `${c.length} dipilih · ${rp(sum(c))}`; $('oweGo').disabled = !c.length; };
    $('oweTotal').textContent = list.length ? rp(sum(list)) : 'Semua teman sudah bayar.'; $('oweForm').classList.toggle('hide', !list.length); $('oweMsg').textContent = '';
    $('oweList').replaceChildren(...list.map(t => {
      const line = el('label', 'check claimRow'), box = el('input'), text = el('span'); box.type = 'checkbox'; box.checked = picked.has(t.id);
      box.onchange = () => { box.checked ? picked.add(t.id) : picked.delete(t.id); count(); };
      text.append(el('div', '', t.vendor), el('div', 'mute', [dmy(t.date), t.note].filter(Boolean).join(' · '))); line.append(box, text, el('span', 'num', rp(t.amount))); return line;
    })); count();
    if (!$('oweAcc').options.length || $('oweAcc').options.length !== db.accounts.length) $('oweAcc').replaceChildren(...db.accounts.map(a => new Option(a.name, a.id)));
  }
  // Uang masuk dari draf dicatat sebagai bayaran bagian teman ini. Mengembalikan pesan bila tidak bisa.
  async function settle(id, x) {
    ctx.store().fresh();
    const db = ctx.db(), t = Ledger.friendMatches(db.transactions, x).find(o => o.id === id), sources = String(x.source || '').split(' ').filter(Boolean);
    if (sources.length && db.transactions.some(o => String(o.source || '').split(' ').some(s => sources.includes(s)))) return 'Draf ini sudah tersimpan.';
    if (!t) return 'Nominalnya tidak lagi sama, atau bagian teman ini sudah lunas.';
    if (!db.accounts.some(a => a.id === x.account_id)) return 'Akunnya sudah dihapus. Pilih ulang.';
    const pay = { ...payment(t, x.date, x.account_id), ...(x.source ? { source: x.source, merchant: x.merchant || '' } : {}) };
    await ctx.store().saveMany([pay]); await ctx.store().save(settled(t, pay)); ctx.drafts().take([x]); ctx.refresh();
    ctx.toast(`Bayaran ${t.vendor} ${rp(t.amount)} tercatat`, async () => { await ctx.store().removeMany([pay.id]); ctx.drafts().put([x]); });
    return '';
  }
  function openOwed(id) {
    only = typeof id === 'string' ? id : null;
    const list = owing(), first = list.find(t => t.id === only) || list[0]; picked = new Set(only ? [only] : list.length === 1 ? [list[0].id] : []); $('oweAcc').replaceChildren();
    drawOwed(); if (list.length) $('oweAcc').value = first.account_id; $('oweDate').value = today(); $('oweSheet').classList.remove('hide');
  }
  $('oweGo').onclick = async () => {
    const chosen = owing().filter(t => picked.has(t.id)), date = $('oweDate').value; if (!chosen.length) return;
    if (!date || date < '2000-01-01') return void ($('oweMsg').textContent = 'Isi tanggal diterima.');
    $('oweGo').disabled = true;
    try {
      const pays = chosen.map(t => payment(t, date, $('oweAcc').value));
      await ctx.store().saveMany(pays);
      for (const [i, t] of chosen.entries()) await ctx.store().save(settled(t, pays[i]));
      $('oweSheet').classList.add('hide'); if (only) ctx.leaveForm(); only = null; ctx.refresh();
      // Menghapus pembayarannya saja sudah cukup: bagiannya kembali menunggu
      ctx.toast(`${rp(sum(chosen))} dari teman tercatat`, () => ctx.store().removeMany(pays.map(t => t.id)));
    } catch (e) { $('oweMsg').textContent = 'Gagal menyimpan: ' + e.message; $('oweGo').disabled = false; }
  };
  $('oweClose').onclick = () => $('oweSheet').classList.add('hide');
  $('oweSheet').onclick = ev => { if (ev.target === $('oweSheet')) $('oweSheet').classList.add('hide'); };
  $('oweBtn').onclick = $('oweBanner').onclick = () => openOwed();
  document.addEventListener('keydown', ev => { // hanya lembar ini yang ditutup, form di bawahnya tetap terbuka
    const top = ['splitSheet', 'oweSheet'].map($).find(s => !s.classList.contains('hide'));
    if (ev.key === 'Escape' && top) { ev.stopPropagation(); top.classList.add('hide'); }
  }, true);
  function renderBanner() {
    const list = Ledger.friendPending(ctx.db().transactions); $('oweBanner').classList.add('hide');
    $('oweBanner').textContent = `👥 Teman belum bayar: ${rp(sum(list))} · ${list.length} orang`;
  }
  return { quick, open, renderBanner, pay: openOwed, paymentOf, settle };
};
