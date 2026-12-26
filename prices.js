// Harga pasar otomatis. Kripto dan emas dari CoinGecko (tanpa akun), saham IDX lewat Apps Script.
(function (root) {
  const API = 'https://api.coingecko.com/api/v3/simple/price?vs_currencies=idr&ids=';
  const COINS = { BTC: 'bitcoin', ETH: 'ethereum', BNB: 'binancecoin', SOL: 'solana', XRP: 'ripple', ADA: 'cardano', DOGE: 'dogecoin', TON: 'the-open-network', USDT: 'tether', USDC: 'usd-coin', TRX: 'tron' };
  const OUNCE = 31.1034768; // gram per troy ounce
  const HINT = {
    stock: 'Isi nama dengan kode saham, mis. BBCA. Perlu sinkron Google Sheets; harga tertunda beberapa menit.',
    crypto: 'Isi nama dengan kode koin, mis. BTC atau ETH. Sumber: CoinGecko.',
    gold: 'Harga emas dunia per gram (acuan PAXG, CoinGecko). Bukan harga jual atau buyback Antam.'
  };
  const coin = name => { const n = name.trim(); return COINS[n.toUpperCase()] || n.toLowerCase().replace(/\s+/g, '-'); };
  const stockCode = name => name.trim().split(/\s+/)[0].toUpperCase();

  // assets: [{id, type, name}], net: {fetch, stocks(codes) -> {KODE: harga} | null}
  async function get(assets, net) {
    const prices = {}, problems = [];
    const coins = assets.filter(a => a.type === 'crypto' || a.type === 'gold');
    if (coins.length) {
      const idOf = a => a.type === 'gold' ? 'pax-gold' : coin(a.name);
      try {
        const res = await net.fetch(API + [...new Set(coins.map(idOf))].map(encodeURIComponent).join(','));
        if (!res.ok) throw new Error(res.status === 429 ? 'terlalu sering, coba lagi sebentar' : 'server menjawab ' + res.status);
        const data = await res.json();
        coins.forEach(a => {
          const v = data[idOf(a)] && data[idOf(a)].idr;
          if (!(v > 0)) return void problems.push(`Koin ${a.name} tidak dikenal.`);
          prices[a.id] = a.type === 'gold' ? Math.round(v / OUNCE) : v;
        });
      } catch (e) { problems.push(`Harga kripto/emas gagal diambil (${e.message}).`); }
    }
    const stocks = assets.filter(a => a.type === 'stock');
    if (stocks.length) {
      try {
        const got = await net.stocks(stocks.map(a => stockCode(a.name)));
        if (!got) problems.push('Harga saham perlu sinkron Google Sheets.');
        else stocks.forEach(a => { const v = got[stockCode(a.name)]; if (v > 0) prices[a.id] = v; else problems.push(`Saham ${a.name} tidak ditemukan.`); });
      } catch (e) { problems.push(/aksi tidak dikenal/.test(e.message) ? 'Harga saham perlu Apps Script versi baru.' : `Harga saham gagal diambil (${e.message}).`); }
    }
    return { prices, problems };
  }
  const api = { get, HINT };
  if (typeof module !== 'undefined') module.exports = api; else root.Prices = api;
})(typeof window !== 'undefined' ? window : globalThis);
