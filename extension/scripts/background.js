// CaptureHub servis çalışanı: görünür alan, tam sayfa, bölge ve öğe yakalama. Sonucu depoya yazar ve düzenleyiciyi açar.
importScripts('../shared/settings.js', 'geometry.js', 'db.js');

// captureVisibleTab saniyede en fazla iki çağrıya izin verir; tam sayfada çağrılar arasında bu kadar beklenir
const CAPTURE_INTERVAL_MS = 550;
// Kaydırma sonrası sayfanın yeniden çizilmesi için bekleme
const RENDER_WAIT_MS = 250;
// Tembel görseller için ön kaydırmada her konumda bekleme ve görsellerin yüklenmesi için en uzun bekleme
const PRELOAD_STEP_MS = 120;
const PRELOAD_TIMEOUT_MS = 1500;
// Sayfa sonunda, kaydırdıkça eklenen içeriğin gelmesi için bekleme
const PRELOAD_END_MS = 400;
// Sabit öğeler gizlendikten sonra yeniden çizim için bekleme
const HIDE_WAIT_MS = 60;
// Hata nedeni simgenin ipucunda bu kadar kalır
const ERROR_TITLE_MS = 8000;
// ponytail: tuval yüksekliği CaptureGeometry.maxCanvasHeight ile sınırlı (dar sayfada 32000 px). Sınır: aşan kısım
// yakalanmaz, kayıt truncated olarak işaretlenir ve düzenleyici uyarı gösterir. Yükseltme: parçalı (çok görüntülü) kayıt.
const BADGE_COLOR = '#c2185b';
// Chrome, uzantıların kendi mağazasında çalışmasına da izin vermez
const RESTRICTED_URL = /^((chrome|chrome-extension|edge|about|devtools|view-source):|https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)(\/|$))/;

let lastCaptureAt = 0;

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function setBadge(text) {
    chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR });
    chrome.action.setBadgeText({ text });
}

async function activeTab() {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab || !tab.url || RESTRICTED_URL.test(tab.url)) throw new Error('errRestricted');
    return tab;
}

// Sekmenin görünen alanını PNG olarak döndürür. Çağrılar arasındaki kota beklemesi burada yapılır.
// captureVisibleTab pencerenin etkin sekmesini alır: başka sekmenin görüntüsü karışmasın diye önce ve sonra denetlenir.
async function captureVisible(tabId) {
    const wait = lastCaptureAt + CAPTURE_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active) throw new Error('errTabChanged');
    lastCaptureAt = Date.now();
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    if (!(await chrome.tabs.get(tabId)).active) throw new Error('errTabChanged');
    return (await fetch(dataUrl)).blob();
}

// Aşağıdaki işlevler sayfada çalışır; kendi kapsamları dışına (servis çalışanı) bağlı değildir.
// CaptureGeometry yalnızca geometry.js enjekte edildikten sonra kullanılabilir.

// Kaydırılacak ölçüleri belirler. Pencere hiç kaymıyorsa ya da çok az kayıyorsa ve ekranın büyük kısmını kaplayan,
// daha uzun bir kaydırılabilir kapsayıcı (body dahil) varsa onu kullanır. Durum window.__capturehub içinde tutulur.
function measurePage() {
    const root = document.scrollingElement || document.documentElement;
    // clientWidth/clientHeight: pencerenin kaydırma çubukları dilimlere girmesin
    const width = root.clientWidth;
    const height = root.clientHeight;
    const windowRange = root.scrollHeight - height;
    const state = { scroller: null, clip: null, windowY: window.scrollY, scrollY: window.scrollY, restore: [], hidden: [] };
    window.__capturehub = state;
    if (windowRange < height * 0.25) {
        let bestArea = 0;
        for (const el of CaptureGeometry.deepElements(document)) {
            if (el === root || el.clientHeight < height * 0.6 || el.scrollHeight - el.clientHeight <= Math.max(1, windowRange)) continue;
            if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
            const rect = el.getBoundingClientRect();
            if (rect.width * rect.height > bestArea) {
                bestArea = rect.width * rect.height;
                state.scroller = el;
            }
        }
    }
    const page = { scrollY: state.scrollY, viewportWidth: window.innerWidth, width, height, dpr: window.devicePixelRatio };
    if (state.scroller) {
        const el = state.scroller;
        // ponytail: kapsayıcı görünüme sığdırılır. Sınır: görünümden yüksek kapsayıcı yalnızca görünen kısmıyla yakalanır.
        // Yükseltme: kapsayıcıyı parça parça kaydırıp birleştirme eklenince.
        el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        state.scrollY = el.scrollTop;
        const box = el.getBoundingClientRect();
        const frame = CaptureGeometry.clampRect({ x: box.left, y: box.top, width: box.width, height: box.height }, width, height);
        state.clip = CaptureGeometry.clampRect({
            x: box.left + el.clientLeft, y: box.top + el.clientTop, width: el.clientWidth, height: el.clientHeight
        }, width, height);
        return { ...page, clip: state.clip, frame, viewportHeight: state.clip.height, pageHeight: el.scrollHeight, inContainer: true };
    }
    state.clip = { x: 0, y: 0, width, height };
    return { ...page, clip: state.clip, frame: state.clip, viewportHeight: height, pageHeight: root.scrollHeight, inContainer: false };
}

