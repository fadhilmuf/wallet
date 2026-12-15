// Tampilan dan pembaca kalimat. Penyimpanan ke Firebase ada di data.js (objek store).
const $ = id => document.getElementById(id);
const CATS = {
    Makanan:   ['bakwan lontong nasi ayam bakso mie indomie soto sate gorengan tahu tempe roti martabak seblak kopi teh susu jus es boba air jajan snack makan sarapan gofood grabfood shopeefood warteg padang rendang pecel gado-gado buah telur telor beras minyak cabe cabai bawang gula garam tepung sayur sayuran daging ikan galon lunch dinner breakfast brunch coffee cemilan camilan minum minuman cimol cilok cireng batagor siomay siomay dimsum pempek ketoprak bubur kerupuk keripik donat kue pizza burger kebab sushi ramen geprek pecel lele mcd kfc starbucks matcha thai-tea permen coklat cokelat eskrim susu'],
    Transport: ['gojek goride gocar grab maxim ojek bensin pertalite pertamax parkir tol busway transjakarta mrt lrt krl kereta bus angkot taksi travel tiket parking etoll e-toll'],
    Belanja:   ['sepatu baju celana kaos jaket tas sandal sabun sampo shampoo odol skincare shopee tokopedia indomaret alfamart tisu deterjen obat apotek apotik seragam buku panci kado'],
    Tagihan:   ['listrik token pulsa kuota internet wifi kos kost kontrakan pdam bpjs cicilan netflix spotify tagihan admin spp asuransi kpr kredit iuran pajak sewa laundry londri gas elpiji subscription langganan arisan'],
    Hiburan:   ['nonton bioskop game konser karaoke billiard futsal gym fitness'],
    Pemasukan: ['gaji gajian gajihan upah bayaran bonus thr freelance honor komisi refund cashback jual jualan dikasih dikasi dapet dapat nemu terima nerima cair dibayar transferan kiriman dikirimin dikirim reimburse reimbursement menang dibalikin'],
    Lainnya:   ['']
};
const dict = {};
for (const [cat, [words]] of Object.entries(CATS)) words.split(' ').filter(Boolean).forEach(w => dict[w] = cat);
const learned = new Map();

let nextId = 1, selected = null, editing = null, editCat = null, editWallet = null;
const NOW = new Date(), MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const TODAY = NOW.getDate();
// items: catatan bulan ini. past: bulan lain, ikut menghitung saldo tapi tidak diubah dari sini.
let items = [], past = [];
const every = () => past.concat(items);
const rp = n => (n < 0 ? '-' : '') + 'Rp ' + Math.abs(n).toLocaleString('id-ID');
// Saldo awal tiap wallet. opened: wallet yang saldo awalnya sudah pernah diisi.
const WALLETS = { Cash: 0 }, MOVE = 'Pindah saldo', opened = new Set();
const ALIAS = { cash: 'Cash', tunai: 'Cash' };
let active = 'Cash';
const SERVICES = { SPayLater: 0, Kredivo: 0, GoPayLater: 0, Akulaku: 0 }, PAY = 'Bayar paylater';

function toAmount(token) {
    const m = token.match(/^(?:rp\.?)?(\d[\d.,]*)(rb|ribu|k|jt|juta)?$/i);
    if (!m) return null;
    const grouped = /^\d{1,3}([.,]\d{3})+$/.test(m[1]);
    const n = Number(grouped ? m[1].replace(/[.,]/g, '') : m[1].replace(',', '.'));
    const unit = (m[2] || '').toLowerCase();
    const value = Math.round(n * (/^(rb|ribu|k)$/.test(unit) ? 1e3 : /^(jt|juta)$/.test(unit) ? 1e6 : 1));
    // Angka kecil tanpa satuan dianggap jumlah barang, bukan harga.
    return value >= 100 ? value : null;
}

// Satuan sesudah angka berarti jumlah barang, bukan harga: "200 gram ayam 15rb".
const UNIT = /^(gr|gram|g|kg|kilo|ml|liter|l|meter|m|cm|km|biji|butir|pcs|lembar|orang|watt|ekor|bungkus|porsi|cup)$/i;
const amountIdx = tokens => {
    const all = tokens.map((t, i) => toAmount(t) && !UNIT.test(tokens[i + 1] || '') ? i : -1).filter(i => i >= 0);
    const noYear = all.filter(i => !/^20[2-4]\d$/.test(tokens[i]));
    return noYear.length ? noYear : all;
};
const SLANG = { seceng: '1rb', noceng: '2rb', goceng: '5rb', ceban: '10rb', noban: '20rb', jigo: '25rb', goban: '50rb', gocap: '50rb', cepek: '100rb', seribu: '1rb', sejuta: '1jt' };

const isPaylater = t => /^((s|shopee|go|gopay)?paylat+er|kredivo|akulaku)$/i.test(t);
const serviceOf = t => /^s/i.test(t) ? 'SPayLater' : /^go/i.test(t) ? 'GoPayLater' : /^kredivo$/i.test(t) ? 'Kredivo' : /^akulaku$/i.test(t) ? 'Akulaku' : null;
const ALL = /^(semua|semuanya|smua|smuanya|seluruh|seluruhnya|full|lunas)$/i;
const FILLER = /^(lagi|tadi|barusan|dong|nih|ya|deh|sih|aja|gue|gua|gw|aku|saya|mau|pengen|pengin|pingin|ingin|hendak|akan|tolong|dulu|td|jg|juga|trus|terus|sy|yg|udah|udh|sdh|eh|oh|eits)$/i;
const isPay = w => /^(bayar|bayarin|lunasi|lunasin|cicil|nyicil|pindah|pindahin|transfer|tf)$/i.test(w);
const isDebt = w => /^(utang|hutang|utangnya|hutangnya|cicilan|tagihan|tambah|tambahin|nambah|nambahin|ke|di|yang|buat)$/i.test(w);

// Nama wallet dua kata ("Bank Jago") disatukan dulu supaya terbaca sebagai satu wallet.
const joinWallets = text => Object.keys(WALLETS).filter(w => /\s/.test(w)).reduce((t, w) => t.replace(new RegExp(`(?<!\\S)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![^\\s,;.])`, 'gi'), aliasOf(w)), text);
const aliasOf = name => name.toLowerCase().replace(/\s+/g, '');
const CASHLESS = /(?<!\S)(?:qris|kartu debit|debit|edc|m-?banking|mobile banking)(?![^\s,;.])/gi;
const normalize = text => joinWallets(text.trim())
    .replace(CASHLESS, ' ').replace(/ {2,}/g, ' ').trim()
    .replace(/(\d),-+/g, '$1')
    .replace(/(\d\.\d{3}|\d{4}),00(?!\d)/g, '$1')
    .replace(/(\d)\s*(?:rebu|rbu|rebuan|ribuan)\b/gi, '$1rb')
    .replace(/(\d\s*(?:rb|ribu|k))\s*-?an\b/gi, '$1')
    .replace(/\b[a-z]+\b/gi, w => Object.hasOwn(SLANG, w.toLowerCase()) ? SLANG[w.toLowerCase()] : w)
    .replace(/\bpay[\s-]+later\b/gi, 'paylater')
    .replace(/\bshopee\s+paylater\b/gi, 'spaylater')
    .replace(/(?<!\b(?:pakai|pake|dari|via)\s+)\bgopay\s+paylater\b/gi, 'gopaylater')
    .replace(/\brp\.?\s+(?=\d)/gi, '')
    .replace(/(\d)\s+(rb|ribu|k|jt|juta)\b/gi, '$1$2');
const tokenize = text => normalize(text).replace(/[,;.]+(?=\s|$)/g, '').split(/\s+/).filter(Boolean);

// Tanggal dalam kalimat. Contoh ini hanya menyimpan bulan berjalan, jadi tanggal lain ditolak, bukan diam-diam jadi hari ini.
function takeDate(text) {
    const months = MONTHS.map(m => m.toLowerCase()).join('|') + '|' + MONTHS.map(m => m.slice(0, 3).toLowerCase()).join('|') + '|agt|nop';
    const now = new Date(NOW.getFullYear(), NOW.getMonth(), TODAY);
    let date = null, m;
    const back = n => { date = new Date(now); date.setDate(now.getDate() - n); };
    if (m = text.match(/\b(?:kemarin|kemaren) lusa\b/i)) back(2);
    else if (m = text.match(/\b(?:kemarin|kemaren|kmrn|kmaren|semalam|semalem)\b/i)) back(1);
    else if (m = text.match(/\b(\d{1,2}) hari (?:yang |yg )?lalu\b/i)) back(Number(m[1]));
    else if (m = text.match(new RegExp(`\\b(?:(?:tanggal|tgl)\\s+(\\d{1,2})(?:\\s+(${months}))?|(\\d{1,2})\\s+(${months}))\\b(?:\\s+(20\\d\\d)\\b)?`, 'i'))) {
        const name = (m[2] || m[4] || '').toLowerCase(), month = !name ? NOW.getMonth() : name === 'agt' ? 7 : name === 'nop' ? 10 : MONTHS.findIndex(n => n.toLowerCase().startsWith(name));
        date = new Date(m[5] ? Number(m[5]) : NOW.getFullYear(), month, Number(m[1] || m[3]));
    } else if (m = text.match(/\bhari ini\b/i)) back(0);
    if (!m) return { text };
    const ok = isNow(date.getFullYear(), date.getMonth()) && date.getDate() <= TODAY;
    return { text: text.replace(m[0], ' ').trim(), day: ok ? date.getDate() : null, badDate: !ok };
}

const PREP = /^(pakai|pake|pakek|pk|dari|via|lewat|lwt|ke|di)$/i;
const isContext = t => PREP.test(t) || FILLER.test(t) || isPaylater(t) || Object.hasOwn(ALIAS, t.toLowerCase()) || /^(kemarin|kemaren|kmrn|semalam|masuk)$/i.test(t);
// Memecah "nasi 10k, es teh 5k" jadi dua catatan. Mengembalikan null kalau tidak jelas mana harga yang benar.
function splitItems(text) {
    const t = normalize(text), tokens = tokenize(t);
    if (amountIdx(tokens).length < 2) return [t];
    if (/(^|\s)(diskon|disc|promo|total|totalnya|kembalian|jadi|jadinya|pp|dp|x|per|@)(\s|$)/i.test(t)) return null;
    const first = amountIdx(tokens)[0] === 0, out = [];
    let carry = '';
    for (const part of t.split(/[,;]\s+|,(?=[^\d\s])|\n|\s*\+\s*|\s+&\s+|(?:^|\s+)(?:sama|sm|ama|dan|trus|terus|trs|plus|lalu)\s+/i).filter(x => x && x.trim())) {
        const w = tokenize(part), at = amountIdx(w);
        if (!at.length) { if (first && out.length) out[out.length - 1] += ' ' + part; else carry += part + ' '; continue; }
        if (at.length === 1) { out.push(carry + part); carry = ''; continue; }
        const starts = at[0] === 0;
        if (!starts && !w.slice(at.at(-1) + 1).every(isContext)) return null;
        at.forEach((a, k) => {
            const last = k === at.length - 1;
            out.push(carry + (starts ? w.slice(a, last ? undefined : at[k + 1]) : w.slice(k ? at[k - 1] + 1 : 0, last ? undefined : a + 1)).join(' '));
            carry = '';
        });
    }
    if (carry && out.length) out[out.length - 1] += ' ' + carry.trim();
    return out;
}

