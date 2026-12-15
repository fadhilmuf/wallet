// Penyimpanan Firebase dan akun. Tampilan (app.js) cuma mengubah items, WALLETS, learned, dan active;
// store.save() membandingkan dengan yang terakhir tersimpan, lalu mengirim bedanya saja.
const db = firebase.firestore(), Stamp = firebase.firestore.Timestamp;
const OLD_PAYLATER = 'Paylater lama'; // catatan dari versi lama tidak menyebut paylater yang mana
const FIELDS = ['cat', 'wallet', 'paylater', 'service', 'from', 'to', 'person', 'kind', 'credit', 'src'];
const synced = new Map(); // id dokumen -> isi terakhir yang diketahui
let userRef = null, txRef = null, loaded = false, syncedPrefs = '', saving = 0, stopTx = null, stopUser = null;

// --- catatan <-> dokumen
const typeOf = i => i.cat === PAY ? 'pay_bill' : i.cat === MOVE ? 'transfer' : i.cat === LOAN ? 'loan' : i.cat === 'Pemasukan' ? 'income' : 'expense';
function toDoc(i) {
    const d = { type: typeOf(i), method: i.paylater ? 'paylater' : 'cash', desc: i.name, amount: i.amount, at: i.at };
    for (const f of FIELDS) d[f] = i[f] || null;
    return d;
}
function fromDoc(d) {
    const at = d.createdAt ? d.createdAt.toMillis() : Date.now();
    const i = { name: String(d.desc || ''), amount: Number(d.amount) || 0, at, day: new Date(at).getDate() };
    for (const f of FIELDS) i[f] = d[f] || null;
    if (i.cat) return i;
    // Versi lama: cuma punya type dan method. Pemasukan selalu uang tunai, walaupun method-nya tertinggal "paylater".
    if (d.type === 'pay_bill') Object.assign(i, { name: i.name || 'bayar paylater', cat: PAY, service: OLD_PAYLATER, wallet: 'Cash' });
    else if (d.type === 'income') Object.assign(i, { name: i.name || 'pemasukan', cat: 'Pemasukan', wallet: 'Cash' });
    else {
        const cat = i.name ? categorize(i.name).cat : 'Lainnya', credit = d.method === 'paylater';
        Object.assign(i, { name: i.name || 'pengeluaran', cat: cat === 'Pemasukan' ? 'Lainnya' : cat, wallet: credit ? null : 'Cash', paylater: credit ? OLD_PAYLATER : null });
    }
    return i;
}
// Tanggal yang dipilih pengguna (day) menang atas jam yang tersimpan.
function fixTime(i) {
    const kept = i.at && new Date(i.at);
    if (kept && isNow(kept.getFullYear(), kept.getMonth()) && kept.getDate() === i.day) return;
    i.at = i.day === TODAY ? Date.now() : new Date(NOW.getFullYear(), NOW.getMonth(), i.day, 12).getTime();
}
const prefs = () => ({
    wallets: Object.keys(WALLETS).map(name => ({ name, start: WALLETS[name], opened: opened.has(name) })),
    learned: [...learned].map(([word, cat]) => ({ word, cat })),
    active
});

function failed(e) {
    console.error(e);
    tell('Belum kesimpan. Cek koneksi lalu coba lagi.', icon('alert'), bold('Belum kesimpan, coba lagi ya'));
}
function send(promise) {
    saving++;
    return promise.catch(failed).finally(() => saving--);
}
const store = {
    save() {
        if (!loaded) return;
        const batch = db.batch(), now = new Set();
        let changes = 0;
        for (const i of items) { i.key ??= txRef.doc().id; fixTime(i); }
        for (const i of every()) {
            now.add(i.key);
            const doc = toDoc(i), text = JSON.stringify(doc);
            if (synced.get(i.key) === text) continue;
            synced.set(i.key, text);
            const { at, ...rest } = doc;
            batch.set(txRef.doc(i.key), { ...rest, createdAt: Stamp.fromMillis(at) });
            changes++;
        }
        for (const key of [...synced.keys()]) if (!now.has(key)) { synced.delete(key); batch.delete(txRef.doc(key)); changes++; }
        if (changes) send(batch.commit());
        const p = prefs(), text = JSON.stringify(p);
        if (text !== syncedPrefs) { syncedPrefs = text; send(userRef.set(p, { merge: true })); }
    },
    saveHidden(v) { if (userRef) send(userRef.set({ balanceHidden: v }, { merge: true })); }
};