// Kaydırmadan sonra çağrılır. Yapışkan öğeler doğal yerlerine sabitlenir (bir kez görünürler); sabit öğeler dilime göre
// gizlenir: üst başlık ve yan menü yalnız sayfa başında (first), alt bar yalnız sayfa sonunda (last) görünür.
function applyFixedVisibility(first, last) {
    const state = window.__capturehub;
    for (const undo of state.hidden.splice(0)) undo();
    if (first && last) return;
    // Kaydırılan alanı içeren sabit kabuk gizlenirse sayfanın tamamı boş çıkar
    const shells = new Set();
    for (let node = state.scroller; node; node = node.assignedSlot || node.parentNode || node.host) shells.add(node);
    const { clip } = state;
    for (const el of CaptureGeometry.deepElements(document)) {
        const { position } = getComputedStyle(el);
        if (position === 'sticky') {
            state.restore.push(CaptureGeometry.overrideStyle(el, {
                transition: 'none', position: 'relative', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto'
            }));
        }
        if (position !== 'fixed' || shells.has(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        // Kapsayıcının dışındaki öğeler (üst çubuk, menü) görüntüye zaten bir kez girer
        const outside = rect.right <= clip.x || rect.left >= clip.x + clip.width || rect.bottom <= clip.y || rect.top >= clip.y + clip.height;
        if (outside || CaptureGeometry.fixedShown(first, last, rect, window.innerWidth, window.innerHeight)) continue;
        // opacity: görünürlüğü kendi belirleyen alt öğeler de gizlenir; geçiş animasyonu kapatılır
        state.hidden.push(CaptureGeometry.overrideStyle(el, { transition: 'none', opacity: '0' }));
    }
}

// Kaydırma animasyonlu olmasın diye anlık yapılır; gerçek konum ve güncel yükseklik okunup döndürülür
function scrollPageTo(y) {
    const { scroller } = window.__capturehub;
    (scroller || window).scrollTo({ top: y, behavior: 'instant' });
    return scroller
        ? { y: scroller.scrollTop, pageHeight: scroller.scrollHeight }
        : { y: window.scrollY, pageHeight: (document.scrollingElement || document.documentElement).scrollHeight };
}

// Kullanıcının kaldığı konuma döner ve geçici stilleri geri alır
function restorePage() {
    const state = window.__capturehub;
    if (!state) return;
    for (const undo of [...state.hidden, ...state.restore]) undo();
    if (state.scroller) state.scroller.scrollTo({ top: state.scrollY, behavior: 'instant' });
    window.scrollTo({ top: state.windowY, behavior: 'instant' });
    delete window.__capturehub;
}

// Sayfada çalışır: tamamlanmamış görsellerin yüklenmesini (ya da hata vermesini) en fazla timeout kadar bekler
function waitForImages(timeout) {
    const pending = Array.from(document.images).filter((img) => !img.complete);
    const loaded = pending.map((img) => new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
    }));
    return Promise.race([Promise.all(loaded), new Promise((resolve) => setTimeout(resolve, timeout))]).then(() => pending.length);
}