function parse(raw) {
    const { text, day, badDate } = takeDate(normalize(raw));
    const p = parseWords(text);
    if (badDate) p.badDate = true;
    if (day) p.day = day;
    return p;
}
const MOVING = /^(pindah|pindahin|mindahin|dipindah|dipindahin|geser|oper|transfer|tf|topup|isi|isiin|ngisi|setor|nabung|kirim|ngirim|tarik|narik|ambil)$/;
function parseWords(text) {
    const tokens = tokenize(text);
    let best = -1, amount = 0;
    amountIdx(tokens).forEach(i => { const a = toAmount(tokens[i]); if (a > amount) { amount = a; best = i; } });
    // "reimburse masuk BCA" dan "andi bayar ke saya" itu uang masuk.
    const income = tokens.filter((_, i) => i !== best).some((t, i, a) => /^masuk$/i.test(t) && Object.hasOwn(ALIAS, (/^ke$/i.test(a[i + 1] || '') ? a[i + 2] || '' : a[i + 1] || '').toLowerCase()))
        || /\b(bayar|bayarin|transfer|tf|kirim|ngirim|kirimin|balikin|ngasih|kasih|ganti|gantiin)\b.*\bke\s+(saya|sy|gue|gw|gua|aku)\b/i.test(text);
    let rest = tokens.filter((_, i) => i !== best);
    const meaningful = rest.filter(t => !FILLER.test(t));
    if (meaningful.length) rest = meaningful;
    // Tanpa angka, "semua" berarti seluruh utang (bayar paylater) atau seluruh saldo (pindah).
    const all = !amount && rest.some(t => ALL.test(t) || /^(lunasi|lunasin)$/i.test(t));
    if (all) rest = rest.filter(t => !ALL.test(t));
    const token = rest.find(isPaylater);
    // "mau bayar utang" tanpa nama siapa pun dianggap utang paylater. "bayar utang budi 50rb" tetap pengeluaran biasa.
    const implied = !token && rest.some(isPay) && rest.some(t => /^(utang|hutang|utangnya|hutangnya|cicilan)$/i.test(t))
        && rest.every(t => isPay(t) || isDebt(t) || /^(pakai|pake|dari|via)$/i.test(t) || Object.hasOwn(ALIAS, t.toLowerCase()));
    const paylater = !!token || implied, service = token ? serviceOf(token) : null;
    rest = rest.filter((t, i) => !isPaylater(t) && !(/^(pakai|pake|pakek|pk|dari|via|lewat|lwt)$/i.test(t) && isPaylater(rest[i + 1] || '')));
    // Pindah saldo: hanya kalau sisanya cuma nama wallet, supaya "transfer 50rb ke budi" tetap jadi pengeluaran.
    const low = rest.map(t => t.toLowerCase());
    const found = low.map((t, i) => Object.hasOwn(ALIAS, t) ? { w: ALIAS[t], prev: low[i - 1] } : null).filter(Boolean);
    const pull = low.some(t => /^(tarik|narik|ambil)$/.test(t)), between = found.length > 1 && low.includes('ke');
    const move = !paylater && found.length > 0 && (between || low.some(t => MOVING.test(t)))
        && low.every(t => Object.hasOwn(ALIAS, t) || MOVING.test(t) || /^(saldo|uang|duit|uangnya|duitnya|itu|atm|ke|dari)$/.test(t) || between && /^masukin$/.test(t));
    if (move) {
        const src = found.find(f => f.prev === 'dari'), dst = found.find(f => f.prev === 'ke');
        let from, to;
        if (pull && !dst) { to = 'Cash'; from = (src || found.find(f => f.w !== 'Cash') || found[0]).w; } // tarik tunai
        else if (found.length === 1) { from = src ? src.w : active; to = src ? active : found[0].w; }
        else { to = (dst || found.find(f => f !== src && (src || f !== found[0]))).w; from = (src || found.find(f => f.w !== to) || found[0]).w; }
        return { amount: all ? Math.max(balance(from), 0) : amount, all, cat: MOVE, from, to, name: from + ' ke ' + to };
    }
    let wallet = active;
    if (found.length) {
        wallet = found[0].w;
        rest = rest.filter((t, i) => !Object.hasOwn(ALIAS, low[i])
            && !(PREP.test(low[i]) && Object.hasOwn(ALIAS, low[i + 1] || '')));
    }
    let name = rest.join(' ');
    // "bayar paylater 50rb" = melunasi; "utang paylater 50rb" = utang bertambah; "listrik 50rb paylater" = belanja pakai paylater.
    const words = name.toLowerCase().split(' ').filter(Boolean);
    const onlyDebt = paylater && words.every(w => isPay(w) || isDebt(w));
    const pay = onlyDebt && (all || words.some(isPay));
    if (pay) return { cat: PAY, amount, all, service, wallet: found.length ? wallet : null };
    name = name.replace(/\s+(pakai|pake|pakek|pk|via|lewat|lwt)$/i, '');
    if (onlyDebt) name = 'utang paylater';
    if (income && !paylater) {
        const clean = name.replace(/\s+ke$/i, '').replace(/\s+masuk$/i, '');
        name = /^(uang|duit|saldo)?$/i.test(clean) ? 'uang masuk' : clean;
    }
    return { amount, paylater: service, needsService: paylater && !service, debtOnly: onlyDebt, name, wallet: paylater ? null : wallet,
        named: paylater || found.length > 0, ...(income && !paylater ? { cat: 'Pemasukan' } : {}) };
}

// "bayar gaji art" atau "kasih bonus" itu uang keluar, walaupun ada kata gaji/bonus.
const OUT = /^(bayar|bayarin|beli|beliin|kasih|ngasih|kirim|transfer|tf|buat|traktir)$/;
const keyOf = name => name.toLowerCase().replace(/\b\d+\b/g, '').trim().replace(/\s+/g, ' ');
// Uang masuk atau keluar, ditebak dari siapa yang melakukan: "mama transfer" masuk, "transfer mama" keluar.
const PERSON = /^(mama|mamah|papa|papah|ibu|ibuk|bunda|bapak|bapa|ayah|bu|pak|suami|istri|ortu|temen|teman|kakak|kak|adek|adik|om|tante|nenek|kakek|pacar|anak|tetangga|sodara|saudara|kantor|bos)$/;
function direction(words) {
    const at = re => words.findIndex(w => re.test(w));
    const person = at(PERSON), give = at(/^(ngasih|kasih|transfer|tf|kirim|ngirim|kirimin|transferin)$/);
    if (at(/^(dikasihkan|dikasihin)$/) >= 0) return 'out';
    if (person >= 0 && give > person) return 'in';
    if (/^(uang|duit)$/.test(words[0]) && /^(dari|dr)$/.test(words[1] || '')) return 'in';
    return null;
}
// Pinjam-meminjam sama orang. Uangnya pindah, tapi bukan belanja dan bukan pendapatan.
// lend: dia ngutang ke lu, lendback: dia bayar, borrow: lu ngutang, repay: lu bayar, credit: beli dulu bayar nanti.
function loanOf(name, all) {
    let w = name.toLowerCase().split(/\s+/).filter(Boolean);
    const why = w.findIndex(x => /^(buat|untuk|utk|bwt|karena|krn)$/.test(x));
    if (why > 0) w = w.slice(0, why);
    const LEND = /^(minjemin|minjamin|pinjemin|pinjamin|meminjamkan|ngutangin|utangin|hutangin|nalangin|talangin|dipinjem|dipinjam)$/, BORROW = /^(pinjem|pinjam|minjem|minjam|ngutang|berutang|dipinjemin|dipinjamin|ditalangin)$/;
    const BACK = /^(balikin|kembaliin|kembalikan|mengembalikan|ngembaliin|dibalikin)$/, DEBT = /^h?utang(nya)?$/, PAYV = /^(bayar|bayarin|lunasin|lunasi|nyicil|cicil|transfer|tf|kirim)$/;
    const NOISE = /^(uang|duit|uangnya|duitnya|ke|dari|dr|sama|ama|kepada|lagi|kasih|ngasih|sebesar|di|sisa|lunas)$/;
    const person = list => list.filter(x => ![LEND, BORROW, BACK, DEBT, PAYV, NOISE].some(re => re.test(x))).join(' ');
    const at = re => w.findIndex(x => re.test(x)), who = person(w), before = i => !!person(w.slice(0, i));
    const out = kind => ({ kind, person: (who || 'seseorang').replace(/(^|\s)[a-z]/g, c => c.toUpperCase()) });
    const place = /\b(warung|toko|warteg|kantin|kedai)\b/.test(who) || w.includes('di');
    if (at(LEND) >= 0 || /\bkasih (pinjem|pinjam)\b/.test(w.join(' '))) return out('lend');
    const b = at(BORROW), r = at(BACK), d = at(DEBT), p = at(PAYV);
    if (b >= 0) return before(b) ? out('lend') : out(w[b] === 'ngutang' && place ? 'credit' : 'borrow');
    if (r >= 0) return out(w[r] === 'dibalikin' || before(r) || w.includes('dari') || w.includes('dr') ? 'lendback' : 'repay');
    if (!who) return null;
    if (d >= 0 && p >= 0) return before(p) ? out('lendback') : who.split(' ').some(x => Object.hasOwn(dict, x)) && !payable(who) ? null : out('repay');
    if (d >= 0) return all && receivable(who) ? out('lendback') : all && payable(who) ? out('repay') : before(d) ? out('lend') : out(place ? 'credit' : 'borrow');
    if (p >= 0) return before(p) && receivable(who) ? out('lendback') : !before(p) && payable(who) ? out('repay') : null;
    return all && receivable(who) ? out('lendback') : all && payable(who) ? out('repay') : null;
}
// Selalu memberi jawaban. sure = false berarti cuma tebakan, jadi balasannya menyediakan tombol balik arah.
function categorize(name) {
    if (/^selisih(nya)?\b/i.test(name)) return { cat: 'Selisih', sure: true };
    const key = keyOf(name), words = key.split(' ');
    if (learned.has(key)) return { cat: learned.get(key), sure: true };
    const known = words.map(w => Object.hasOwn(dict, w) ? dict[w] : dict[w.replace(/nya$/, '')]).filter(Boolean);
    if (/^((uang|duit|saldo) )?masuk$|^(tambah|nambah|isi) (saldo|uang|duit)$/.test(key)) return { cat: 'Pemasukan', sure: true };
    const way = direction(words);
    if (way === 'in') return { cat: 'Pemasukan', sure: false };
    // Pemasukan didahulukan: "jual sepatu" itu uang masuk, bukan belanja.
    if (way !== 'out' && known.includes('Pemasukan') && !words.some(w => OUT.test(w))) return { cat: 'Pemasukan', sure: true };
    const cat = known.find(c => c !== 'Pemasukan');
    return cat ? { cat, sure: true } : { cat: 'Lainnya', sure: false };
}

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}

const ICONS = {
    Makanan: '<path d="M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4ZM6 2v2M10 2v2M14 2v2"/>',
    Transport: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3M8 14.500h.01M16 14.500h.01"/>',
    Belanja: '<path d="M2 3h3l2.600 12h11.400l2-8H6"/><circle cx="9" cy="20" r="1.300"/><circle cx="18" cy="20" r="1.300"/>',
    Tagihan: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',
    Hiburan: '<path d="M3 9V6h18v3a3 3 0 0 0 0 6v3H3v-3a3 3 0 0 0 0-6ZM14 6v2M14 11v2M14 16v2"/>',
    Pemasukan: '<path d="M17 7 7 17M17 17H7V7"/>',
    Lainnya: '<path d="M21 8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7ZM3.3 7 12 12l8.7-5M12 22V12"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M10.7 5.1A10 10 0 0 1 12 5c6.500 0 10 7 10 7a17 17 0 0 1-2.200 3.200M6.600 6.600A17 17 0 0 0 2 12s3.500 7 10 7a10 10 0 0 0 5.400-1.600M14.100 14.100a3 3 0 0 1-4.200-4.200M2 2l20 20"/>',
    wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h3"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    pencil: '<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    Gaji: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>',
    Bonus: '<path d="M4 11h16v10H4ZM3 7h18v4H3ZM12 7v14M12 7C9 7 7 6 7 4.5S10 2 12 7c2-5 5-4 5-2.5S15 7 12 7Z"/>',
    Jualan: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2c0 .5.2 1 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4ZM7.5 7.5h.01"/>',
    Dikasih: '<path d="M20.8 5.6a5.4 5.4 0 0 0-7.7 0L12 6.7l-1.1-1.1a5.4 5.4 0 0 0-7.7 7.7L12 22l8.8-8.7a5.4 5.4 0 0 0 0-7.7Z"/>',
    Refund: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" fill="none"/>',
    'Masuk lainnya': '<path d="M17 7 7 17M17 17H7V7" fill="none"/>',
    'Selisih lebih': '<path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01" fill="none"/>',
    Selisih: '<path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01" fill="none"/>',
    people: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    camera: '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    swap: '<path d="M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2c0 .5.2 1 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4Z"/><path d="M7.5 7.5h.01"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    alert: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/>'
};
// Saldo, utang, pemasukan, dan total disamarkan selama hidden aktif, termasuk di tooltip dan balasan chat.
let hidden = true;
const money = n => hidden ? '••••' : n.toLocaleString('id-ID');
// Jumlah belanja tetap terlihat; pemasukan, bayar utang, dan pindah saldo bisa membocorkan saldo.
const amt = i => i.cat in COLORS ? i.amount.toLocaleString('id-ID') : money(i.amount);
const rpm = n => hidden ? 'Rp ••••' : rp(n);
function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [k, v] of Object.entries({ class: 'i', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true })) svg.setAttribute(k, v);
    svg.innerHTML = ICONS[name];
    return svg;
}
// Tombol bersimbol. Namanya tetap ada untuk pembaca layar dan muncul saat kursor diarahkan.
function sym(label, ...content) {
    const b = el('button', 'chip sym');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.append(...content);
    return b;
}
function badge(name, color) {
    const b = el('span', 'badge');
    b.style.setProperty('--c', `var(--${color})`);
    if (name in COLORS || name in INCOME || name === 'cash') b.classList.add('tint');
    b.append(icon(name));
    return b;
}
const emo = cat => badge(cat, COLORS[cat] || INCOME[cat] || 'cin');
const mark = cat => cat === MOVE ? badge('swap', 'cn') : cat === PAY ? badge('card', 'cn') : cat === LOAN ? badge('people', 'cn') : emo(cat);
// Satu huruf depan; kalau ada yang sama (SPayLater, Sari), dua huruf untuk yang belakangan.
const initials = names => names.map((n, k) => names.slice(0, k).some(o => o !== n && o[0].toUpperCase() === n[0].toUpperCase()) ? n[0].toUpperCase() + n.slice(1, 2).toLowerCase() : n[0].toUpperCase());
function round(inner, name, n, part, cls = '') {
    const b = el('button', 'round ' + cls), disc = el('span', 'disc'), C = 2 * Math.PI * 26, len = Math.min(1, Math.max(0, part)) * C;
    b.type = 'button';
    b.title = name;
    disc.innerHTML = `<svg class="ring" viewBox="0 0 60 60" aria-hidden="true"><circle class="in" cx="30" cy="30" r="20" style="stroke:none"/><circle cx="30" cy="30" r="26"/>${len ? `<circle class="part" cx="30" cy="30" r="26" stroke-dasharray="${len} ${C}"/>` : ''}</svg>`;
    disc.append(typeof inner === 'string' ? el('span', '', inner) : inner);
    b.append(disc, el('span', 'name', name));
    if (n !== null) b.append(el('b', !hidden && n < 0 ? 'minus' : '', (cls === 'owe' ? '-' : cls === 'lent' ? '+' : '') + money(n)));
    return b;
}
const num = n => el('small', '', money(n));
const source = w => w === 'Cash' ? badge('cash', 'cin') : el('span', '', w);
const MONTH = new Date().toLocaleDateString('id-ID', { month: 'short' });
const dayLabel = d => d + ' ' + MONTH;
// Yang dilihat berupa simbol, kalimat lengkapnya dibacakan pembaca layar.
function say(full, ...parts) {
    const box = el('span'), show = el('span', 'say');
    show.setAttribute('aria-hidden', true);
    show.append(...parts);
    box.title = full;
    box.append(el('span', 'sr', full), show);
    return box;
}
const num2 = (name, n) => el('small', '', name + ' ' + money(n));
const bold = t => el('b', '', t);
const tell = (...a) => $('reply').replaceChildren(say(...a));

