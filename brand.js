// Lencana bank dan merchant. Inisial saja; logo asli bisa dipasang sendiri dari perangkat.
window.Brand = (() => {
  const KNOWN = [['BTN', /\bbtn\b/], ['BNI', /\bbni\b/], ['BCA', /\bbca\b/], ['BRI', /\bbri\b/], ['MD', /mandiri/], ['SB', /sea ?bank/], ['JG', /\bjago\b/],
    ['GP', /go-?pay/], ['SP', /shopee ?pay/], ['DN', /^dana$/], ['OV', /\bovo\b/], ['Rp', /^(cash|tunai)$/],
    ['GJ', /gojek|goride|gocar|gofood/], ['GR', /\bgrab/], ['SH', /shopee/], ['TP', /tokopedia/], ['TT', /tiktok/], ['AF', /alfamart|alfamidi/], ['IM', /indomaret/],
    ['PT', /pertamina/], ['KK', /kopi kenangan/], ['IM3', /im3|indosat/], ['FL', /\bflip\b/], ['EM', /e-? ?money|flazz/]];
  const KEY = 'bukukas-logos';
  let logos = {};
  try { logos = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  // Format lama menyimpan gambar langsung; t dipakai untuk menentukan yang terbaru saat sinkron
  Object.keys(logos).forEach(k => { if (typeof logos[k] === 'string') logos[k] = { u: logos[k], t: 1 }; });
  const save = () => localStorage.setItem(KEY, JSON.stringify(logos));
  const urlOf = key => (logos[key] || {}).u;
  const keyOf = name => String(name || '').trim().toLowerCase();
  const hue = text => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  // Mengembalikan lencana untuk nama ini, atau null bila bukan bank/merchant yang dikenal
  function badge(name, force) {
    const key = keyOf(name); if (!key) return null;
    const node = document.createElement('span'); node.className = 'tile brand'; node.setAttribute('aria-hidden', 'true');
    if (urlOf(key)) { const img = document.createElement('img'); img.src = urlOf(key); img.alt = ''; node.append(img); return node; }
    const hit = KNOWN.find(([, re]) => re.test(key));
    if (!hit && !force) return null;
    node.textContent = hit ? hit[0] : key.slice(0, 2).toUpperCase();
    if (node.textContent.length > 2) node.classList.add('long');
    node.style.setProperty('--h', hue(hit ? hit[0] : key));
    return node;
  }
  function set(name, url) {
    logos[keyOf(name)] = { u: url || '', t: Date.now() };
    save();
  }
  const all = () => Sync.mergeLogos(logos);
  const use = map => { logos = Sync.mergeLogos(map, logos); save(); };
  // Kecilkan gambar pilihan pengguna agar hemat penyimpanan
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const size = 96, c = document.createElement('canvas'), k = Math.min(size / img.width, size / img.height);
    c.width = c.height = size;
    c.getContext('2d').drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k);
    return c.toDataURL('image/png');
  }
  // Cocokkan nama berkas (mis. "btn.png", "kopi-kenangan.jpg") dengan akun atau merchant
  function match(filename, names) {
    const plain = s => keyOf(s).replace(/[^a-z0-9]/g, '');
    const code = s => (KNOWN.find(([, re]) => re.test(keyOf(s))) || [])[0];
    const stem = keyOf(filename).replace(/\.[a-z0-9]+$/, '').replace(/[-_]+/g, ' ').replace(/\b(logo|icon|ikon)\b/g, '').trim();
    if (!plain(stem)) return [];
    const exact = names.filter(n => plain(n) === plain(stem));
    const same = code(stem) ? names.filter(n => code(n) === code(stem)) : [];
    return [...new Set(exact.concat(same))];
  }
  return { badge, set, shrink, match, all, use, has: name => !!urlOf(keyOf(name)) };
})();