// Tembel (loading="lazy") görseller ve kaydırdıkça eklenen içerik görünüme girmeden yüklenmez: dilimlerden önce sayfa
// from konumundan end'e kadar hızla kaydırılır. Sayfa uzadıkça devam eder; son yüksekliği döndürür.
async function preloadPage(target, page, from, end) {
    let y = from;
    for (;;) {
        const [{ result }] = await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [y] });
        await sleep(PRELOAD_STEP_MS);
        let last = Math.min(end, result.pageHeight) - page.viewportHeight;
        if (y >= last) {
            await sleep(PRELOAD_END_MS);
            await chrome.scripting.executeScript({ target, func: waitForImages, args: [PRELOAD_TIMEOUT_MS] });
            const [{ result: settled }] = await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [y] });
            last = Math.min(end, settled.pageHeight) - page.viewportHeight;
            if (y >= last) return settled.pageHeight;
        }
        y = Math.min(y + page.viewportHeight, last);
    }
}

// Tüm sayfayı ya da (range verilirse) sayfa koordinatında { top, height } aralığını kaydırarak yakalar.
// Görünümden uzun öğe ve bölge bu yolla tamamıyla alınır. Kapsayıcı içinde aralık yakalanamaz: yalnız inContainer döner.
async function captureFullPage(tab, range = null) {
    const target = { tabId: tab.id };
    await chrome.scripting.executeScript({ target, files: ['scripts/geometry.js'] });
    const [{ result: page }] = await chrome.scripting.executeScript({ target, func: measurePage });
    const top = range ? range.top : 0;
    const slices = [];
    let height;
    try {
        if (range && page.inContainer) return { inContainer: true };
        // Tuvale sığmayan kısım boşuna kaydırılıp yakalanmaz (sonsuz akışta kaydırma da burada durur)
        const limit = top + Math.ceil(CaptureGeometry.maxCanvasHeight(page.width * page.dpr) / page.dpr);
        if (page.pageHeight > page.viewportHeight) {
            page.pageHeight = await preloadPage(target, page, top, range ? Math.min(limit, top + range.height) : limit);
        }
        height = Math.min(range ? range.height : page.pageHeight, page.pageHeight - top);
        const offsets = CaptureGeometry.planRange(top, height, page.viewportHeight, page.pageHeight).filter((y) => y < limit);
        const end = page.pageHeight - page.viewportHeight;
        for (let i = 0; i < offsets.length; i++) {
            const [{ result: scrolled }] = await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [offsets[i]] });
            await sleep(RENDER_WAIT_MS);
            // Sabit öğeler kaydırmadan sonra aranır: kaydırınca sabitlenen başlıklar da bulunur
            await chrome.scripting.executeScript({ target, func: applyFixedVisibility, args: [offsets[i] <= 0, offsets[i] >= end] });
            await sleep(HIDE_WAIT_MS);
            slices.push({ y: scrolled.y, blob: await captureVisible(tab.id) });
            setBadge(`${i + 1}/${offsets.length}`);
        }
    } finally {
        await chrome.scripting.executeScript({ target, func: restorePage });
        setBadge('');
    }
    return stitch(slices, page, top, height);
}

// Dilimleri, her birinin kaydırma konumuna göre tek bir tuvalde birleştirir; tuval aralığın başından başlar.
// Kapsayıcı kayıyorsa çevresi (frame dışı) bir kez eklenir: üst çubuk ve yan menüler ilk dilimden, alt çubuk son dilimden.
async function stitch(slices, page, top, height) {
    const first = await createImageBitmap(slices[0].blob);
    const scale = first.width / page.viewportWidth;
    const px = (value) => Math.round(value * scale);
    const crop = CaptureGeometry.scaleRect(page.clip, scale);
    const { frame } = page;
    const left = px(frame.x);
    const above = px(frame.y);
    const rightX = px(frame.x + frame.width);
    const right = px(page.width) - rightX;
    const belowY = px(frame.y + frame.height);
    const below = px(page.height) - belowY;
    const width = left + crop.width + right;
    const fullHeight = above + px(height) + below;
    const maxHeight = CaptureGeometry.maxCanvasHeight(width);
    const canvas = new OffscreenCanvas(width, Math.min(fullHeight, maxHeight));
    const ctx = canvas.getContext('2d');
    for (const slice of slices) {
        const bitmap = await createImageBitmap(slice.blob);
        ctx.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, left, above + px(slice.y - top), crop.width, crop.height);
        if (below > 0 && slice === slices.at(-1)) {
            ctx.drawImage(bitmap, crop.x, belowY, crop.width, below, left, above + px(height), crop.width, below);
        }
        bitmap.close();
    }
    if (above > 0) ctx.drawImage(first, crop.x, 0, crop.width, above, left, 0, crop.width, above);
    // Yan sütunlar bir ekran yüksekliğindedir; altları son piksel satırıyla (zemin rengi) uzatılır
    const sideHeight = px(page.height);
    for (const [fromX, toX, sideWidth] of [[0, 0, left], [rightX, left + crop.width, right]]) {
        if (sideWidth <= 0) continue;
        ctx.drawImage(first, fromX, 0, sideWidth, sideHeight, toX, 0, sideWidth, sideHeight);
        if (canvas.height > sideHeight) {
            ctx.drawImage(first, fromX, sideHeight - 1, sideWidth, 1, toX, sideHeight, sideWidth, canvas.height - sideHeight);
        }
    }
    first.close();
    return { canvas, scale, inContainer: false, truncated: fullHeight > maxHeight };
}