const COLORS = { Makanan: 'c1', Transport: 'c2', Belanja: 'c3', Tagihan: 'c4', Hiburan: 'c5', Lainnya: 'c0', Selisih: 'c6' };
const INCOME = { Gaji: 'c1', Bonus: 'c4', Jualan: 'c3', Dikasih: 'c5', Refund: 'c2', 'Masuk lainnya': 'c0', 'Selisih lebih': 'c6' };
const LOAN = 'Utang-piutang';
let view = 'out'; // isi donut: 'out' pengeluaran, 'in' pendapatan
function incomeSource(name) {
    const w = name.toLowerCase().split(/\s+/).map(t => t.replace(/nya$/, '')), has = re => w.some(t => re.test(t));
    return has(/^(gaji|gajian|gajihan|upah|bayaran|honor|freelance|komisi)$/) ? 'Gaji' : has(/^(bonus|thr|menang)$/) ? 'Bonus' : has(/^(jual|jualan)$/) ? 'Jualan'
        : has(/^(refund|cashback|reimburse|reimbursement)$/) ? 'Refund' : has(/^(dikasih|dikasi|dikirimin|dikirim|kiriman|transferan|ngasih)$/) || has(PERSON) ? 'Dikasih' : 'Masuk lainnya';
}
const srcOf = i => i.src || incomeSource(i.name);
const isIn = i => i.cat === 'Pemasukan' || i.cat === LOAN && (i.kind === 'borrow' || i.kind === 'lendback');
const matches = (i, cat) => i.cat === cat || i.cat === 'Pemasukan' && srcOf(i) === cat;
const ROUND = 2 * Math.PI * 86, GAP = 2;
const sumOf = cat => items.reduce((s, i) => s + (matches(i, cat) ? i.amount : 0), 0);
const debtOf = v => SERVICES[v] + every().reduce((s, i) => s + (i.cat === PAY ? (i.service === v ? -i.amount : 0) : i.paylater === v ? i.amount : 0), 0);
const payer = i => i.paylater || i.wallet || i.credit;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const loanSum = (who, plus, minus) => every().reduce((s, i) => i.cat === LOAN && same(i.person, who) ? s + (i.kind === plus ? i.amount : i.kind === minus ? -i.amount : 0) : s, 0);
const rawReceivable = who => loanSum(who, 'lend', 'lendback'); // dia ngutang ke lu
const rawPayable = who => loanSum(who, 'borrow', 'repay') + every().reduce((s, i) => s + (i.credit && same(i.credit, who) ? i.amount : 0), 0); // lu ngutang ke dia
const receivable = who => Math.max(0, rawReceivable(who)), payable = who => Math.max(0, rawPayable(who));
const people = () => [...new Set(every().map(i => i.cat === LOAN ? i.person : i.credit).filter(Boolean))].filter((p, k, all) => all.findIndex(q => same(p, q)) === k);
const owed = () => Object.keys(SERVICES).filter(v => debtOf(v) > 0);
const debt = () => Object.keys(SERVICES).reduce((s, v) => s + Math.max(0, debtOf(v)), 0);
const balance = w => every().reduce((s, i) => {
    if (i.cat === MOVE) return s + (i.to === w ? i.amount : 0) - (i.from === w ? i.amount : 0);
    if (i.wallet !== w) return s;
    return s + (isIn(i) ? i.amount : -i.amount);
}, WALLETS[w]);
const cash = () => Object.keys(WALLETS).reduce((s, w) => s + balance(w), 0);
const todayOf = cat => items.reduce((s, i) => s + (i.day === TODAY && (cat ? matches(i, cat) : view === 'in' ? i.cat === 'Pemasukan' : i.cat in COLORS) ? i.amount : 0), 0);
const spent = () => Object.keys(COLORS).reduce((s, c) => s + sumOf(c), 0);
const shown = () => view === 'in' ? INCOME : COLORS;
const viewTotal = () => view === 'in' ? sumOf('Pemasukan') : spent();
const viewSum = cat => cat in shown() ? sumOf(cat) : 0;

const segs = {};
for (const [cat, color] of Object.entries({ ...COLORS, ...INCOME })) {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, v] of Object.entries({ class: 'seg', cx: 100, cy: 100, r: 86 })) c.setAttribute(k, v);
    c.style.stroke = `var(--${color})`;
    c.style.strokeDasharray = `0 ${ROUND}`;
    $('ring').append(c);
    segs[cat] = c;
}
// Area klik tak terlihat di atas donut: lebih tebal, dan potongan kecil dilebarkan supaya gampang kena.
const hits = {};
for (const cat of Object.keys({ ...COLORS, ...INCOME })) {
    const h = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, v] of Object.entries({ class: 'hit', cx: 100, cy: 100, r: 82, role: 'button', tabindex: 0 })) h.setAttribute(k, v);
    h.onclick = () => pick(cat);
    h.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(cat); } };
    h.onpointerenter = h.onfocus = () => focusOn(cat);
    h.onpointerleave = h.onblur = () => focusOn(selected);
    hits[cat] = h;
}
function drawHits(total) {
    let start = 0;
    const R = 82, C = 2 * Math.PI * R, MIN = 30;
    for (const [cat, h] of Object.entries(hits)) {
        const full = total ? viewSum(cat) / total * C : 0, len = Math.min(Math.max(full, MIN), C);
        h.style.strokeDasharray = `${len} ${C - len}`;
        h.style.strokeDashoffset = -(start - (len - full) / 2);
        h.style.display = full ? '' : 'none';
        h.setAttribute('aria-label', cat + ' ' + rpm(sumOf(cat)));
        h.setAttribute('aria-pressed', cat === selected);
        start += full;
    }
    // Yang paling kecil ditaruh paling atas. Urutan hanya diubah kalau perlu, supaya fokus tidak hilang.
    const order = Object.keys(hits).sort((a, b) => viewSum(b) - viewSum(a)).map(c => hits[c]);
    const now = [...$('ring').querySelectorAll('.hit')];
    if (order.some((h, i) => h !== now[i])) $('ring').append(...order);
}

function pick(cat) { selected = selected === cat ? null : cat; render(); if (selected) $('details').scrollIntoView({ block: 'nearest' }); }

function focusOn(cat) {
    const value = cat ? sumOf(cat) : viewTotal();
    $('c-label').replaceChildren(...(cat ? [mark(cat), cat] : [icon('calendar'), MONTH]));
    $('c-label').title = cat || (view === 'in' ? 'Masuk bulan ini' : 'Keluar bulan ini');
    $('v-out').setAttribute('aria-pressed', view === 'out');
    $('v-in').setAttribute('aria-pressed', view === 'in');
    $('c-today').textContent = dayLabel(TODAY) + ': ' + rpm(todayOf(cat));
    $('c-total').textContent = rpm(value);
    $('c-total').classList.toggle('long', rpm(value).length > 12);
    for (const [c, seg] of Object.entries(segs)) seg.classList.toggle('dim', !!cat && cat in segs && c !== cat);
}

function render() {
    items.forEach(i => i.day ??= TODAY);
    if (selected && !sumOf(selected)) selected = null;
    const total = viewTotal(), cats = Object.keys(shown()).filter(sumOf);
    let start = 0;
    for (const [cat, seg] of Object.entries(segs)) {
        const full = total ? viewSum(cat) / total * ROUND : 0;
        const len = full ? Math.max(full - (cats.length > 1 ? GAP : 0), 1) : 0;
        seg.style.strokeDasharray = `${len} ${ROUND - len}`;
        seg.style.strokeDashoffset = -start;
        seg.style.visibility = full ? 'visible' : 'hidden';
        start += full;
    }
    drawHits(total);
    focusOn(selected);
    $('cash').textContent = rpm(cash());
    $('cash').classList.toggle('minus', cash() < 0);
    const wallets = Object.keys(WALLETS), held = wallets.reduce((s, w) => s + Math.max(0, balance(w)), 0), short = initials(wallets);
    $('wallets').replaceChildren(...wallets.map((w, k) => {
        const b = round(w === 'Cash' ? icon('cash') : short[k], w, balance(w), held ? balance(w) / held : 0);
        b.setAttribute('aria-label', w + ' ' + rpm(balance(w)));
        b.setAttribute('aria-pressed', w === active);
        b.onclick = () => { active = w; render(); };
        return b;
    }));
    const add = round(icon('plus'), '', null, 0, 'add');
    add.title = 'Tambah wallet';
    add.setAttribute('aria-label', 'Tambah wallet');
    add.onclick = () => openWallet();
    $('wallets').append(add);
    const owing = debt() + people().reduce((s, who) => s + payable(who), 0);
    $('debt').textContent = owing > 0 ? '-' + rpm(owing) : '';
    $('debt').title = 'Semua utang lu';
    // Merah: utang lu, garisnya porsi dari semua utang. Hijau: orang yang ngutang ke lu.
    const loans = [
        ...owed().map(v => ({ name: v, n: debtOf(v), label: 'Utang ' + v, go: () => payFlow({ service: v }) })),
        ...people().filter(payable).map(who => ({ name: who, n: payable(who), label: 'Utang ke ' + who, text: 'bayar utang ke ' + who })),
        ...people().filter(receivable).map(who => ({ name: who, n: receivable(who), label: who + ' ngutang', text: who + ' bayar utang', lent: true }))
    ], marks = initials(loans.map(l => l.name));
    $('services').replaceChildren(...loans.map((l, k) => {
        const b = round(marks[k], l.name, l.n, l.lent ? 1 : l.n / owing, l.lent ? 'lent' : 'owe');
        b.title = l.label;
        b.setAttribute('aria-label', l.label + ' ' + rpm(l.n) + ', catat pembayaran');
        b.onclick = l.go || (() => { pending = null; needName = null; handle(l.text); });
        return b;
    }));

    $('legend').replaceChildren();
    for (const cat of [PAY].filter(sumOf)) { // pindah saldo cuma ada di daftar revisi
        const b = sym(cat + ' ' + rpm(sumOf(cat)));
        b.classList.add('key');
        b.classList.add('wide');
        b.append(mark(cat), num(sumOf(cat)));
        b.setAttribute('aria-pressed', cat === selected);
        b.onclick = () => { pick(cat); };
        $('legend').append(b);
    }

    $('details').replaceChildren();
    for (const item of items.filter(i => matches(i, selected)).reverse()) {
        const b = el('button', 'item');
        b.append(el('span', '', item.name));
        if (item.cat !== MOVE) { const t = el('span', 'tag'); t.append(source(payer(item))); b.append(t); }
        if (item.day !== TODAY) b.append(el('span', 'tag', dayLabel(item.day)));
        b.append(el('span', 'amt', amt(item)));
        b.onclick = () => openEdit(item);
        $('details').append(b);
    }
    store.save();
}

let lastUndo = null;
// Tetap dicatat, tapi diberi tahu kalau wallet-nya jadi minus.
function warnMinus(list) {
    const out = new Set(list.filter(i => !isIn(i)).map(i => i.cat === MOVE ? i.from : i.wallet).filter(Boolean));
    for (const w of out) if (balance(w) < 0) { const n = el('span', 'warn'); n.append(icon('alert'), ` ${w} nggak cukup`); $('reply').append(n); }
}
let lastMade = []; // yang baru dicatat, sasaran "eh tadi pake bca"
function saved(...list) {
    lastMade = list;
    const item = list[0], many = list.length > 1, sum = list.reduce((s, i) => s + i.amount, 0);
    const total = item.cat in COLORS ? sum.toLocaleString('id-ID') : money(sum);
    const name = bold((many ? 'paylater' : item.cat === PAY ? item.service : item.name) + ' ' + total);
    let text;
    if (many && !list.every(i => i.cat === PAY)) text = say(list.map(i => `${i.name} ${amt(i)} (${i.cat})`).join(', ') + ' udah dicatat', icon('check'), ...list.flatMap(i => [mark(i.cat), bold(i.name + ' ' + amt(i)), ...(guessed.has(i.id) ? [i.cat === 'Pemasukan' ? 'masuk' : 'keluar'] : [])]));
    else if (item.cat === MOVE) text = say(`${total} dipindah dari ${item.from} ke ${item.to}`, icon('check'), source(item.from), icon('right'), source(item.to), bold(total));
    else if (item.cat === PAY) {
        const left = many ? debt() : debtOf(item.service);
        text = say(`Bayar ${many ? 'semua paylater' : item.service} ${total} dari ${item.wallet}. Sisa ${item.wallet} ${rpm(balance(item.wallet))}, sisa utang ${rpm(left)}`,
            icon('check'), source(item.wallet), icon('right'), name, icon('card'), money(left));
    } else if (item.cat === LOAN) {
        const who = item.person, raw = /^lend/.test(item.kind) ? rawReceivable(who) : rawPayable(who), back = item.kind === 'lendback' || item.kind === 'repay';
        const note = item.kind === 'lend' ? 'ngutang ke lu' : item.kind === 'borrow' ? 'lu ngutang' : raw > 0 ? 'sisa ' + rpm(raw) : raw === 0 ? 'lunas' : 'utangnya belum pernah dicatat';
        const ends = isIn(item) ? [bold(who), icon('right'), source(item.wallet)] : [source(item.wallet), icon('right'), bold(who)];
        text = say(`${back ? 'Bayar utang' : 'Utang'} ${who} ${total}, ${note}. Bukan belanja atau pendapatan.`, icon('check'), ...ends, bold(total), note);
    } else if (item.cat === 'Pemasukan') text = say(`${item.name} ${total} masuk ke ${item.wallet}`, icon('check'), emo(srcOf(item)), name, srcOf(item), icon('right'), source(item.wallet));
    else text = say(`${item.name} ${total} masuk ke ${item.cat}, dibayar pakai ${payer(item)}`, icon('check'), source(payer(item)), icon('right'), emo(item.cat), name, item.cat);
    const undo = sym('Urungkan', icon('undo'));
    undo.onclick = () => { items = items.filter(i => !list.includes(i)); $('reply').replaceChildren(); render(); $('msg').focus(); };
    lastUndo = undo;
    $('reply').replaceChildren(text, undo);
    if (item.day && item.day !== TODAY) text.lastChild.append(el('span', 'tag', dayLabel(item.day)));
    warnMinus(list);
    if (!many) {
        const fix = sym('Revisi', icon('pencil'));
        fix.onclick = () => openEdit(item);
        $('reply').append(fix);
        if (guessed.has(item.id)) {
            const to = item.cat === 'Pemasukan' ? 'Lainnya' : 'Pemasukan', label = to === 'Pemasukan' ? 'uang masuk' : 'uang keluar';
            const flip = sym('Salah, ini ' + label, icon('swap'), el('small', '', label));
            flip.onclick = () => { learned.set(keyOf(item.name), to); setCat(item, to); render(); saved(item); };
            $('reply').append(flip);
        }
        offerDiff(item);
        if (unplaced.has(item.id) && item.cat === 'Pemasukan') {
            const others = Object.keys(WALLETS).filter(w => w !== item.wallet);
            for (const w of (others.length ? others : ['BCA', 'GoPay']).slice(0, 4)) {
                const b = sym('Masuk ke ' + w, icon('right'), source(w));
                b.onclick = () => { const born = Object.hasOwn(WALLETS, w) ? null : bornWallet(w); unplaced.delete(item.id); applyChange([item], { wallet: w }); undoBorn(born); };
                $('reply').append(b);
            }
        }
    }
}

