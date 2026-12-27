// Arus kas, deteksi tagihan rutin, dan anggaran 50/30/20.
window.Insights = function (ctx) {
  const { $, el, rp } = ctx;
  const NS = 'http://www.w3.org/2000/svg';
  const node = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.append(n); return n; };

  // ---------- arus kas: sumber di kiri, tujuan di kanan
  function flow(txs, categories, m) {
    const cat = id => categories.find(c => c.id === id) || {};
    const mine = txs.filter(t => t.period === m), add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
    const inc = {}, out = {}; let saved = 0;
    mine.forEach(t => {
      if (t.type === 'income') add(inc, cat(t.category_id).name || 'Pemasukan', t.amount);
      else if (t.type === 'expense') add(out, cat(t.category_id).grp || 'Others', t.amount);
      else if (t.type === 'save') saved += t.amount;
    });
    const top = (o, n) => {
      const rows = Object.entries(o).sort((a, b) => b[1] - a[1]), rest = rows.slice(n).reduce((x, r) => x + r[1], 0);
      return rows.slice(0, n).concat(rest ? [['Lainnya', rest]] : []);
    };
    const left = top(inc, 3).map(([name, v]) => ({ name, v, color: 'var(--c1)' }));
    const right = top(out, 5).map(([name, v]) => ({ name, v, color: 'var(--c2)' }));
    if (saved > 0) right.push({ name: 'Tabungan', v: saved, color: 'var(--c3)' });
    if (saved < 0) left.push({ name: 'Dari tabungan', v: -saved, color: 'var(--c3)' });
    const sum = list => list.reduce((x, r) => x + r.v, 0), gap = sum(left) - sum(right);
    if (gap > 0) right.push({ name: 'Sisa', v: gap, color: 'var(--other)' });
    if (gap < 0) left.push({ name: 'Dari saldo', v: -gap, color: 'var(--other)' });
    const box = $('flow');
    if (!mine.length || !sum(left)) return void box.replaceChildren(el('p', 'mute', 'Arus kas muncul setelah ada pemasukan atau pengeluaran di periode ini.'));

    const W = Math.max(300, box.clientWidth || 340), total = sum(left), scale = 230 / total, slot = 36, pad = 6;
    const stack = list => { let y = 0; list.forEach(r => { r.h = Math.max(r.v * scale, 2); r.box = Math.max(r.h, slot); r.y = y + (r.box - r.h) / 2; r.boxY = y; y += r.box + pad; }); return y - pad; };
    const hl = stack(left), hr = stack(right), H = Math.max(hl, hr, 240);
    [[left, hl], [right, hr]].forEach(([list, h]) => list.forEach(r => { r.y += (H - h) / 2; }));
    const xl = 100, xr = W - 122, xm = (xl + xr) / 2 - 4, top0 = (H - 230) / 2;
    const s = node('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'group', 'aria-label': 'Arus kas: ' + left.concat(right).map(r => `${r.name} ${rp(r.v)}`).join(', ') });
    const note = el('div', 'flowName mute', 'Ketuk kategori untuk nama lengkapnya.');
    note.setAttribute('role', 'status');
    // Satu grup per kategori: batang, label, dan area ketuk
    const pick = (r, x, anchor) => {
      const g = node('g', { role: 'button', tabindex: 0, 'aria-label': `${r.name} ${rp(r.v)}` }, s);
      node('rect', { x: anchor === 'end' ? 0 : x - 14, y: r.boxY + (H - (anchor === 'end' ? hl : hr)) / 2, width: anchor === 'end' ? x + 14 : W - x + 14, height: r.box, style: 'fill:transparent' }, g);
      g.onclick = () => { note.classList.remove('mute'); note.textContent = `${r.name} · ${rp(r.v)} · ${Math.round(r.v / total * 100)}%`; };
      g.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); g.onclick(); } };
      return g;
    };
    const ribbon = (x0, y0, x1, y1, h, color) => {
      const c = (x0 + x1) / 2;
      node('path', { d: `M${x0} ${y0}C${c} ${y0} ${c} ${y1} ${x1} ${y1}V${y1 + h}C${c} ${y1 + h} ${c} ${y0 + h} ${x0} ${y0 + h}Z`, style: `fill:${color};opacity:.35` }, s);
    };
    const label = (r, x, anchor, g) => {
      const y = r.y + r.h / 2, a = node('text', { x, y: y - 2, 'text-anchor': anchor, style: 'fill:var(--ink);font-size:12px' }, g);
      a.textContent = r.name.length > (anchor === 'end' ? 14 : 17) ? r.name.slice(0, anchor === 'end' ? 13 : 16) + '…' : r.name;
      node('text', { x, y: y + 12, 'text-anchor': anchor, style: 'fill:var(--mute);font-size:11px' }, g).textContent = rp(r.v);
    };
    let a = top0, b = top0;
    left.forEach(r => { const h = r.v * scale; ribbon(xl + 8, r.y, xm, a, h, r.color); a += h; const g = pick(r, xl, 'end'); node('rect', { x: xl, y: r.y, width: 8, height: r.h, rx: 2, style: `fill:${r.color}` }, g); label(r, xl - 6, 'end', g); });
    right.forEach(r => { const h = r.v * scale; ribbon(xm + 8, b, xr, r.y, h, r.color); b += h; const g = pick(r, xr, 'start'); node('rect', { x: xr, y: r.y, width: 8, height: r.h, rx: 2, style: `fill:${r.color}` }, g); label(r, xr + 14, 'start', g); });
    node('rect', { x: xm, y: top0, width: 8, height: 230, rx: 2, style: 'fill:var(--ink);opacity:.5' }, s);
    box.replaceChildren(s, note);
  }

  // ---------- tagihan rutin yang terlihat di riwayat
  const KEY = 'bukukas-notbill';
  const hidden = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  function suggestBills(add) {
    const db = ctx.db();
    const found = Ledger.recurring(db.transactions, db.categories, ctx.today(), db.bills, hidden());
    const box = $('billSuggest');
    if (!found.length) return void box.replaceChildren();
    box.replaceChildren(el('h2', '', 'Recurring'), ...found.map(f => {
      const card = el('div', 'card'), line = el('div', 'line'), row = el('div', 'pair');
      line.append(el('div', '', f.name), el('div', 'num', rp(f.amount)));
      const yes = el('button', 'mini', 'Jadikan tagihan'), no = el('button', 'mini', 'Bukan tagihan'); yes.type = no.type = 'button';
      yes.onclick = async () => { yes.disabled = true; try { await add(f); } catch (e) { yes.disabled = false; yes.textContent = 'Gagal, coba lagi'; } };
      no.onclick = () => { try { localStorage.setItem(KEY, JSON.stringify(hidden().concat(f.key))); } catch (e) {} suggestBills(add); };
      row.append(yes, no);
      card.append(line, el('div', 'mute', `${f.count}× berulang tiap bulan · jatuh tempo berikutnya ${ctx.dmy(f.due)}`), row); return card;
    }));
  }

  // ---------- 50/30/20
  const PARTS = [['Kebutuhan', 50], ['Keinginan', 30], ['Tabungan', 20]];
  let touched = false;
  function setupRule(refresh) {
    const db = ctx.db(), now = ctx.today(), m = Ledger.periodOf(now, ctx.cut());
    const income = month => Ledger.summaryTxs(db).filter(t => t.type === 'income' && Ledger.periodOf(t.date, ctx.cut()) === month).reduce((x, t) => x + t.amount, 0);
    const basis = income(Ledger.shiftMonth(m, -1)) || income(m);
    if (!touched) $('ruleIncome').value = basis ? basis.toLocaleString('id-ID') : '';
    const preview = () => {
      const v = Ledger.parseAmount($('ruleIncome').value.trim()) || 0;
      $('rulePreview').replaceChildren(...PARTS.map(([name, pct]) => {
        const line = el('div', 'line'); line.append(el('div', 'mute', `${name} ${pct}%`), el('div', 'num', rp(Math.round(v * pct / 100)))); return line;
      }));
    };
    $('ruleIncome').oninput = () => { touched = true; preview(); };
    $('ruleIncome').style.webkitTextSecurity = window.PRIVATE ? 'disc' : '';
    preview();
    $('ruleForm').onsubmit = async ev => {
      ev.preventDefault();
      const v = Ledger.parseAmount($('ruleIncome').value.trim());
      if (!v) return void ($('ruleMsg').textContent = 'Isi pemasukan per periode. Contoh: 7000000 atau 7.000.000');
      try {
        for (const [name, pct] of PARTS) {
          const old = ctx.db().budgets.find(b => b.scope === 'bucket' && b.name === name);
          await ctx.store().saveRow('budgets', { ...(old ? { id: old.id } : {}), scope: 'bucket', name, amount: Math.round(v * pct / 100) });
        }
        $('ruleMsg').textContent = 'Tersimpan. Anggaran total Anda tidak diubah.'; refresh();
      } catch (e) { $('ruleMsg').textContent = 'Gagal menyimpan: ' + e.message; }
    };
  }

  return { flow, suggestBills, setupRule };
};