async function canvasBlob(canvas) {
    return canvas.convertToBlob({ type: 'image/png' });
}

function setSelectMode(mode) {
    window.__capturehubMode = mode;
}

// Seçim katmanını sayfaya enjekte eder; kullanıcı alan veya öğe seçince select.js "region-selected" mesajı gönderir
async function startSelection(tab, mode) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: setSelectMode, args: [mode] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['scripts/geometry.js', 'scripts/select.js'] });
}

// Kaynak görüntüden CSS pikselindeki dikdörtgeni kırpar (görüntü cihaz pikseli olduğu için ölçek uygulanır)
async function cropTo(source, rect, scale) {
    const crop = CaptureGeometry.clampRect(CaptureGeometry.scaleRect(rect, scale), source.width, source.height);
    const canvas = new OffscreenCanvas(Math.max(1, crop.width), Math.max(1, crop.height));
    canvas.getContext('2d').drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    return canvas.convertToBlob({ type: 'image/png' });
}

// Seçim sayfa koordinatındadır (rect) ve seçim anındaki kaydırma (scroll) ile gelir. Görünüme sığıyorsa görünen alandan
// kırpılır; sığmıyorsa (uzun öğe, kenarda kaydırılarak büyütülen bölge) o aralık kaydırılıp birleştirilerek alınır.
// ponytail: kaydırılabilir kapsayıcı içindeki uzun öğe görünen kısmıyla alınır. Sınır: görünmeyen kısmı görüntüye girmez.
// Yükseltme: kapsayıcı içinde aralık yakalama gerekirse.
async function finishRegion(sender, { mode, rect, scroll, viewport }) {
    const inView = { x: rect.x - scroll.x, y: rect.y - scroll.y, width: rect.width, height: rect.height };
    const fits = inView.y >= 0 && inView.y + inView.height <= viewport.height + 1;
    let blob;
    let truncated = false;
    if (fits) {
        const bitmap = await createImageBitmap(await captureVisible(sender.tab.id));
        blob = await cropTo(bitmap, inView, bitmap.width / viewport.width);
        bitmap.close();
    } else {
        const strip = await captureFullPage(sender.tab, { top: rect.y, height: rect.height });
        // Kapsayıcı içindeki sayfalarda aralık yakalanamaz; görünen kısım kırpılır
        if (strip.inContainer) {
            const bitmap = await createImageBitmap(await captureVisible(sender.tab.id));
            blob = await cropTo(bitmap, inView, bitmap.width / viewport.width);
            bitmap.close();
        } else {
            blob = await cropTo(strip.canvas, { x: inView.x, y: 0, width: rect.width, height: strip.canvas.height / strip.scale }, strip.scale);
            truncated = strip.truncated;
        }
    }
    const id = await openEditor(blob, mode, truncated, sender.tab);
    return { status: 'opened', id };
}