// --- biaya admin. Pindah saldo bukan pengeluaran, cuma adminnya.
let adminFor = null; // pindah saldo yang adminnya sedang ditanya
const NO_ADMIN = /\b(?:tanpa|gratis|bebas|ga|gak|nggak|ngga|tidak|no)\s+(?:(?:ada|kena|pake|pakai)\s+)?(?:biaya\s+)?admin(?:nya)?\b/i;
const ADMIN = /(?:[,+]\s*|\b(?:plus|sama|dan|kena|ada|pake|pakai|potong|kepotong)\s+)*\b(?:biaya\s+)?admin(?:nya)?(?:\s+(?:rp\.?\s*)?(\d[\d.,]*\s*(?:rb|ribu|k)?)\b)?/i;
function addAdmin(move, amount) {
    const fee = { id: nextId++, name: 'admin ' + move.to, amount, cat: 'Tagihan', wallet: move.from, day: move.day };
    items.push(fee);
    adminFor = null;
    render();
    saved(fee);
}
function askAdmin(move) {
    adminFor = move;
    $('reply').append(say('Ada biaya admin? Berapa? Kalau nggak ada, abaikan aja.', bold('Admin berapa?')));
    for (const n of [0, 2500, 6500]) {
        const b = sym(n ? 'Admin ' + rp(n) : 'Nggak ada admin', el('small', '', n ? n.toLocaleString('id-ID') : 'Nggak ada'));
        b.onclick = () => { if (n) return addAdmin(move, n); adminFor = null; saved(move); };
        $('reply').append(b);
    }
}
function adminAnswer(text) {
    const move = adminFor, t = text.toLowerCase().trim();
    adminFor = null;
    if (!move || !items.includes(move)) return false;
    if (/^(0|nggak|ngga|enggak|gak|ga|tidak|no|gratis|nggak ada|ngga ada|gak ada|ga ada|gaada|tidak ada)$/.test(t) || NO_ADMIN.test(t)) { $('msg').value = ''; saved(move); return true; }
    const words = tokenize(normalize(t)).filter(w => !FILLER.test(w) && !/^(admin|adminnya|biaya|kena|ada)$/.test(w)), n = words.length === 1 ? toAmount(words[0]) : null;
    if (!n) return false;
    $('msg').value = '';
    addAdmin(move, n);
    return true;
}
// Semua pindah saldo lewat sini: "pindah 100rb bca ke gopay admin 2500"
function moveCommand(text) {
    const free = NO_ADMIN.test(text), fee = !free && text.match(ADMIN), clean = text.replace(free ? NO_ADMIN : ADMIN, ' ').replace(/\s+/g, ' ').trim();
    const parts = splitItems(clean), p = parts?.length === 1 ? parse(parts[0]) : null;
    if (!p || p.cat !== MOVE || !p.amount || p.badDate || p.from === p.to) return false;
    const amount = fee && fee[1] ? toAmount(fee[1].replace(/\s+/g, '')) : 0;
    record([p]);
    const move = items.at(-1);
    if (!amount) { if (!free) askAdmin(move); return true; }
    addAdmin(move, amount);
    saved(move, items.at(-1));
    return true;
}

// Pertanyaan yang belum dijawab. Tidak ada yang disimpan sampai semua jawabannya lengkap.
let pending = null;
function ask(question, options, next) {
    pending = next;
    $('msg').value = '';
    $('reply').replaceChildren(question, ...options.map(([label, parts, value, off]) => {
        const b = sym(label, ...parts);
        b.disabled = !!off;
        b.onclick = () => next(value);
        return b;
    }));
    const cancel = sym('Batal', icon('x'));
    cancel.onclick = () => { pending = null; $('reply').replaceChildren(); };
    $('reply').append(cancel);
    $('msg').focus();
}

function payFlow(d) {
    stopAsking();
    const again = extra => payFlow({ ...d, ...extra });
    const list = owed();
    pending = null;
    if (!list.length) { tell('Utang paylater udah lunas', icon('check'), icon('card'), bold('0')); return; }
    if (d.service && d.service !== '*' && debtOf(d.service) <= 0) { tell('Nggak ada utang di ' + d.service, icon('check'), icon('card'), bold(d.service + ' 0')); return; }
    if (!d.service) {
        if (list.length === 1) d.service = list[0];
        else if (d.all) d.service = '*';
        else return ask(say('Bayar paylater yang mana?', icon('card'), bold('Utang apa?')), list.map(v => [v + ' ' + rpm(debtOf(v)), [num2(v, debtOf(v))], { service: v }]), again);
    }
    const max = d.service === '*' ? debt() : debtOf(d.service), label = d.service === '*' ? 'semua paylater' : d.service;
    if (d.all) d.amount = max;
    if (!d.amount || d.amount > max) {
        const owe = money(max), name = d.service === '*' ? 'paylater' : label;
        const q = d.amount ? say(`Utang ${label} cuma ${rpm(max)}. Mau bayar berapa?`, icon('alert'), icon('card'), `${name} ${owe}`, bold('Bayar berapa?'))
            : say(`Utang ${label} ${rpm(max)}. Mau bayar berapa?`, icon('card'), `${name} ${owe}`, bold('Bayar berapa?'));
        d.amount = 0;
        return ask(q, [['Lunasin ' + rpm(max), [num2('semua', max)], { amount: max }]], again);
    }
    if (!d.wallet || balance(d.wallet) < d.amount) {
        const pay = (d.service === '*' ? 'paylater' : label) + ' ' + money(d.amount);
        const q = d.wallet ? say(`Saldo ${d.wallet} cuma ${rpm(balance(d.wallet))}, nggak cukup buat ${rpm(d.amount)}. Pakai wallet apa?`, icon('alert'), source(d.wallet), `${money(balance(d.wallet))} < ${money(d.amount)}`, bold('Pakai apa?'))
            : say(`Bayar ${label} ${rpm(d.amount)} dari mana?`, icon('wallet'), pay, bold('Pakai apa?'));
        d.wallet = null;
        return ask(q, Object.keys(WALLETS).map(w => [w + ' ' + rpm(balance(w)), w === 'Cash' ? [source(w), num(balance(w))] : [num2(w, balance(w))], { wallet: w }, balance(w) < d.amount]), again);
    }
    const made = (d.service === '*' ? list : [d.service]).map(v => ({
        id: nextId++, ...(d.income ? { day: d.income.day } : {}), name: 'bayar ' + v, cat: PAY, service: v, wallet: d.wallet, amount: d.service === '*' ? debtOf(v) : d.amount
    }));
    items.push(...made);
    $('msg').value = '';
    render();
    saved(...(items.includes(d.income) ? [d.income] : []), ...made);
}

// Jawaban singkat seperti "bca", "50rb", atau "semua". Kalimat lain dianggap catatan baru.
function shortAnswer(text) {
    const out = {};
    const tokens = tokenize(text.toLowerCase()).filter(t => !FILLER.test(t));
    for (const t of tokens) {
        if (toAmount(t)) { out.amount = toAmount(t); out.all = false; }
        else if (Object.hasOwn(ALIAS, t)) out.wallet = ALIAS[t];
        else if (isPaylater(t) && serviceOf(t)) out.service = serviceOf(t);
        else if (t === 'shopee') out.service = 'SPayLater';
        else if (ALL.test(t) || /^(lunasi|lunasin)$/.test(t)) out.all = true;
        else if (!/^(pakai|pake|pakek|pk|dari|via|lewat|bayar|bayarnya|pakenya|pakainya|harganya|yang|di)$/.test(t)) return null;
    }
    return Object.keys(out).length ? out : null;
}

const stopAsking = () => { needName = null; };
function setCat(item, cat) {
    item.cat = cat;
    if (cat === 'Pemasukan') { item.paylater = false; item.wallet ??= active; }
}

const unplaced = new Set(); // pemasukan yang walletnya tidak disebut
const guessed = new Set(); // id catatan yang arah uangnya cuma tebakan
function record(list) {
    if (list.some(p => p.needsService)) {
        const open = owed();
        const fill = v => list.map(p => p.needsService ? { ...p, paylater: v, needsService: false } : p);
        if (open.length !== 1) return ask(say('Pakai paylater yang mana?', bold(list.filter(p => p.needsService).map(p => p.name).join(', ')), icon('card'), bold('Paylater apa?')), Object.keys(SERVICES).map(v => [v, [el('small', '', v)], { service: v }]),
            a => record(a.service ? fill(a.service) : list));
        list = fill(open[0]);
    }
    pending = null;
    const made = list.map(({ needsService, debtOnly, named, all, ...data }) => {
        if (debtOnly) data.name = 'utang ' + data.paylater;
        const item = { id: nextId++, ...data };
        const loan = !item.paylater && (!data.cat || data.cat === 'Pemasukan') && !learned.has(keyOf(data.name)) && loanOf(data.name);
        if (loan && loan.kind === 'credit') { // beli dulu bayar nanti: belanja, tapi wallet belum berkurang
            const c = categorize(data.name).cat;
            return Object.assign(item, { cat: c === 'Pemasukan' ? 'Lainnya' : c, wallet: null, credit: loan.person });
        }
        if (loan) return Object.assign(item, { cat: LOAN, ...loan });
        const guess = data.cat ? { cat: data.cat, sure: true } : categorize(data.name);
        setCat(item, item.paylater && guess.cat === 'Pemasukan' ? 'Lainnya' : guess.cat);
        if (!guess.sure && !item.paylater) guessed.add(item.id);
        if (item.cat === 'Pemasukan' && !named && !item.src) unplaced.add(item.id);
        return item;
    });
    items.push(...made);
    $('msg').value = '';
    render();
    saved(...made);
}

// --- reset: hapus catatan bulan ini atau semuanya
function doReset(all) {
    const was = { items, past, active, opened: [...opened], start: { ...WALLETS } };
    pending = null; needName = null; adminFor = null; lastMade = []; selected = null;
    items = [];
    if (all) {
        past = []; active = 'Cash'; opened.clear();
        for (const w of Object.keys(WALLETS)) WALLETS[w] = 0;
    } else for (const w of Object.keys(WALLETS)) if (!WALLETS[w] && !balance(w)) opened.delete(w); // uang pertama berikutnya dihitung uang awal lagi
    $('msg').value = '';
    render();
    const undo = sym('Balikin', icon('undo'), el('small', '', 'Balikin'));
    undo.onclick = () => {
        items = was.items.concat(items); past = was.past; active = was.active;
        was.opened.forEach(w => opened.add(w));
        for (const w of Object.keys(was.start)) WALLETS[w] = was.start[w];
        $('reply').replaceChildren(); render(); $('msg').focus();
    };
    lastUndo = undo;
    const what = all ? 'Semua catatan' : 'Catatan ' + MONTHS[NOW.getMonth()];
    $('reply').replaceChildren(say(what + ' udah dihapus', icon('trash'), bold(what), 'udah dihapus'), undo);
}
function askReset(only) {
    const total = every().length;
    stopAsking();
    if (!total && !Object.values(WALLETS).some(Boolean)) { pending = null; $('msg').value = ''; return tell('Belum ada catatan', icon('check'), bold('Belum ada catatan')); }
    const month = MONTHS[NOW.getMonth()], choice = (label, n, value) => [`Hapus ${label}, ${n} catatan`, [el('small', '', `${label} (${n})`)], value, value.month && !n];
    const options = [...(only === 'all' ? [] : [choice(month + ' aja', items.length, { month: true })]), ...(only === 'month' ? [] : [choice('Semuanya', total, { all: true })])];
    const next = a => a.month ? doReset(false) : a.all && only !== 'month' ? doReset(true) : askReset(only);
    resetting = next;
    ask(say('Catatan mana yang mau dihapus?', icon('trash'), bold('Hapus yang mana?')), options, next);
}
let resetting = null;
function resetCommand(text, waiting) {
    const t = text.toLowerCase().trim(), month = /\b(bulan|bln)\s+(ini|itu)\b/.test(t) || t.split(/\s+/).includes(MONTHS[NOW.getMonth()].toLowerCase());
    if (waiting && waiting === resetting && /^(bulan ini|bulan itu)$/.test(t)) { waiting({ month: true }); return true; }
    if (!/^(tolong\s+)?(reset|riset|mulai dari (nol|awal)|hapus (semua|semuanya)(\s+(catatan|data|duit|transaksi)(nya)?)?$)/.test(t) || tokenize(t).some(toAmount)) return false;
    askReset(month ? 'month' : /\b(semua|semuanya|nol|awal)\b/.test(t) ? 'all' : null);
    return true;
}

