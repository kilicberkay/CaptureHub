// Yakalama deposu (IndexedDB). Servis çalışanı ve düzenleyici aynı veritabanını kullanır.
// Mağazalar: meta (liste), blobs (özgün görüntü), thumbs (küçük resim), edits (düzenleyicide kaydedilen işaretler ve
// değişmiş taban görüntü). Geçmiş listesi görüntüleri okumadan açılır; özgün görüntü düzenlemeyle değişmez.
// Eski yakalamalar ayarlardaki sınıra kadar tutulur; disk ve bellek sınırsız büyümez. settings.js önce yüklenmelidir.
var CaptureStore = (() => {
    const DB_NAME = 'capturehub';
    const STORES = ['meta', 'blobs', 'thumbs', 'edits'];
    // Küçük resim: en fazla 320×200; uzun görüntülerde üst kısım gösterilir
    const THUMB_WIDTH = 320;
    const THUMB_HEIGHT = 200;
    let dbPromise = null;

    function open() {
        if (!dbPromise) {
            dbPromise = new Promise((resolve, reject) => {
                // Sürüm 2: thumbs ve edits eklendi. Eksik mağaza açılır, var olan veri korunur.
                const request = indexedDB.open(DB_NAME, 2);
                request.onupgradeneeded = () => {
                    const db = request.result;
                    for (const name of STORES) {
                        if (db.objectStoreNames.contains(name)) continue;
                        if (name === 'meta') db.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
                        else db.createObjectStore(name);
                    }
                };
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        }
        return dbPromise;
    }

    function request(req) {
        return new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    // Disk dolunca Chrome'un teknik iletisi yerine çevrilebilir anahtar verilir
    const failure = (error) => (error && error.name === 'QuotaExceededError' ? new Error('errStorage') : error);

    function done(tx) {
        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(failure(tx.error));
            tx.onabort = () => reject(failure(tx.error));
        });
    }

    // Görüntüden küçük resim (JPEG). Kaynak blob, ImageBitmap ya da tuval olabilir.
    async function makeThumb(source) {
        const bitmap = await createImageBitmap(source);
        const k = Math.min(1, THUMB_WIDTH / bitmap.width);
        const width = Math.max(1, Math.round(bitmap.width * k));
        const height = Math.max(1, Math.min(THUMB_HEIGHT, Math.round(bitmap.height * k)));
        const canvas = new OffscreenCanvas(width, height);
        canvas.getContext('2d').drawImage(bitmap, 0, 0, width, bitmap.height * k);
        bitmap.close();
        return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
    }

    // Meta, görüntü ve küçük resim aynı işlemde yazılır: biri yazılıp diğeri yazılmadan kalmaz.
    // Küçük resim üretilemezse yakalama yine kaydedilir (küçük resim isteğe bağlıdır, görüntü değildir).
    async function save(blob, meta) {
        const thumb = await makeThumb(blob).catch(() => null);
        const db = await open();
        const tx = db.transaction(['meta', 'blobs', 'thumbs'], 'readwrite');
        const add = tx.objectStore('meta').add({ ...meta, createdAt: Date.now() });
        add.onsuccess = () => {
            tx.objectStore('blobs').put(blob, add.result);
            if (thumb) tx.objectStore('thumbs').put(thumb, add.result);
        };
        await done(tx);
        await trim();
        return add.result;
    }

    async function get(id) {
        const db = await open();
        return request(db.transaction('blobs').objectStore('blobs').get(id));
    }

    // Küçük resim; 1.2.0 öncesi kayıtlarda yoksa (düzenlenmiş taban ya da özgün görüntüden) üretilip saklanır
    async function getThumb(id) {
        const db = await open();
        const thumb = await request(db.transaction('thumbs').objectStore('thumbs').get(id));
        if (thumb) return thumb;
        const edits = await getEdits(id);
        const source = (edits && edits.base) || await get(id);
        if (!source) return null;
        const made = await makeThumb(source).catch(() => null);
        if (!made) return null;
        const tx = db.transaction('thumbs', 'readwrite');
        tx.objectStore('thumbs').put(made, id);
        await done(tx);
        return made;
    }

    async function getEdits(id) {
        const db = await open();
        return request(db.transaction('edits').objectStore('edits').get(id));
    }

    // Düzenleyicinin otomatik kaydı: { items, base } (base yalnız taban görüntü değiştiyse PNG blob) ve güncel küçük resim
    // Kayıt bu arada silindiyse hiçbir şey yazılmaz ve false döner: silinen yakalamanın verisi geri gelmesin
    async function saveEdits(id, edits, thumb) {
        const db = await open();
        const tx = db.transaction(['meta', 'edits', 'thumbs'], 'readwrite');
        const read = tx.objectStore('meta').getKey(id);
        read.onsuccess = () => {
            if (read.result === undefined) return;
            tx.objectStore('edits').put(edits, id);
            if (thumb) tx.objectStore('thumbs').put(thumb, id);
        };
        await done(tx);
        return read.result !== undefined;
    }

    // Orijinale dön: düzenleme silinir, küçük resim özgün görüntüden yeniden üretilir
    async function clearEdits(id) {
        const original = await get(id);
        const thumb = original ? await makeThumb(original).catch(() => null) : null;
        const db = await open();
        const tx = db.transaction(['edits', 'thumbs'], 'readwrite');
        tx.objectStore('edits').delete(id);
        if (thumb) tx.objectStore('thumbs').put(thumb, id);
        await done(tx);
    }

    // En yeni başta; gizli pencereden yapılanlar listelenmez
    async function list() {
        const db = await open();
        const rows = await request(db.transaction('meta').objectStore('meta').getAll());
        return rows.filter((row) => !row.private).reverse();
    }

    async function getMeta(id) {
        const db = await open();
        return request(db.transaction('meta').objectStore('meta').get(id));
    }

    async function removePrivate() {
        const db = await open();
        const rows = await request(db.transaction('meta').objectStore('meta').getAll());
        for (const row of rows) if (row.private) await remove(row.id);
    }

    // Yıldızlı ve gizli pencere kayıtları sınıra sayılmaz ve silinmez. Sınırı aşan eski kayıtlar ve kaydı kalmamış artık veriler (eski sürümde silinip geri yazılmış düzenlemeler) silinir
    async function trim() {
        const { historyLimit } = await chrome.storage.local.get({ historyLimit: CaptureSettings.DEFAULTS.historyLimit });
        const db = await open();
        const tx = db.transaction(STORES, 'readwrite');
        const rows = tx.objectStore('meta').getAll();
        rows.onsuccess = () => {
            const ordinary = rows.result.filter((row) => !row.starred && !row.private).map((row) => row.id);
            const excess = new Set(ordinary.slice(0, -historyLimit));
            const keep = new Set(rows.result.map((row) => row.id).filter((id) => !excess.has(id)));
            for (const name of STORES) {
                const store = tx.objectStore(name);
                const all = store.getAllKeys();
                all.onsuccess = () => all.result.filter((id) => !keep.has(id)).forEach((id) => store.delete(id));
            }
        };
        await done(tx);
    }

    // Meta kaydına alan ekler (örn. indirme kimliği); kayıt silinmişse bir şey yapmaz
    async function update(id, patch) {
        const db = await open();
        const tx = db.transaction('meta', 'readwrite');
        const store = tx.objectStore('meta');
        const read = store.get(id);
        read.onsuccess = () => {
            if (read.result) store.put({ ...read.result, ...patch });
        };
        await done(tx);
    }

    async function remove(id) {
        const db = await open();
        const tx = db.transaction(STORES, 'readwrite');
        for (const name of STORES) tx.objectStore(name).delete(id);
        await done(tx);
    }

    async function clear() {
        const db = await open();
        const tx = db.transaction(STORES, 'readwrite');
        for (const name of STORES) tx.objectStore(name).clear();
        await done(tx);
    }

    return { save, get, getMeta, list, removePrivate, update, trim, remove, clear, makeThumb, getThumb, getEdits, saveEdits, clearEdits };
})();

if (typeof module !== 'undefined') module.exports = CaptureStore;