// Kaynak sayfanın adresi ve başlığı yalnız yerel geçmişte, yakalamaları ayırt etmek için saklanır
async function openEditor(blob, mode, truncated, tab) {
    const bitmap = await createImageBitmap(blob);
    const meta = { mode, width: bitmap.width, height: bitmap.height, truncated, url: tab.url || '', title: tab.title || '' };
    bitmap.close();
    const id = await CaptureStore.save(blob, meta);
    await chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html?id=${id}`) });
    return id;
}

// Gecikme sırasında rozette geri sayım gösterilir; sekme değişirse yakalama yapılmaz
async function countdown(seconds) {
    for (let left = seconds; left > 0; left--) {
        setBadge(String(left));
        await sleep(1000);
    }
    setBadge('');
}

// Aynı anda tek yakalama: iki yakalama aynı sayfayı kaydırıp birbirini bozar. Süren yakalama rozette görünür;
// bu sırada gelen yeni istek yok sayılır, tamamlanmış bir seçim ise sırasını bekler.
let running = null;
function exclusive(work) {
    const mine = work().finally(() => {
        if (running === mine) running = null;
    });
    running = mine;
    return mine;
}

async function finishSelection(sender, message) {
    while (running) await running.catch(() => {});
    return exclusive(() => finishRegion(sender, message));
}

function runCapture(mode) {
    if (running) return Promise.resolve({ status: 'busy' });
    return exclusive(() => startCapture(mode));
}

async function startCapture(mode) {
    const tab = await activeTab();
    if (mode === 'region' || mode === 'element') {
        await startSelection(tab, mode);
        return { status: 'selecting' };
    }
    const { delay } = await chrome.storage.local.get({ delay: CaptureSettings.DEFAULTS.delay });
    if (delay > 0) await countdown(delay);
    if ((await activeTab()).id !== tab.id) throw new Error('errTabChanged');
    if (mode === 'full') {
        const result = await captureFullPage(tab);
        return { status: 'opened', id: await openEditor(await canvasBlob(result.canvas), mode, result.truncated, tab) };
    }
    return { status: 'opened', id: await openEditor(await captureVisible(tab.id), mode, false, tab) };
}

// Kısayol, sağ tık menüsü ve sayfadaki seçimden başlayan yakalamada popup yoktur: neden rozetle birlikte simgenin ipucuna yazılır
let errorTitleTimer = null;
function reportFailure(error) {
    console.error('CaptureHub:', error);
    const reason = chrome.i18n.getMessage(error.message) || chrome.i18n.getMessage('captureFailed');
    setBadge('!');
    chrome.action.setTitle({ title: `CaptureHub: ${reason}` });
    clearTimeout(errorTitleTimer);
    errorTitleTimer = setTimeout(() => {
        setBadge('');
        chrome.action.setTitle({ title: chrome.i18n.getMessage('actionTitle') });
    }, ERROR_TITLE_MS);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    let work = null;
    if (message.action === 'capture') work = runCapture(message.mode);
    if (message.action === 'region-selected') {
        // Seçici sayfada hata gösteremez: neden rozete ve simgenin ipucuna yazılır
        work = finishSelection(sender, message);
        work.catch(reportFailure);
    }
    if (!work) return false;
    work.then((result) => sendResponse({ ok: true, ...result }), (error) => sendResponse({ ok: false, error: error.message }));
    return true;
});

const COMMAND_MODES = { capture_visible: 'visible', capture_full: 'full', capture_region: 'region', capture_element: 'element' };

chrome.commands.onCommand.addListener((command) => {
    if (COMMAND_MODES[command]) runCapture(COMMAND_MODES[command]).catch(reportFailure);
});

// Araç çubuğu simgesinin sağ tık menüsü. Chrome bu menüde en fazla altı üst düzey öğe gösterir.
const MENU_ITEMS = [
    ['visible', 'cmdVisible'], ['full', 'cmdFull'], ['region', 'cmdRegion'], ['element', 'cmdElement'],
    ['history', 'menuHistory'], ['settings', 'menuSettings']
];

chrome.runtime.onInstalled.addListener(async () => {
    // Güncellemede eski öğeler kalırsa aynı kimlikle oluşturmak hata verir; önce temizlenir
    await chrome.contextMenus.removeAll();
    for (const [id, message] of MENU_ITEMS) {
        chrome.contextMenus.create({ id, title: chrome.i18n.getMessage(message), contexts: ['action'] });
    }
});

function handleMenuClick(info) {
    if (info.menuItemId === 'settings') return chrome.runtime.openOptionsPage();
    if (info.menuItemId === 'history') return chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#history') });
    return runCapture(info.menuItemId).catch(reportFailure);
}

chrome.contextMenus.onClicked.addListener(handleMenuClick);