// --- tambah wallet
const IDEAS = ['BCA', 'GoPay', 'Dana', 'OVO', 'ShopeePay', 'Mandiri', 'BRI', 'BNI', 'SeaBank', 'Jago'];
function walletProblem(name) {
    const a = aliasOf(name);
    if (!/[a-z]/i.test(name)) return 'Namanya harus ada hurufnya';
    if (Object.hasOwn(ALIAS, a) || Object.keys(WALLETS).some(w => aliasOf(w) === a)) return name + ' udah ada';
    if (Object.hasOwn(dict, a) || isPaylater(a) || toAmount(a) || Object.hasOwn(SLANG, a) || PREP.test(a) || FILLER.test(a) || ALL.test(a) || isPay(a) || isDebt(a) || PERSON.test(a) || /^(masuk|uang|duit|saldo|wallet|dompet|batal|undo|tarik|topup|kemarin|export|revisi|hapus)$/.test(a)) return 'Nama ini bentrok sama kata lain, coba yang lebih jelas';
    return null;
}
function openWallet(name = '', amount = 0) {
    $('w-name').value = name;
    $('w-amount').value = amount ? amount.toLocaleString('id-ID') : '';
    $('w-name').setCustomValidity(''); $('w-amount').setCustomValidity('');
    $('w-ideas').replaceChildren(...IDEAS.filter(n => !walletProblem(n)).map(n => {
        const b = el('button', 'chip', n);
        b.type = 'button';
        b.onclick = () => { $('w-name').value = n; $('w-name').setCustomValidity(''); $('w-amount').focus(); };
        return b;
    }));
    $('w-sheet').showModal();
    $(name ? 'w-amount' : 'w-name').focus();
}
function addWallet(name, amount) {
    WALLETS[name] = 0;
    ALIAS[aliasOf(name)] = name;
    pending = null; needName = null;
    render();
    const remove = () => { delete WALLETS[name]; opened.delete(name); delete ALIAS[aliasOf(name)]; if (active === name) active = 'Cash'; $('reply').replaceChildren(); render(); $('msg').focus(); };
    if (amount) {
        startWith(name, amount);
        const undo = lastUndo.onclick;
        lastUndo.onclick = () => { undo(); if (!every().some(i => [i.wallet, i.from, i.to].includes(name))) remove(); };
    } else {
        const undo = sym('Urungkan', icon('undo'));
        undo.onclick = remove;
        lastUndo = undo;
        $('reply').replaceChildren(say(`Wallet ${name} ditambah`, icon('check'), icon('wallet'), bold(name), 'ditambah'), undo);
    }
    if ($('parts').hidden) $('fold').click();
}
// "tambah wallet dana 200rb"
function walletCommand(text) {
    const m = text.match(/^(?:tambah|tambahin|nambah|nambahin|bikin|buat)\s+(?:wallet|dompet|rekening|rek)(?:\s+(.*))?$/i);
    if (!m) return false;
    const tokens = tokenize(m[1] || ''), at = amountIdx(tokens), amount = at.length ? toAmount(tokens[at.at(-1)]) : 0;
    const name = tokens.filter((t, i) => i !== at.at(-1) && !/^(saldo|saldonya|isi|isinya|baru)$/i.test(t)).join(' ').slice(0, 20);
    const title = IDEAS.find(n => aliasOf(n) === aliasOf(name)) || name.replace(/^[a-z]/, c => c.toUpperCase());
    $('msg').value = '';
    if (title && amount && !walletProblem(title)) addWallet(title, amount); else openWallet(title, amount);
    return true;
}
// "itu masuk ke bca" padahal BCA belum ada: langsung dibuat, isinya 0. Uangnya dari catatan itu sendiri, jadi tidak dobel.
function bornWallet(text) {
    const none = IDEAS.filter(n => !walletProblem(n)), vague = /^(Dana|Jago|Mandiri)$/, t = normalize(text); // "dana" dan "jago" juga kata biasa
    const find = (list, rx) => list.length ? t.match(new RegExp(rx.replace('#', list.join('|')), 'i')) : null;
    const m = find(none.filter(n => vague.test(n)), '\\b(?:pakai|pake|pakek|pk|via|lewat|dari|ke)\\s+(#)(?=\\s*$|\\s+[\\d,]|\\s+(?:ke|dari)\\b)') || find(none.filter(n => !vague.test(n)), '\\b(#)\\b');
    if (!m) return null;
    const name = IDEAS.find(n => n.toLowerCase() === m[1].toLowerCase());
    WALLETS[name] = 0; ALIAS[aliasOf(name)] = name;
    return name;
}
function dropWallet(name) {
    if (!Object.hasOwn(WALLETS, name) || WALLETS[name] || every().some(i => [i.wallet, i.from, i.to].includes(name))) return;
    delete WALLETS[name]; delete ALIAS[aliasOf(name)]; opened.delete(name);
    if (active === name) active = 'Cash';
    render();
}

function askCashless(next) {
    const list = Object.keys(WALLETS).filter(w => w !== 'Cash');
    if (!list.length) {
        const b = sym('Tambah wallet', icon('plus'), el('small', '', 'wallet'));
        b.onclick = () => openWallet();
        $('reply').replaceChildren(say('QRIS dan debit butuh wallet selain Cash. Tambah dulu ya, catatannya belum disimpan.', icon('alert'), icon('wallet'), bold('Tambah wallet dulu ya')), b);
        return;
    }
    ask(say('Pakai wallet apa?', icon('wallet'), bold('Pakai apa?')), list.map(w => [w + ' ' + rpm(balance(w)), [num2(w, balance(w))], { wallet: w }]),
        a => a.wallet ? next(a.wallet) : askCashless(next));
}

// --- koreksi lewat chat: "eh tadi bayarnya pake bca", "harusnya 5000", "bukan cash tapi gopay"
const STRONG = /^(salah|maksudnya|maksud|harusnya|seharusnya|ternyata|bukan|ganti|harganya|jumlahnya|totalnya|bayarnya|bayarnye|pakenya|pakainya|ralat|koreksi)$/;
const WEAK = /^(eh|eits|oh|tadi|td|itu|tuh|yang|yg|tapi|tp|jadi|jadinya|bayar|dibayar|uangnya|duitnya|masuk|masukin|kategori|kategorinya|lupa|nya|uang|duit|masuknya|taruh|taro|ditaruh|pindah|pindahin|dipindah|dipindahin|mindahin)$/;
const SHIFT = /^(pindah|pindahin|dipindah|dipindahin|mindahin)$/, PUT = /^(masuk|masukin|masuknya|taruh|taro|ditaruh|pindah|pindahin|dipindah|dipindahin|mindahin)$/;
// Setelah halaman dimuat ulang, "yang tadi" berarti catatan terbaru hari ini.
function recent() {
    const last = lastMade.filter(i => items.includes(i)), newest = items.at(-1);
    return last.length ? last : newest && newest.day === TODAY ? [newest] : [];
}
// Habis "gaji 6jt" lalu "masuk ke bca 6jt" atau "bca 6jt": uang yang sama, bukan pemasukan kedua.
function sameIncome(text) {
    const last = recent(), i = last[0], words = tokenize(normalize(text).toLowerCase()), at = amountIdx(words);
    if (last.length !== 1 || i.cat !== 'Pemasukan' || /^uang awal /.test(i.name) || at.length !== 1 || toAmount(words[at[0]]) !== i.amount) return false;
    const named = words.filter(w => Object.hasOwn(ALIAS, w)), names = i.name.toLowerCase().split(' ');
    if (named.length !== 1 || ALIAS[named[0]] === i.wallet) return false;
    if (!words.every((w, k) => k === at[0] || w === named[0] || FILLER.test(w) || PREP.test(w) || WEAK.test(w) && !SHIFT.test(w) || names.includes(w.replace(/nya$/, '')))) return false;
    $('msg').value = '';
    applyChange([i], { wallet: ALIAS[named[0]] });
    return true;
}
function correction(text) {
    const last = recent();
    if (!last.length) return false;
    const inc = last.length === 1 && last[0].cat === 'Pemasukan';
    const dated = takeDate(normalize(text)), words = tokenize(dated.text.toLowerCase());
    const raw = text.toLowerCase().split(/[\s,.]+/), strong = raw.some(w => STRONG.test(w)), cue = strong || raw.some(w => /^(eh|eits|tadi|td)$/.test(w));
    const at = amountIdx(words), change = {}, left = [];
    words.forEach((w, i) => {
        if (words[i - 1] === 'bukan') return; // "bukan cash tapi bca": cash diabaikan
        const cat = Object.keys(CATS).find(c => c.toLowerCase() === w);
        if (at.includes(i)) change.amount = toAmount(w);
        else if (Object.hasOwn(ALIAS, w)) change.wallet = ALIAS[w];
        else if (isPaylater(w) && serviceOf(w)) change.service = serviceOf(w);
        else if (cat) change.cat = cat;
        else if (!STRONG.test(w) && !WEAK.test(w) && !FILLER.test(w) && !PREP.test(w)) left.push(w.replace(/nya$/, ''));
    });
    if (dated.day) change.day = dated.day;
    const cashless = text.search(CASHLESS) >= 0 && !change.wallet && !change.service;
    if (!Object.keys(change).length && !cashless && !dated.badDate) return false;
    if (at.length > 1) return false;
    const onlyPlace = raw.some(w => PUT.test(w)) && change.wallet && Object.keys(change).length === 1; // "gajinya masukin ke bca"
    if (raw.some(w => SHIFT.test(w)) && (change.amount || !left.length && !inc || words.filter(w => Object.hasOwn(ALIAS, w)).length > 1)) return false; // ini pindah saldo
    // Tanpa kata koreksi, hanya "pake bca" saja yang dianggap koreksi. "eh tadi beli bakso 5000" tetap catatan baru.
    if (!cue && !onlyPlace && (change.amount || change.cat || change.day || dated.badDate || left.length)) return false;
    let target = last;
    if (left.length) {
        if (change.amount && !strong) return false;
        const hit = [...items].sort((a, b) => b.id - a.id).find(i => left.every(w => i.name.toLowerCase().split(' ').some(n => n.replace(/nya$/, '') === w)));
        if (!hit) return false;
        target = [hit];
    }
    $('msg').value = '';
    if (dated.badDate) { tell(`Tanggalnya di luar 1 sampai ${TODAY} ${MONTH}`, icon('alert'), icon('calendar'), bold(`cuma bisa 1–${TODAY} ${MONTH}`)); return true; }
    if (cashless) { askCashless(w => applyChange(target, { ...change, wallet: w })); return true; }
    applyChange(target, change);
    return true;
}
function applyChange(target, change) {
    pending = null;
    const fixed = target.some(i => i.cat === MOVE) && (change.wallet || change.service || change.cat)
        || target.some(i => i.cat === PAY) && (change.service || change.cat)
        || target.length > 1 && (change.amount || change.cat)
        || target.some(i => i.cat === PAY && change.amount > debtOf(i.service) + i.amount)
        || target.some(i => isIn(i) || i.cat === LOAN) && change.service;
    if (fixed) return openRevise(target.length === 1 ? target[0].name : ''); // nggak bisa ditebak: buka daftar supaya dipilih sendiri
    const before = target.map(i => ({ ...i }));
    for (const i of target) {
        if (change.amount) i.amount = change.amount;
        if (change.day) i.day = change.day;
        if (change.wallet) { i.wallet = change.wallet; i.paylater = false; i.credit = null; }
        if (change.service) { i.paylater = change.service; i.wallet = null; i.credit = null; }
        if (change.cat) { setCat(i, change.cat); learned.set(keyOf(i.name), change.cat); guessed.delete(i.id); }
    }
    lastMade = target;
    render();
    const was = before[0], now = target[0], label = target.map(i => i.name + ' ' + amt(i)).join(', '), from = payer(was), to = payer(now);
    const undo = sym('Urungkan', icon('undo')), fix = sym('Revisi', icon('pencil'));
    undo.onclick = () => { target.forEach((i, k) => Object.assign(i, before[k])); $('reply').replaceChildren(); render(); $('msg').focus(); };
    fix.onclick = () => target.length === 1 ? openEdit(now) : openRevise();
    lastUndo = undo;
    const parts = [icon('check'), bold(label)];
    if (from !== to) parts.push(source(from), icon('right'), source(to));
    if (was.cat !== now.cat) parts.push(now.cat);
    if (was.day !== now.day) parts.push(el('span', 'tag', dayLabel(now.day)));
    $('reply').replaceChildren(say(`${label} dibenerin${from !== to ? `, dari ${from} jadi ${to}` : ''}`, ...parts, 'dibenerin'), undo, fix);
    warnMinus(target);
}