// --- memuat
function ensureKnown(i) {
    for (const w of [i.wallet, i.from, i.to]) if (w && !Object.hasOwn(WALLETS, w)) { WALLETS[w] = 0; ALIAS[aliasOf(w)] = w; }
    for (const v of [i.paylater, i.service]) if (v && !Object.hasOwn(SERVICES, v)) SERVICES[v] = 0;
}
// Objek yang sudah ada diisi ulang, bukan diganti, supaya tombol urungkan dan form edit tetap menunjuk catatan yang benar.
function put(key, data) {
    const fresh = fromDoc(data), old = synced.has(key) ? every().find(i => i.key === key) : null, when = new Date(fresh.at);
    const item = Object.assign(old || { id: nextId++, key }, fresh);
    ensureKnown(item);
    if (old) { items = items.filter(i => i !== item); past = past.filter(i => i !== item); }
    if (isNow(when.getFullYear(), when.getMonth())) { items.push(item); if (old) items.sort((a, b) => a.id - b.id); } else past.push(item);
    synced.set(key, JSON.stringify(toDoc(item)));
}
function drop(key) {
    synced.delete(key);
    items = items.filter(i => i.key !== key); past = past.filter(i => i.key !== key);
}
function usePrefs(d) {
    if (Array.isArray(d.wallets) && d.wallets.length) {
        for (const w of Object.keys(WALLETS)) if (w !== 'Cash' && !d.wallets.some(x => x.name === w)) { delete WALLETS[w]; delete ALIAS[aliasOf(w)]; }
        opened.clear();
        for (const w of d.wallets) { WALLETS[w.name] = Number(w.start) || 0; ALIAS[aliasOf(w.name)] = w.name; if (w.opened) opened.add(w.name); }
        every().forEach(ensureKnown);
        if (!Object.hasOwn(WALLETS, active)) active = 'Cash';
    }
    if (Array.isArray(d.learned)) for (const l of d.learned) learned.set(l.word, l.cat);
}
function loadFailed(e) {
    console.error(e);
    const b = el('button', '', 'Coba lagi');
    b.onclick = () => location.reload();
    $('loading').replaceChildren(el('span', '', 'Catatan lu belum bisa dimuat.'), b);
    $('loading').hidden = false;
}
async function load(user) {
    userRef = db.collection('users').doc(user.uid);
    txRef = userRef.collection('transactions');
    // Langsung dari server: jawaban kosong dari cache saat offline jangan dikira pengguna baru.
    const snap = await userRef.get({ source: 'server' }), data = snap.data() || {};
    usePrefs(data);
    if (typeof data.active === 'string' && Object.hasOwn(WALLETS, data.active)) active = data.active;
    if (typeof data.balanceHidden === 'boolean') hidden = data.balanceHidden;
    await new Promise((ok, fail) => {
        stopTx = txRef.orderBy('createdAt').onSnapshot({ includeMetadataChanges: true }, s => {
            if (!loaded) {
                if (s.metadata.fromCache) return;
                s.docs.forEach(d => put(d.id, d.data({ serverTimestamps: 'estimate' })));
                loaded = true;
                ok();
                return;
            }
            let changed = false;
            for (const c of s.docChanges()) {
                if (c.type === 'removed') { if (synced.has(c.doc.id)) { drop(c.doc.id); changed = true; } }
                else if (!c.doc.metadata.hasPendingWrites) { // tulisan sendiri sudah ada di layar
                    const before = synced.get(c.doc.id);
                    put(c.doc.id, c.doc.data({ serverTimestamps: 'estimate' }));
                    if (synced.get(c.doc.id) !== before) changed = true;
                }
            }
            if (changed) render();
        }, e => { if (loaded) failed(e); fail(e); });
    });
    syncedPrefs = data.wallets ? JSON.stringify(prefs()) : '';
    stopUser = userRef.onSnapshot(s => {
        if (!loaded || s.metadata.hasPendingWrites || s.metadata.fromCache || !s.exists) return;
        usePrefs(s.data());
        syncedPrefs = JSON.stringify(prefs());
        render();
    }, failed);
    drawHide();
    if (!data.wallets) openSetup(); // disimpan setelah dijawab atau dilewati
    else render();
    $('loading').hidden = true;
}

// --- pertama kali: saldo awal
function openSetup() {
    const pause = loaded;
    loaded = false; render(); loaded = pause; // gambar dulu tanpa menyimpan
    $('s-note').textContent = every().length ? 'Catatan lama lu tetap ada. Isi saldo yang sekarang biar hitungannya pas.' : 'Cukup sekali ini. Wallet lain bisa ditambah nanti.';
    $('s-sheet').showModal();
}
document.querySelectorAll('#s-form input').forEach(i => i.oninput = () => i.setCustomValidity(''));
$('s-form').onsubmit = e => {
    e.preventDefault();
    const filled = [...document.querySelectorAll('#s-form input')].filter(i => i.value.trim());
    for (const i of filled) {
        i.amount = /^(rp\.?\s*)?0$/i.test(i.value.trim()) ? 0 : readAmount(i.value);
        if (i.amount === null) { i.setCustomValidity('Contoh: 200.000 atau 200rb'); i.reportValidity(); return; }
    }
    for (const i of filled) {
        const w = i.dataset.w;
        if (!Object.hasOwn(WALLETS, w)) { WALLETS[w] = 0; ALIAS[aliasOf(w)] = w; }
        WALLETS[w] += i.amount - balance(w);
        opened.add(w);
    }
    $('s-sheet').close();
};
$('s-skip').onclick = () => $('s-sheet').close();
$('s-sheet').onclose = () => { render(); $('msg').focus(); };

