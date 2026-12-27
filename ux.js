// Interaksi: urungkan, geser baris, nominal cepat, angka bergerak, dan tombol tambah.
window.UX = function (ctx) {
  const { $, el, rp } = ctx;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- pesan singkat dengan tombol Urungkan
  let timer = 0;
  function toast(text, undo, ms) {
    const box = $('toast'); box.replaceChildren(el('span', '', text));
    if (undo) {
      const b = el('button', '', 'Urungkan'); b.type = 'button';
      b.onclick = async () => { box.classList.remove('on'); try { await undo(); ctx.refresh(); toast('Dibatalkan'); } catch (e) { toast('Gagal: ' + e.message); } };
      box.append(b);
    }
    box.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => box.classList.remove('on'), ms || (undo ? 6000 : 2500));
  }
  async function remove(t) {
    const copy = { ...t };
    await ctx.store().remove(t.id); ctx.refresh();
    toast('Transaksi dihapus', () => ctx.store().save(copy));
  }

  // ---------- geser baris: kiri hapus, kanan catat lagi
  function swipe(row, t) {
    const wrap = el('div', 'swipe'), left = el('span', 'under again', '↻ Catat lagi'), right = el('span', 'under del', '🗑 Hapus');
    wrap.append(left, right, row);
    let x0 = 0, y0 = 0, dx = 0, active = false, moved = false;
    const move = v => { row.style.transform = v ? `translateX(${v}px)` : ''; };
    const again = ['expense', 'income'].includes(t.type);
    row.addEventListener('pointerdown', e => { if (e.button) return; x0 = e.clientX; y0 = e.clientY; dx = 0; active = true; moved = false; });
    row.addEventListener('pointermove', e => {
      if (!active) return;
      const x = e.clientX - x0, y = e.clientY - y0;
      if (!moved) {
        if (Math.abs(x) < 10 || Math.abs(x) < Math.abs(y)) return;
        moved = true; row.setPointerCapture(e.pointerId); row.classList.add('drag');
      }
      dx = Math.max(-130, Math.min(again ? 130 : 0, x)); move(dx);
      wrap.dataset.side = dx > 0 ? 'again' : 'del'; wrap.classList.toggle('armed', Math.abs(dx) >= 80);
    });
    const end = async e => {
      if (!active) return;
      active = false; row.classList.remove('drag'); wrap.classList.remove('armed'); move(0);
      if (e.type === 'pointercancel' || Math.abs(dx) < 80) return;
      if (dx > 0) { ctx.fill({ ...t, date: ctx.today() }); toast('Form terisi. Periksa lalu Simpan.'); }
      else await remove(t).catch(err => toast('Gagal menghapus: ' + err.message));
    };
    row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
    row.addEventListener('click', e => { if (moved) { e.stopImmediatePropagation(); moved = false; } }, true);
    return wrap;
  }

  // ---------- nominal cepat
  $('quick').replaceChildren(...[1000, 5000, 10000, 20000, 50000, 0].map(n => {
    const b = el('button', 'mini', n ? `+${n / 1000}rb` : 'C'); b.type = 'button';
    if (!n) b.setAttribute('aria-label', 'Kosongkan nominal');
    b.onclick = () => {
      const now = Ledger.parseAmount($('amount').value.trim()) || 0;
      $('amount').value = n ? (now + n).toLocaleString('id-ID') : '';
      $('amount').dispatchEvent(new Event('input'));
    };
    return b;
  }));

  // ---------- angka total bergerak dari nilai lama ke nilai baru
  const last = {}, run = {};
  function count(node, key) {
    const m = node && node.textContent.match(/^(-?)Rp([\d.]+)$/); if (!m) return;
    const to = (m[1] ? -1 : 1) * Number(m[2].replace(/\./g, '')), from = key in last ? last[key] : 0, final = node.textContent;
    last[key] = to;
    const id = run[key] = (run[key] || 0) + 1; // hitungan lama berhenti saat ada yang baru
    if (calm || from === to) return;
    const start = performance.now();
    const step = now => {
      if (id !== run[key]) return;
      const p = Math.min(1, (now - start) / 600);
      node.textContent = p < 1 ? rp(Math.round(from + (to - from) * (1 - (1 - p) ** 3))) : final;
      if (p < 1 && node.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- tombol tambah mengambang, disembunyikan di layar Catat
  const fab = () => $('fab').classList.toggle('hide', !$('app').classList.contains('hide'));
  // toast dan lembar form berada di atas halaman
  $('fab').onclick = () => ctx.show('add');
  fab();

  // Angka panjang dikecilkan sampai muat di kotaknya
  function fitNums() {
    document.querySelectorAll('#homeAssets .stat .num,.trio .num').forEach(n => {
      if (!n.offsetParent) return;
      n.style.fontSize = ''; n.style.whiteSpace = 'nowrap'; n.style.maxWidth = '100%';
      const box = n.parentElement, css = getComputedStyle(box), room = box.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight), r = document.createRange(); r.selectNodeContents(n);
      const w = r.getBoundingClientRect().width; if (w > room && room > 0) n.style.fontSize = Math.max(9, Math.floor(parseFloat(getComputedStyle(n).fontSize) * room / w * 10) / 10) + 'px';
    });
  }
  addEventListener('resize', fitNums); window.fitNums = fitNums;
  return { fitNums, toast, remove, swipe, count, fab };
};