// --- cocokin saldo: selisihnya dicatat sebagai "Selisih"
// Belum pernah ada uang masuk ke wallet ini, jadi saldo yang disebut adalah uang awal, bukan selisih.
const firstTime = w => !opened.has(w) && !every().some(i => !i.old && (i.cat === MOVE ? i.to === w : i.wallet === w && isIn(i)));
function startWith(wallet, amount) { // uang awal dihitung sebagai pendapatan
    const item = { id: nextId++, name: 'uang awal ' + wallet, amount, wallet, day: TODAY, cat: 'Pemasukan' };
    opened.add(wallet);
    items.push(item);
    pending = null;
    $('msg').value = '';
    render();
    saved(item);
    const undo = lastUndo.onclick;
    lastUndo.onclick = () => { opened.delete(wallet); undo(); };
}
function reconcile(wallet, actual) {
    const diff = actual - balance(wallet);
    pending = null;
    $('msg').value = '';
    if (firstTime(wallet) && diff) {
        if (diff > 0) return startWith(wallet, diff);
        WALLETS[wallet] += diff; opened.add(wallet); // catatan versi lama kelebihan: disesuaikan, bukan pengeluaran bulan ini
        render();
        const undo = sym('Urungkan', icon('undo'));
        undo.onclick = () => { WALLETS[wallet] -= diff; opened.delete(wallet); $('reply').replaceChildren(); render(); };
        lastUndo = undo;
        $('reply').replaceChildren(say(`Saldo ${wallet} disesuaikan jadi ${rpm(actual)}`, icon('check'), source(wallet), bold(money(actual))), undo);
        return;
    }
    if (!diff) return tell(`Saldo ${wallet} udah cocok`, icon('check'), source(wallet), bold('udah cocok'));
    const item = { id: nextId++, name: 'selisih ' + wallet, amount: Math.abs(diff), wallet, day: TODAY, ...(diff < 0 ? { cat: 'Selisih' } : { cat: 'Pemasukan', src: 'Selisih lebih' }) };
    items.push(item);
    render();
    saved(item);
}
// --- selisih yang akhirnya ketahuan: catatannya menggantikan selisih, bukan menambah pengeluaran
const isExtra = i => i.cat === 'Pemasukan' && i.src === 'Selisih lebih';
const openDiffs = () => items.filter(i => i.cat === 'Selisih' || isExtra(i) || i.cat === 'Lainnya' && i.wallet && /^selisih\b/i.test(i.name)).sort((a, b) => b.id - a.id);
function takeFrom(diff, amount) { // mengembalikan cara membatalkannya
    const was = diff.amount;
    if (amount < was) diff.amount -= amount; else items = items.filter(i => i !== diff);
    return () => { diff.amount = was; if (!items.includes(diff)) items.push(diff); };
}
function settled(diff, made, restore) {
    render();
    saved(...made);
    const left = items.includes(diff) ? diff.amount : 0, note = left ? `sisa selisih ${isExtra(diff) ? money(left) : left.toLocaleString('id-ID')}` : 'selisih beres';
    lastUndo.onclick = () => { restore(); $('reply').replaceChildren(); render(); $('msg').focus(); };
    $('reply').append(el('span', 'tag', note));
}
// "selisih itu buat beli makan", "selisihnya buat parkir 5rb"
function explainDiff(text) {
    if (!/\bselisih/i.test(text) || /\b(harusnya|seharusnya|salah|bukan|ganti|hapus|revisi|edit|ubah|koreksi)\b/i.test(text)) return false;
    const rest = text.replace(/\b(selisih(nya)?|itu|tuh|yang|yg|tadi|td|ternyata|rupanya|akhirnya|inget|ingat|keinget|buat|untuk|utk|bwt|karena|gara-gara|gara2|kepake|kepakai|dipake|dipakai|jadi|jadinya|maksudnya|sebenernya|sebenarnya|eh|oh)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    const list = splitItems(rest)?.map(parse);
    if (!list || !list.some(p => p.name || p.cat === PAY || p.cat === MOVE)) return false;
    const first = list[0], loan = first.name && loanOf(first.name), guess = categorize(first.name || '');
    const wantIn = loan ? loan.kind === 'borrow' || loan.kind === 'lendback' : /\b(buat|untuk|utk|bwt|beli|bayar|jajan)\b/i.test(text) ? false : guess.sure ? guess.cat === 'Pemasukan' : null;
    const diff = openDiffs().find(i => (wantIn === null || isExtra(i) === wantIn) && (!first.named || first.wallet === i.wallet));
    if (!diff) { handle(rest); return true; } // nggak ada selisih yang cocok: catatan biasa
    const redo = full => { stay(full, icon('alert'), bold(full)); return true; };
    if (list.some(p => p.badDate)) return redo(`Tanggalnya cuma bisa 1–${TODAY} ${MONTH}`);
    if (list.some(p => p.cat === PAY || p.cat === MOVE || p.paylater || p.needsService)) return redo('Hapus selisihnya dulu, baru catat paylater atau pindah saldo');
    if (list.length === 1) first.amount ||= diff.amount;
    if (list.some(p => !p.amount || !p.name)) return redo('Tulis jumlahnya satu-satu ya');
    const sum = list.reduce((t, p) => t + p.amount, 0);
    if (sum > diff.amount) return redo(`Selisihnya cuma ${isExtra(diff) ? rpm(diff.amount) : rp(diff.amount)}`);
    const extra = isExtra(diff), undoTake = takeFrom(diff, sum), kept = items.length;
    record(list.map(p => {
        const c = categorize(p.name), cat = extra ? 'Pemasukan' : c.sure && c.cat !== 'Pemasukan' ? c.cat : 'Lainnya';
        return { ...p, all: false, wallet: diff.wallet, day: p.day || diff.day, ...(loanOf(p.name) ? {} : { cat }) };
    }));
    const made = items.slice(kept);
    settled(diff, made, () => { items = items.filter(i => !made.includes(i)); undoTake(); });
    return true;
}
// Dicatat biasa, tapi jumlahnya pas dengan selisih: tawarkan, jangan ditebak, karena bisa saja memang belanja baru.
function offerDiff(item) {
    if (!(item.cat in COLORS) || openDiffs().includes(item) || !item.wallet) return;
    const fits = openDiffs().filter(i => !isExtra(i) && i.amount === item.amount), diff = fits.find(i => i.wallet === item.wallet) || fits[0];
    if (!diff) return;
    const b = sym('Ini yang tadi jadi selisih', emo('Selisih'), el('small', '', 'ini selisih tadi'));
    b.onclick = () => {
        const wallet = item.wallet, undoTake = takeFrom(diff, item.amount);
        item.wallet = diff.wallet;
        settled(diff, [item], () => { item.wallet = wallet; undoTake(); });
    };
    $('reply').append(b);
}
// "saldo bca 250rb" atau "saldo bca sekarang 250.000"
function balanceCommand(text) {
    const w = tokenize(normalize(text).toLowerCase()).filter(t => !FILLER.test(t) && !/^(sekarang|skrg|skrng|tinggal|sisa|jadi|cuma|di|ada|isinya|asli|aslinya|uang|uangnya|duit|duitnya|punya|awal|awalnya|modal)$/.test(t));
    const bare = !/^saldo(nya)?$/.test(w[0]); // "cash 500rb" saja
    if (w.length !== (bare ? 2 : 3)) return false;
    const wallet = w.find(t => Object.hasOwn(ALIAS, t)), raw = w.find(t => /^\d/.test(t)), n = raw === '0' ? 0 : toAmount(raw || '');
    if (n === null) return false;
    const idea = !wallet && IDEAS.find(x => w.includes(aliasOf(x)) && !walletProblem(x));
    if (idea) { $('msg').value = ''; addWallet(idea, n); return true; }
    if (!wallet) return false;
    if (bare) {
        if (!n || !firstTime(ALIAS[wallet])) return false;
        startWith(ALIAS[wallet], n);
        return true;
    }
    reconcile(ALIAS[wallet], n);
    return true;
}

// --- foto struk dan screenshot saldo. Fotonya dibaca di perangkat ini, tidak dikirim ke mana-mana.
function numbersIn(line) {
    line = line.replace(/\d{1,4}([\/:-]\d{1,4})+/g, ' '); // tanggal dan jam
    return [...line.matchAll(/(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{3,9}(?:[.,]\d{2})?)(?!\d)/g)]
        .map(m => Number(m[1].replace(/[.,]\d{2}$/, '').replace(/\D/g, ''))).filter(n => n >= 100 && !(n >= 2020 && n <= 2049 && !/rp/i.test(line)));
}
function readPhotoText(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean), low = text.toLowerCase();
    const near = i => numbersIn(lines[i]).at(-1) ?? (lines[i + 1] && numbersIn(lines[i + 1]).at(-1)) ?? null;
    const alias = Object.keys(ALIAS).find(a => a !== 'cash' && a !== 'tunai' && new RegExp(`\\b(m-?)?${a.replace(/[^\p{L}\p{N} ]/gu, '.')}\\b`).test(low));
    const wallet = alias ? ALIAS[alias] : null;
    const most = keep => Math.max(0, ...lines.filter(keep).flatMap(numbersIn)) || null;
    const kind = /saldo|balance|m-?bca|rekening/.test(low) && !/kembali|kasir|struk|sub\s*total|qty/.test(low) ? 'saldo' : 'struk';
    if (kind === 'saldo') {
        const at = lines.findIndex((l, i) => /saldo|balance|efektif/i.test(l) && near(i) !== null);
        return { kind, amount: at >= 0 ? near(at) : most(() => true), wallet };
    }
    const skip = /sub\s*-?\s*total|item|qty|disc|diskon|hemat|tunai|cash|kembali|change|ppn|pajak|tax|poin|point/i;
    const totals = lines.map((l, i) => /grand|total|jumlah|tagihan|bayar/i.test(l) && !skip.test(l) && near(i) !== null ? i : -1).filter(i => i >= 0);
    const grand = totals.find(i => /grand|total\s*(bayar|belanja|harga)/i.test(lines[i]));
    const shop = (lines.find(l => (l.match(/[a-z]/gi) || []).length >= 4) || '').replace(/[^\p{L}\p{N}&' -]/gu, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 30).replace(/(^|\s)\p{L}/gu, c => c.toUpperCase());
    const votes = {};
    const vote = (t, n) => t.toLowerCase().split(/[^a-z-]+/).forEach(w => { const c = Object.hasOwn(dict, w) && dict[w]; if (c && c !== 'Pemasukan') votes[c] = (votes[c] || 0) + n; });
    vote(shop, 5);
    lines.slice(1).filter(l => !skip.test(l)).forEach(l => vote(l, 1));
    return { kind, amount: totals.length ? near(grand ?? totals.at(-1)) : most(l => !skip.test(l)), name: shop, cat: Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || null, wallet };
}
let ocr = null, photo = null;
function loadOcr() {
    return ocr ??= new Promise((ok, fail) => {
        const t = document.createElement('script');
        t.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
        t.integrity = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F';
        t.crossOrigin = 'anonymous';
        t.onload = () => Tesseract.createWorker('ind').then(ok, fail);
        t.onerror = () => fail(new Error('pembaca foto tidak bisa dimuat'));
        document.head.append(t);
    }).catch(e => { ocr = null; throw e; });
}
function drawPhoto() {
    const saldo = photo.kind === 'saldo';
    document.querySelectorAll('#p-kinds button').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === photo.kind));
    $('p-namebox').hidden = saldo;
    if (saldo && photo.wallet in SERVICES) photo.wallet = active;
    $('p-wallets').replaceChildren(...[...Object.keys(WALLETS), ...(saldo ? [] : Object.keys(SERVICES))].map(w => {
        const b = sym(w, w === 'Cash' ? source(w) : el('small', '', w));
        b.setAttribute('aria-pressed', w === photo.wallet);
        b.onclick = () => { photo.wallet = w; drawPhoto(); };
        return b;
    }));
    const n = $('p-amount').value.trim() === '0' ? 0 : readAmount($('p-amount').value), diff = n === null ? null : n - balance(photo.wallet);
    $('p-diff').hidden = !saldo || diff === null;
    if (saldo && diff !== null) $('p-diff').replaceChildren(`Di catatan ${rpm(balance(photo.wallet))}. `, el('b', '', diff ? `Selisih ${diff < 0 ? '-' : '+'}${rpm(Math.abs(diff))}` : 'Udah cocok'));
}
async function openPhoto(file) {
    if (!file || !file.type.startsWith('image/')) return;
    stopAsking(); pending = null;
    const mine = photo = { kind: 'struk', wallet: active, url: URL.createObjectURL(file) };
    $('p-pic').src = mine.url;
    $('p-name').value = ''; $('p-amount').value = ''; $('p-amount').setCustomValidity('');
    $('p-status').textContent = 'Lagi dibaca…';
    drawPhoto();
    $('p-sheet').showModal();
    try {
        const limit = new Promise((_, no) => setTimeout(() => no(new Error('kelamaan')), 90000));
        const text = await Promise.race([loadOcr().then(w => w.recognize(file)).then(r => r.data.text), limit]);
        if (photo === mine) fillPhoto(readPhotoText(text));
    } catch { if (photo === mine) $('p-status').textContent = 'Fotonya nggak kebaca. Isi sendiri ya.'; }
}
function fillPhoto(r) {
    photo.kind = r.kind; photo.cat = r.cat;
    if (r.wallet) photo.wallet = r.wallet;
    if (r.name && !$('p-name').value) $('p-name').value = r.name;
    if (r.amount && !$('p-amount').value) $('p-amount').value = r.amount.toLocaleString('id-ID');
    $('p-status').textContent = r.amount ? 'Cek dulu, udah bener?' : 'Angkanya nggak ketemu. Isi sendiri ya.';
    drawPhoto();
}

const CANCEL = /^(?:eh |ya |yah )?(?:batal(?:in|kan)?|cancel|undo|urungkan|(?:g|ga|gak|gk|nggak|ngga|enggak|tidak)\s*jadi)(?: (?:deh|aja|dong|ya|tadi|yang tadi|yg tadi))*$/i;
let needName = null;
function stay(full, ...parts) { tell(full, ...parts); $('msg').select(); } // teksnya dibiarkan supaya bisa dibetulkan