// --- akun
const google = () => new firebase.auth.GoogleAuthProvider();
const closedPopup = e => /popup-closed|cancelled-popup|user-cancelled/.test(e.code || '');
let leaving = false;
function accountButtons(...list) {
    $('a-list').replaceChildren(...list.map(([text, cls, run]) => {
        const b = el('button', cls, text);
        b.onclick = async () => {
            const all = $('a-list').querySelectorAll('button');
            all.forEach(x => x.disabled = true);
            try { await run(); } catch (e) {
                if (!closedPopup(e)) { console.error(e); $('a-note').textContent = e.code === 'auth/credential-already-in-use' ? 'Akun Google itu udah punya catatan sendiri, jadi catatan tamu nggak bisa digabung. Catatan lu di sini tetap aman.' : 'Belum berhasil. Coba lagi ya.'; }
            } finally { all.forEach(x => x.disabled = false); }
        };
        return b;
    }));
}
function drawAccount() {
    const u = auth.currentUser, guest = u.isAnonymous;
    $('a-name').textContent = guest ? 'Tamu' : u.displayName || 'Akun lu';
    $('a-mail').textContent = guest ? 'Catatan lu dihapus begitu keluar. Masuk pakai Google kalau mau disimpan.' : u.email || '';
    $('a-note').textContent = '';
    if (guest) accountButtons(['Simpan ke akun Google', 'main', keepGuest], ['Keluar', '', () => confirmLeave('Semua catatan tamu bakal dihapus dan nggak bisa dibalikin.', 'Hapus dan keluar', leaveGuest)]);
    else accountButtons(['Keluar', '', signOut], ['Hapus akun', 'del', () => confirmLeave('Akun dan semua catatan lu bakal dihapus dan nggak bisa dibalikin.', 'Hapus semuanya', removeAccount)]);
}
function confirmLeave(warning, label, run) {
    $('a-note').textContent = warning;
    accountButtons(['Nggak jadi', '', drawAccount], [label, 'del', run]);
}
async function keepGuest() {
    const { user } = await auth.currentUser.linkWithPopup(google()), p = user.providerData[0] || {};
    await user.updateProfile({ displayName: p.displayName || null }).catch(console.error);
    drawAccount();
    $('a-note').textContent = 'Beres, catatan lu sekarang kesimpan di akun Google.';
}
async function signOut() {
    if (saving) await db.waitForPendingWrites();
    await auth.signOut();
}
async function wipe() {
    const docs = (await txRef.get({ source: 'server' })).docs;
    leaving = true; loaded = false; stopTx?.(); stopUser?.();
    for (let n = 0; n < docs.length; n += 400) {
        const batch = db.batch();
        docs.slice(n, n + 400).forEach(d => batch.delete(d.ref));
        await batch.commit();
    }
    await userRef.delete();
}
async function leaveGuest() {
    await wipe();
    await auth.currentUser.delete().catch(() => auth.signOut()); // datanya sudah terhapus, akun kosong boleh tertinggal
}
async function removeAccount() {
    await auth.currentUser.reauthenticateWithPopup(google()); // dulu, supaya tidak gagal di tengah jalan
    await wipe();
    await auth.currentUser.delete();
}
$('account').onclick = () => { drawAccount(); $('a-sheet').showModal(); };
$('a-close').onclick = () => $('a-sheet').close();
// Penghapusan yang berhenti di tengah: muat ulang supaya layar sesuai isi server.
$('a-sheet').onclose = () => { if (leaving) location.reload(); };

addEventListener('beforeunload', e => { if (saving) e.preventDefault(); });
// Halaman yang dibiarkan terbuka sampai ganti hari harus dimuat ulang, karena tanggal hari ini dihitung sekali.
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && loaded && !saving && new Date().toDateString() !== NOW.toDateString()) location.reload();
});

let started = false;
auth.onAuthStateChanged(user => {
    if (!user) { location.href = '/login.html'; return; }
    if (started) return;
    started = true;
    setTimeout(() => { if (!loaded && $('l-text')) $('l-text').textContent = 'Masih nyambungin. Cek koneksi lu ya.'; }, 10000);
    load(user).catch(loadFailed);
});