// "gaji masuk 6,9jt pake buat lunasin semua spaylater": dua kejadian. Uangnya masuk dulu, baru dipakai bayar.
function incomeThenPay(text) {
    const t = normalize(text);
    const m = t.match(/^(.+?)[\s,.;]+(?:(?:trus|terus|lalu|abis itu|habis itu|dan|langsung|mau|gue|gw|gua|duitnya|uangnya|duit|uang|dipake|dipakai|pake|pakai|buat|untuk|utk|nya)[\s,]+)*((?:bayar|bayarin|lunasin|lunasi|ngelunasin|ngelunasi|dilunasin|nutup|nutupin|nyicil|cicil)\b.*|(?<=\b(?:buat|untuk|utk)\s+)(?:(?:utang|hutang|semua|seluruh)\s+)*(?:(?:s|shopee|go|gopay)?paylat+er|kredivo|akulaku)\b.*)$/i);
    if (!m) return false;
    let left = m[1], right = m[2].replace(/^(ngelunasin|ngelunasi|dilunasin|nutup|nutupin)\b/i, 'lunasin');
    if (!/^(bayar|lunas|nyicil|cicil)/i.test(right)) right = 'bayar ' + right;
    const amounts = x => { const w = tokenize(x); return amountIdx(w).map(i => w[i]); };
    const bare = parse(left), name = bare.name.replace(/(^|\s)(masuk|baru|kan|cair|turun)(?=\s|$)/gi, ' ').trim() || 'uang masuk';
    if (bare.cat === MOVE || bare.cat === PAY || bare.badDate || loanOf(name) || categorize(name).cat !== 'Pemasukan' && bare.cat !== 'Pemasukan' && !/\bmasuk\b/i.test(left)) return false;
    const toDebt = parse(right).cat === PAY || tokenize(right).some(isPaylater), given = amounts(right);
    if (!amounts(left).length) {
        // "gaji masuk buat lunasin semua spaylater 6,9jt": yang dibayar sudah pasti (semua), jadi angkanya punya gaji.
        if (toDebt && given.length === 1 && tokenize(right).some(w => ALL.test(w) || /^lunas/i.test(w))) { left += ' ' + given[0]; right = tokenize(right).filter(w => w !== given[0]).join(' '); }
        else if (toDebt) {
            ask(say(`${name} berapa?`, icon('down'), name, bold('Masuknya berapa?')), [], a => a.amount ? incomeThenPay(left + ' ' + a.amount + ', ' + right) : incomeThenPay(text));
            return true;
        } else return false;
    }
    if (/\S\s+(?:bayar|bayarin|lunasin|lunasi)\b/i.test(right) && toDebt) { stay('Kebanyakan sekaligus, pembayarannya ditulis satu-satu ya', icon('alert'), bold('Bayarnya tulis satu-satu ya')); return true; }
    const income = { ...parse(left), name, cat: 'Pemasukan', paylater: null, needsService: false };
    if (!income.wallet) income.wallet = active;
    if (!toDebt) {
        const spend = splitItems(right)?.map(parse);
        if (!spend?.every(q => q.amount && q.name && !q.cat && !q.badDate)) return false;
        record([income, ...spend.map(q => q.named ? q : { ...q, wallet: income.wallet, day: q.day || income.day })]);
        return true;
    }
    const pay = parse(right);
    if (pay.cat !== PAY) return false;
    record([income]);
    const item = lastMade[0];
    payFlow({ ...pay, wallet: Object.keys(ALIAS).some(a => tokenize(right.toLowerCase()).includes(a)) ? pay.wallet : item.wallet, income: item });
    if (!lastMade.includes(item) || lastMade.length === 1) $('reply').append(el('span', 'tag', `${item.name} masuk ${amt(item)}`));
    return true;
}
function handle(text) {
    if (incomeThenPay(text)) return;
    if (moveCommand(text)) return;
    const parts = splitItems(text);
    const list = parts?.map(parse);
    const askAmount = () => {
        const tokens = tokenize(text), at = amountIdx(tokens), rest = tokens.filter((_, i) => !at.includes(i)).join(' ');
        const again = a => a.amount ? handle(rest + ' ' + a.amount) : askAmount();
        ask(say('Yang dibayar berapa?', bold(rest), bold('Jadinya berapa?')), at.map(i => toAmount(tokens[i])).map(n => [rp(n), [el('small', '', n.toLocaleString('id-ID'))], { amount: n }]), again);
    };
    if (!list || (list.length > 1 && list.some(p => !p.amount || (!p.name && p.cat !== PAY)))) return askAmount();
    if (list.some(p => p.badDate)) return stay(`Tanggalnya di luar 1 sampai ${TODAY} ${MONTH}, jadi belum dicatat`, icon('alert'), icon('calendar'), bold(`cuma bisa 1–${TODAY} ${MONTH}`));
    if (list.length > 1) {
        if (list.some(p => p.cat === PAY)) return stay('Bayar paylater ditulis sendiri ya, belum ada yang dicatat', icon('alert'), icon('card'), bold('Bayar paylater ditulis sendiri ya'));
        // Wallet atau tanggal yang cuma disebut di ujung berlaku untuk semuanya.
        const end = list.at(-1), before = list.slice(0, -1);
        if (end.named && end.cat !== MOVE && before.every(p => !p.named && p.cat !== MOVE)) before.forEach(p => Object.assign(p, { wallet: end.wallet, paylater: end.paylater, needsService: end.needsService, named: true }));
        const dated = list.filter(p => p.day);
        if (dated.length === 1) list.forEach(p => p.day = dated[0].day);
        const move = list.find(p => p.cat === MOVE);
        if (move) list.forEach(p => { if (p !== move && p.cat !== MOVE && !p.named) p.wallet = move.from; });
        // "jual sepatu 200rb, tas 100rb": dua-duanya dijual.
        if (/^jual(an)?\b/i.test(list[0].name)) before.slice(1).concat(end).forEach(p => { if (!/^jual/i.test(p.name) && !OUT.test(p.name.split(' ')[0].toLowerCase())) p.name = 'jual ' + p.name; });
    }
    const p = list[0];
    // QRIS atau debit tanpa nama wallet: pasti bukan Cash, jadi tanya daripada salah potong.
    if (text.search(CASHLESS) >= 0 && list.every(q => q.amount && q.name && !q.named && !q.cat) && active === 'Cash')
        return askCashless(w => record(list.map(q => ({ ...q, wallet: w }))));
    if (p.cat === PAY) return payFlow(p);
    if (list.some(q => q.cat === MOVE && q.from === q.to)) return stay('Dari wallet mana ke mana? Contoh: pindah 50rb bca ke gopay', icon('wallet'), bold('?'), icon('right'), icon('wallet'), bold('?'));
    if (p.cat === MOVE && p.all && !p.amount) return stay('Saldo ' + p.from + ' kosong', icon('alert'), source(p.from), bold('0'));
    const loan = list.length === 1 && p.cat !== MOVE && !p.paylater && loanOf(p.name, p.all), open = !loan ? 0 : loan.kind === 'lendback' ? receivable(loan.person) : loan.kind === 'repay' ? payable(loan.person) : 0;
    if (open && !p.amount) {
        const name = loan.kind === 'lendback' ? loan.person + ' bayar utang' : 'bayar utang ke ' + loan.person;
        const pay = (amount, wallet) => record([{ ...p, name, amount, wallet: wallet || p.wallet, all: false }]);
        if (p.all || /\b(semua|semuanya|lunas|lunasin|lunasi)\b/i.test(text)) return pay(open);
        const q = wallet => ask(say(`${name}, sisa ${rpm(open)}. Berapa?`, icon('people'), `${loan.person} ${money(open)}`, bold('Bayar berapa?')), [['Semua ' + rpm(open), [num2('semua', open)], { amount: open }]],
            a => a.all ? pay(open, a.wallet || wallet) : a.amount ? pay(a.amount, a.wallet || wallet) : q(a.wallet || wallet));
        return q();
    }
    if (!p.amount) {
        const again = a => {
            const full = text + (a.wallet ? ' pake ' + a.wallet : a.service ? ' pake ' + a.service : ''); // wallet yang disebut duluan tetap diingat
            return a.amount ? handle(full + ' ' + a.amount) : handle(full);
        };
        const q = () => say('Harganya berapa?', bold(p.name || text.trim()), bold('Berapa?'));
        return ask(q(), [], again);
    }
    if (!p.name) {
        ask(say('Buat apa?', bold(rp(p.amount)), bold('Buat apa?')), [], () => handle(text));
        needName = text;
        return;
    }
    record(list);
}

$('chat').onsubmit = e => {
    e.preventDefault();
    const text = $('msg').value.trim();
    if (!text) return;
    if (CANCEL.test(text)) {
        $('msg').value = '';
        if (pending) { pending = null; needName = null; $('reply').replaceChildren(); return; }
        if (lastUndo?.isConnected) { lastUndo.click(); tell('Yang tadi dibatalkan', icon('undo'), bold('dibatalkan')); }
        return;
    }
    if (adminAnswer(text)) return;
    const named = needName;
    needName = null;
    const answer = pending && !named && shortAnswer(text);
    if (answer) return pending(answer);
    const waiting = pending;
    pending = null;
    if (resetCommand(text, waiting) || exportCommand(text) || walletCommand(text)) return;
    const born = [], undoBefore = lastUndo;
    for (let w; (w = bornWallet(text));) born.push(w);
    run(text, named, waiting);
    if (lastUndo !== undoBefore) born.forEach(undoBorn); else if (!pending) born.forEach(dropWallet);
};
function undoBorn(name) {
    if (!name) return;
    const undo = lastUndo.onclick;
    lastUndo.onclick = () => { undo(); dropWallet(name); };
}
function run(text, named, waiting) {
    if (!waiting && !named && sameIncome(text)) return;
    if (balanceCommand(text)) return;
    if (!named && explainDiff(text)) return;
    if (!waiting && !named && correction(text)) return;
    const p = parse(text);
    const fix = text.match(/^(?:revisi|edit|ubah|koreksi|hapus)(?:\s+(.+))?$/i);
    if (fix && !p.amount) { $('msg').value = ''; $('reply').replaceChildren(); return openRevise(fix[1]); }
    if (named && !p.amount) return handle(text + ' ' + named);
    if (waiting && !p.amount && p.cat !== PAY) { // jawabannya nggak kebaca: pertanyaannya tetap, jangan hilang
        pending = waiting;
        $('msg').value = '';
        if (!$('reply').querySelector('.unclear')) { const w = el('span', 'unclear'); w.title = 'Jawabannya nggak kebaca'; w.append(icon('alert'), el('span', 'sr', 'Jawabannya nggak kebaca')); $('reply').prepend(w); }
        return;
    }
    handle(text);
    if (waiting && p.cat !== PAY) $('reply').append(el('span', 'tag', 'yang tadi nggak dicatat'));
}

function drawRevise() {
    const q = $('r-find').value.trim().toLowerCase();
    const found = [...items].sort((a, b) => b.day - a.day || b.id - a.id)
        .filter(i => [i.name, i.cat, i.wallet, i.paylater].some(t => t && t.toLowerCase().includes(q)));
    $('r-list').replaceChildren();
    if (!found.length) $('r-list').append(el('p', 'hint', '0'));
    let day = null;
    for (const item of found) {
        if (item.day !== day) { day = item.day; $('r-list').append(el('div', 'r-day', dayLabel(day))); }
        const row = el('button', 'r-row'), info = el('span', '', item.name);
        if (item.cat !== MOVE) { const by = el('small'); by.append(source(payer(item))); info.append(by); }
        const pic = el('span', 'r-emo'); pic.append(mark(item.cat)); pic.title = item.cat;
        row.append(pic, info, el('b', '', 'Rp ' + amt(item)));
        row.onclick = () => openEdit(item);
        $('r-list').append(row);
    }
}
function openRevise(query = '') {
    stopAsking();
    pending = null;
    $('r-find').value = query;
    drawRevise();
    $('r-sheet').showModal();
}
function closeSheets() { $('a-sheet').close(); $('p-sheet').close(); $('w-sheet').close(); $('m-sheet').close(); $('sheet').close(); $('r-sheet').close(); }

// --- pembuat file Excel ---
// Menulis .xlsx tanpa library: kumpulan XML yang dibungkus zip tanpa kompresi.
// Sel: teks, angka, atau { v: nilai, f: rumus, s: gaya }. Gaya: 1 tebal, 2 rupiah, 3 tanggal, 4 rupiah tebal.
function buildXlsx(sheets) {
    const esc = t => String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pack = 'http://schemas.openxmlformats.org/package/2006';
    const cell = (c, ref) => {
        if (c == null || c === '') return '';
        const { v, f, s = 0 } = typeof c === 'object' ? c : { v: c };
        if (typeof v === 'number') return `<c r="${ref}" s="${s}">${f ? `<f>${esc(f)}</f>` : ''}<v>${v}</v></c>`;
        return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    };
    const sheetXml = ({ rows, widths, table }) => `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0">${table ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews>`
        + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
        + `<sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cell(c, String.fromCharCode(65 + x) + (y + 1))).join('')}</row>`).join('')}</sheetData>`
        + (table ? `<autoFilter ref="A1:${String.fromCharCode(64 + widths.length)}${rows.length}"/>` : '') + '</worksheet>';
    const files = {
        '[Content_Types].xml': `${head}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
        '_rels/.rels': `${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        'xl/workbook.xml': `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map((h, i) => `<sheet name="${esc(h.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${pack}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
        'xl/styles.xml': `${head}<styleSheet xmlns="${main}"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;Rp&quot;\ #,##0;\-&quot;Rp&quot;\ #,##0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">${[[0, 0], [0, 1], [164, 0], [165, 0], [164, 1]].map(([n, f]) => `<xf numFmtId="${n}" fontId="${f}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`).join('')}</cellXfs></styleSheet>`
    };
    sheets.forEach((h, i) => files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(h));

    const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    const le = (...pairs) => pairs.flatMap(([n, size]) => Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** i) & 255));
    const enc = new TextEncoder(), body = [], central = [];
    let at = 0, centralSize = 0;
    for (const [path, xml] of Object.entries(files)) {
        const name = enc.encode(path), data = enc.encode(xml);
        // versi, penanda UTF-8, tanpa kompresi, waktu, tanggal (1 Jan 1980), crc, ukuran, panjang nama
        const info = le([20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]);
        const local = [...le([0x04034b50, 4]), ...info];
        body.push(Uint8Array.from(local), name, data);
        const entry = Uint8Array.from([...le([0x02014b50, 4], [20, 2]), ...info, ...le([0, 2], [0, 2], [0, 2], [0, 4], [at, 4])]);
        central.push(entry, name);
        at += local.length + name.length + data.length;
        centralSize += entry.length + name.length;
    }
    const count = Object.keys(files).length;
    const all = [...body, ...central, Uint8Array.from(le([0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [centralSize, 4], [at, 4], [0, 2]))];
    const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
    let pos = 0;
    for (const a of all) { out.set(a, pos); pos += a.length; }
    return out;
}
// --- akhir pembuat file Excel ---

const isNow = (y, m) => y === NOW.getFullYear() && m === NOW.getMonth();
const monthItems = (y, m) => isNow(y, m) ? items : past.filter(i => new Date(i.at).getFullYear() === y && new Date(i.at).getMonth() === m);

let shownYear = NOW.getFullYear();
function drawMonths() {
    $('m-year').textContent = shownYear;
    const years = [NOW.getFullYear(), ...past.map(i => new Date(i.at).getFullYear())];
    $('m-prev').disabled = shownYear <= Math.min(...years);
    $('m-next').disabled = shownYear >= Math.max(...years);
    $('m-grid').replaceChildren(...MONTHS.map((name, m) => {
        const b = el('button', 'month' + (isNow(shownYear, m) ? ' now' : ''), name);
        b.disabled = !monthItems(shownYear, m).length;
        b.title = b.disabled ? 'Belum ada catatan' : `Unduh ${name} ${shownYear}`;
        b.onclick = () => { $('m-sheet').close(); exportMonth(shownYear, m); };
        return b;
    }));
}
function openExport() {
    stopAsking();
    pending = null;
    $('reply').replaceChildren();
    shownYear = NOW.getFullYear();
    drawMonths();
    $('m-sheet').showModal();
    $('m-grid').querySelector('.now:enabled')?.focus();
}
// "export" membuka pilihan bulan; "export juni", "export juni 2026", "export bulan lalu" langsung mengunduh.
function exportCommand(text) {
    const t = text.trim().toLowerCase().match(/^(?:export|ekspor|eksport|unduh|download)(?:\s+(.*))?$/);
    if (!t) return false;
    const words = (t[1] || '').split(/\s+/).filter(w => w && !/^(data|excel|sheets?|bulan(an)?)$/.test(w));
    let year = null, month = null;
    for (const w of words) {
        const m = w.length >= 3 ? MONTHS.findIndex(n => n.toLowerCase().startsWith(w) || (w === 'agt' && n === 'Agustus') || (w === 'nop' && n === 'November')) : -1;
        if (m >= 0) month = m;
        else if (/^20\d\d$/.test(w)) year = Number(w);
        else if (w === 'ini') { month = NOW.getMonth(); year = NOW.getFullYear(); }
        else if (/^(lalu|kemarin|kemaren)$/.test(w)) { const d = new Date(NOW.getFullYear(), NOW.getMonth() - 1, 1); month = d.getMonth(); year = d.getFullYear(); }
        else return false;
    }
    $('msg').value = '';
    if (month === null) { openExport(); return true; }
    year ??= NOW.getFullYear() - (month > NOW.getMonth() ? 1 : 0); // tanpa tahun: yang paling dekat ke belakang
    if (monthItems(year, month).length) exportMonth(year, month);
    else tell(`Belum ada catatan di ${MONTHS[month]} ${year}`, icon('alert'), bold(`${MONTHS[month]} ${year}`), 'belum ada catatan');
    return true;
}

function exportMonth(year, month) {
    stopAsking();
    const source = monthItems(year, month), sumOf = cat => source.reduce((s, i) => s + (matches(i, cat) ? i.amount : 0), 0);
    const spent = () => Object.keys(COLORS).reduce((s, c) => s + sumOf(c), 0);
    const today = NOW.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    const label = new Date(year, month, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    const bold = v => ({ v, s: 1 }), serial = d => ({ v: Date.UTC(year, month, d) / 864e5 + 25569, s: 3 });
    const list = [...source].sort((a, b) => a.day - b.day || a.id - b.id);
    const rows = [['Tanggal', 'Nama', 'Jenis', 'Kategori', 'Dari', 'Ke', 'Jumlah'].map(bold)];
    for (const i of list) {
        const type = i.cat in COLORS ? 'Pengeluaran' : i.cat;
        const loanIn = i.cat === LOAN && isIn(i);
        rows.push([serial(i.day), i.name, type, i.cat in COLORS ? i.cat : i.cat === 'Pemasukan' ? srcOf(i) : '',
            i.cat === MOVE ? i.from : loanIn ? i.person : i.cat === 'Pemasukan' ? '' : payer(i),
            i.cat === MOVE ? i.to : i.cat === PAY ? i.service : loanIn || i.cat === 'Pemasukan' ? i.wallet : i.cat === LOAN ? i.person : '',
            { v: i.amount, s: 2 }]);
    }
    // Rumus, supaya ringkasan ikut berubah kalau isi Transaksi diedit di Excel atau Sheets.
    const sumBy = (col, key, v) => ({ v, f: `SUMIFS(Transaksi!G:G,Transaksi!${col}:${col},"${key}")`, s: 2 });
    const income = sumOf('Pemasukan');
    const summary = [
        [bold(label)], [],
        ['Pemasukan', sumBy('C', 'Pemasukan', income)],
        ['Pengeluaran', sumBy('C', 'Pengeluaran', spent())],
        [bold('Selisih'), { v: income - spent(), f: 'B3-B4', s: 4 }], [],
        [bold('Pengeluaran per kategori')],
        ...Object.keys(COLORS).map(c => [c, sumBy('D', c, sumOf(c))]), [],
        [bold('Pendapatan per sumber')],
        ...Object.keys(INCOME).map(c => [c, sumBy('D', c, sumOf(c))]), [],
        [bold(`Saldo saat diunduh (${today})`)],
        ...Object.keys(WALLETS).map(w => [w, { v: balance(w), s: 2 }]), [],
        [bold(`Utang paylater saat diunduh (${today})`)],
        ...(owed().length ? owed().map(v => [v, { v: debtOf(v), s: 2 }]) : [['Lunas']]), [],
        [bold(`Utang-piutang orang saat diunduh (${today})`)],
        ...people().flatMap(who => [[payable(who), 'Utang ke ' + who], [receivable(who), who + ' ngutang']]).filter(r => r[0]).map(([n, label]) => [label, { v: n, s: 2 }])
    ];
    const bytes = buildXlsx([{ name: 'Ringkasan', rows: summary, widths: [42, 18] }, { name: 'Transaksi', rows, widths: [13, 28, 16, 14, 14, 14, 16], table: true }]);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = el('a');
    a.href = url;
    a.download = `wallet-${year}-${String(month + 1).padStart(2, '0')}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    pending = null;
    tell(`${label} diunduh, nama filenya ${a.download}`, icon('download'), el('b', '', label));
    return bytes;
}

function drawWallets() {
    const options = [...Object.keys(WALLETS), ...([PAY, LOAN].includes(editing.cat) || editCat === 'Pemasukan' ? [] : Object.keys(SERVICES))];
    $('e-wallets').replaceChildren(...options.map(w => {
        const b = sym(w, w === 'Cash' ? source(w) : el('small', '', w));
        b.setAttribute('aria-pressed', w === editWallet);
        b.onclick = () => { editWallet = w; drawWallets(); };
        return b;
    }));
}
function drawCats() {
    $('e-cats').replaceChildren(...Object.keys(CATS).map(c => {
        const b = sym(c, emo(c));
        b.setAttribute('aria-pressed', c === editCat);
        b.onclick = () => { editCat = c; if (c === 'Pemasukan' && editWallet in SERVICES) editWallet = active; drawCats(); drawWallets(); };
        return b;
    }));
}
function openEdit(item) {
    editing = item; editCat = item.cat; editWallet = payer(item);
    $('e-walletbox').hidden = item.cat === MOVE;
    $('e-name').readOnly = item.cat === MOVE;
    $('e-name').value = item.name; $('e-amount').value = item.amount.toLocaleString('id-ID'); $('e-amount').setCustomValidity('');
    const iso = d => `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    $('e-date').min = iso(1); $('e-date').max = iso(TODAY); $('e-date').value = iso(item.day);
    $('e-catbox').hidden = [PAY, MOVE, LOAN].includes(item.cat);
    stopAsking();
    drawCats(); drawWallets(); $('sheet').showModal();
}
$('e-amount').oninput = () => $('e-amount').setCustomValidity('');
// Menerima 400000, 400.000, 400rb, dan 1,5jt.
function readAmount(text) {
    const t = tokenize(text).join('');
    return /^\d+$/.test(t) ? Number(t) : toAmount(t);
}
$('edit').onsubmit = e => {
    e.preventDefault();
    const amount = readAmount($('e-amount').value), max = editing.cat === PAY ? debtOf(editing.service) + editing.amount : Infinity;
    if (!amount || amount > max) {
        $('e-amount').setCustomValidity(amount ? `Utangnya cuma ${rp(max)}` : 'Contoh: 25.000 atau 25rb');
        $('e-amount').reportValidity();
        return;
    }
    const name = $('e-name').value.trim();
    if (!name) return;
    if (editCat !== editing.cat) learned.set(keyOf(name), editCat);
    Object.assign(editing, { name, amount, cat: editCat, day: Number($('e-date').value.slice(8)) });
    if (editCat !== MOVE) {
        const credit = editWallet in SERVICES;
        editing.paylater = credit ? editWallet : false;
        const later = editing.credit && editWallet === editing.credit; // masih belum dibayar
        editing.wallet = credit || later ? null : editWallet;
        if (!later) editing.credit = null;
    }
    closeSheets(); render();
    const after = editing.name + ' ' + amt(editing);
    tell(after + ' udah direvisi', icon('pencil'), bold(after), icon('check'));
    warnMinus([editing]);
};
$('e-cancel').onclick = () => $('sheet').close();
$('e-del').onclick = () => {
    const gone = editing, at = items.indexOf(gone);
    items = items.filter(i => i !== gone);
    closeSheets(); render();
    const label = gone.name + ' ' + amt(gone), back = sym('Balikin', icon('undo'));
    back.onclick = () => { items.splice(at, 0, gone); $('reply').replaceChildren(); render(); };
    $('reply').replaceChildren(say(label + ' udah dihapus', icon('trash'), bold(label)), back);
};
for (const v of ['out', 'in']) $('v-' + v).onclick = () => { view = v; selected = null; render(); };
$('export').onclick = openExport;
$('w-cancel').onclick = () => $('w-sheet').close();
$('w-name').oninput = () => $('w-name').setCustomValidity('');
$('w-amount').oninput = () => $('w-amount').setCustomValidity('');
$('w-form').onsubmit = e => {
    e.preventDefault();
    const name = $('w-name').value.trim().replace(/\s+/g, ' '), raw = $('w-amount').value.trim(), amount = raw ? readAmount(raw) : 0;
    const wrong = walletProblem(name);
    if (wrong) { $('w-name').setCustomValidity(wrong); $('w-name').reportValidity(); return; }
    if (amount === null) { $('w-amount').setCustomValidity('Contoh: 200.000 atau 200rb'); $('w-amount').reportValidity(); return; }
    $('w-sheet').close();
    addWallet(name, amount);
};
$('photo').onclick = () => $('photo-file').click();
$('photo-file').onchange = e => { openPhoto(e.target.files[0]); e.target.value = ''; };
$('msg').onpaste = e => { const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); openPhoto(f); } };
$('p-cancel').onclick = () => $('p-sheet').close();
$('p-sheet').onclose = () => { if (photo) URL.revokeObjectURL(photo.url); photo = null; };
$('p-amount').oninput = () => { $('p-amount').setCustomValidity(''); drawPhoto(); };
document.querySelectorAll('#p-kinds button').forEach(b => b.onclick = () => { photo.kind = b.dataset.kind; drawPhoto(); });
$('p-form').onsubmit = e => {
    e.preventDefault();
    const zero = $('p-amount').value.trim() === '0' && photo.kind === 'saldo', amount = zero ? 0 : readAmount($('p-amount').value);
    if (!amount && !zero) { $('p-amount').setCustomValidity('Contoh: 25.000 atau 25rb'); $('p-amount').reportValidity(); return; }
    const { kind, wallet, cat } = photo, name = $('p-name').value.trim() || 'belanja struk';
    $('p-sheet').close();
    if (kind === 'saldo') return reconcile(wallet, amount);
    const guess = categorize(name), credit = wallet in SERVICES;
    record([{ name, amount, wallet: credit ? null : wallet, paylater: credit ? wallet : null, cat: guess.sure && guess.cat !== 'Pemasukan' ? guess.cat : cat || 'Lainnya' }]);
};
$('m-close').onclick = () => $('m-sheet').close();
$('m-prev').onclick = () => { shownYear--; drawMonths(); };
$('m-next').onclick = () => { shownYear++; drawMonths(); };
$('revise').onclick = () => openRevise();
$('r-close').onclick = () => $('r-sheet').close();
$('r-find').oninput = drawRevise;
document.querySelectorAll('[data-i]').forEach(e => e.replaceWith(icon(e.dataset.i)));
const drawTheme = () => $('theme').replaceChildren(icon(document.body.classList.contains('dark') ? 'sun' : 'moon'));
$('theme').onclick = () => { document.body.classList.toggle('dark'); drawTheme(); try { localStorage.setItem('theme', document.body.classList.contains('dark') ? 'dark' : 'light'); } catch {} };
drawTheme();
function drawHide() {
    $('hide').replaceChildren(icon(hidden ? 'eyeOff' : 'eye'));
    $('hide').title = hidden ? 'Tampilkan saldo' : 'Sembunyikan saldo';
    $('hide').setAttribute('aria-label', $('hide').title);
}
$('hide').onclick = () => {
    hidden = !hidden;
    store.saveHidden(hidden);
    stopAsking(); pending = null; $('reply').replaceChildren(); // balasan lama bisa memuat saldo
    drawHide(); render();
};
drawHide();
$('fold').onclick = () => {
    const open = $('parts').hidden;
    $('parts').hidden = !open;
    $('fold').setAttribute('aria-expanded', open);
};
$('date').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
