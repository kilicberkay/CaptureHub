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
// Sayfa başına dönünce başlığın eski boyuna gelmesi için bekleme
const LAYOUT_WAIT_MS = 400;
// Bir dilimde geçiş ve animasyonların bitmesi için en uzun bekleme
const ANIMATION_TIMEOUT_MS = 1200;
// Sabit öğeler gizlendikten sonra yeniden çizim için bekleme
const HIDE_WAIT_MS = 60;
// Komşu dilimler bu kadar (CSS pikseli) örtüşür: kesirli ölçekte (%110, %125) yuvarlama, dilim arasında boş satır bırakmasın
const SLICE_OVERLAP = 2;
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
// daha uzun bir kaydırılabilir kapsayıcı (body ya da aynı kaynaklı iframe dahil) varsa onu kullanır. Durum
// window.__capturehub içinde tutulur. selected: seçicinin bulduğu alanlar kullanılır; dikey (window.__capturehubScroller,
// yoksa pencere) ve yatay (window.__capturehubSideways). auto false ise kapsayıcı aranmaz, pencere kaydırılır.
// wide: yatay taşma tüm eniyle ölçülür ("page": yalnız belirgin taşma, "element": her taşma, "": ölçülmez).
function measurePage(selected, wide, auto = true) {
    const root = document.scrollingElement || document.documentElement;
    // clientWidth/clientHeight: pencerenin kaydırma çubukları dilimlere girmesin
    const width = root.clientWidth;
    const height = root.clientHeight;
    const windowRange = root.scrollHeight - height;
    const state = {
        scroller: selected ? window.__capturehubScroller : null, side: null, frame: null, offset: { x: 0, y: 0 }, clip: null, layout: null,
        windowX: window.scrollX, windowY: window.scrollY, originX: 0, scrollX: 0, scrollY: 0, sideX: 0, frameX: 0, frameY: 0, restore: [], hidden: []
    };
    window.__capturehub = state;
    if (!selected && auto && windowRange < height * 0.25) {
        let bestArea = 0;
        const consider = (el, frame) => {
            const isRoot = el === el.ownerDocument.scrollingElement;
            // iframe'den büyük iç alanın sonu iframe kaymadan görünmez; iframe'in kendi kaydırması kullanılır
            if (frame && !isRoot && (el.clientHeight > frame.clientHeight + 1 || el.clientWidth > frame.clientWidth + 1)) return;
            if (el === root || el.clientHeight < height * 0.6 || el.scrollHeight - el.clientHeight <= Math.max(1, windowRange)) return;
            const { overflowY } = getComputedStyle(el);
            if (isRoot ? /(hidden|clip)/.test(overflowY) : !/(auto|scroll)/.test(overflowY)) return;
            const rect = el.getBoundingClientRect();
            const area = isRoot ? el.clientWidth * el.clientHeight : rect.width * rect.height;
            if (area > bestArea) {
                bestArea = area;
                state.scroller = el;
                state.frame = frame;
            }
        };
        for (const el of CaptureGeometry.deepElements(document)) {
            consider(el, null);
            if (el.localName !== 'iframe' || el.clientHeight < height * 0.6 || el.clientWidth < width * 0.6) continue;
            // ponytail: yalnız aynı kaynaklı iframe okunabilir. Sınır: başka kaynaklı iframe görünen kısmıyla alınır.
            // Yükseltme: o kaynağa erişim izni istenirse (gizlilik metni de değişir).
            const inner = el.contentDocument;
            if (inner && inner.scrollingElement) for (const child of CaptureGeometry.deepElements(inner)) consider(child, el);
        }
    }
    // Bölüme yapışan kaydırma (scroll snap) istenen konumu değiştirir ve dilimler arasında boşluk bırakır
    const side = selected ? window.__capturehubSideways : null;
    for (const el of [...(state.scroller ? [state.scroller] : [document.documentElement, document.body]), side]) {
        if (el) state.restore.push(CaptureGeometry.overrideStyle(el, { 'scroll-snap-type': 'none' }));
    }
    const page = { viewportWidth: window.innerWidth, width, height, dpr: window.devicePixelRatio };
    const isWide = (el, visible) => wide && el.scrollWidth > (wide === 'page' ? visible * 1.05 : visible + 1);
    // Tuvalin kenar sınırı; görüntüye eklenen yan sütunlar bundan düşülür
    const widthLimit = Math.floor(32000 / page.dpr);
    // En soldaki konuma kaydırır; sağdan sola sayfalarda yatay konum eksidir, en soldaki sıfır kabul edilir
    const toLeft = (el) => {
        (el || window).scrollTo({ left: -1e7, behavior: 'instant' });
        state.originX = el ? el.scrollLeft : window.scrollX;
    };
    // Öğe, dikey kayandan ayrı bir alanda yatay kayıyorsa görünen en o alanınkidir
    const sideView = (clip) => {
        state.side = side;
        state.sideX = side.scrollLeft;
        side.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        const box = side.getBoundingClientRect();
        const x = Math.max(clip.x, box.left + side.clientLeft);
        const right = Math.min(clip.x + clip.width, box.left + side.clientLeft + side.clientWidth);
        toLeft(side);
        return { ...clip, x, width: Math.max(1, right - x) };
    };
    if (state.scroller) {
        const el = state.scroller;
        // iframe'in kendi sayfası kayıyorsa görünen alan iframe'in içidir; öğenin kutusu tüm sayfa boyundadır
        const isRoot = el === el.ownerDocument.scrollingElement;
        // ponytail: kapsayıcı görünüme sığdırılır. Sınır: görünümden yüksek kapsayıcı yalnızca görünen kısmıyla yakalanır.
        // Yükseltme: kapsayıcıyı parça parça kaydırıp birleştirme eklenince.
        state.scrollX = el.scrollLeft;
        state.scrollY = el.scrollTop;
        if (state.frame) {
            const { scrollX, scrollY } = state.frame.contentWindow;
            Object.assign(state, { frameX: scrollX, frameY: scrollY });
        }
        (isRoot ? state.frame : el).scrollIntoView({ block: 'nearest', behavior: 'instant' });
        if (state.frame) {
            const outer = state.frame.getBoundingClientRect();
            state.offset = { x: outer.left + state.frame.clientLeft, y: outer.top + state.frame.clientTop };
        }
        const inner = isRoot ? { left: 0, top: 0, width: el.clientWidth, height: el.clientHeight } : el.getBoundingClientRect();
        const box = { x: inner.left + state.offset.x, y: inner.top + state.offset.y, width: inner.width, height: inner.height };
        // Seçilen aralıkta çevre (üst çubuk, menü) eklenmez: çerçeve tüm görünüm sayılır
        const frame = selected ? { x: 0, y: 0, width, height } : CaptureGeometry.clampRect(box, width, height);
        state.clip = CaptureGeometry.clampRect({
            x: box.x + el.clientLeft, y: box.y + el.clientTop, width: el.clientWidth, height: el.clientHeight
        }, width, height);
        const cut = state.clip.height < el.clientHeight - 1;
        if (side && side !== el) {
            state.clip = sideView(state.clip);
            return {
                ...page, widthLimit, contentWidth: side.scrollWidth, clip: state.clip, frame, viewportHeight: state.clip.height,
                pageHeight: el.scrollHeight, inContainer: true, originX: state.originX, cut
            };
        }
        state.side = el;
        state.sideX = state.scrollX;
        let contentWidth = state.clip.width;
        const scrollsX = isRoot ? !/(hidden|clip)/.test(getComputedStyle(el).overflowX) : /(auto|scroll)/.test(getComputedStyle(el).overflowX);
        if (scrollsX && isWide(el, el.clientWidth)) {
            contentWidth = el.scrollWidth;
            toLeft(el);
        }
        return {
            ...page, widthLimit: widthLimit - Math.ceil(width - frame.width), contentWidth, clip: state.clip, frame,
            viewportHeight: state.clip.height, pageHeight: el.scrollHeight, inContainer: true,
            originX: contentWidth > state.clip.width ? state.originX : state.scrollX, cut
        };
    }
    state.clip = { x: 0, y: 0, width, height };
    if (side) {
        const frame = state.clip;
        state.clip = sideView(frame);
        return {
            ...page, widthLimit, contentWidth: side.scrollWidth, clip: state.clip, frame, viewportHeight: height,
            pageHeight: root.scrollHeight, inContainer: false, originX: state.originX
        };
    }
    let contentWidth = width;
    // ponytail: tam sayfada küçük taşmalar (%5'e kadar) çoğunlukla sayfa kusurudur ve alınmaz. Sınır: o kısım görüntüye
    // girmez. Yükseltme: gerçek içerik kesildiği bildirilirse eşik düşürülür.
    const hidden = [document.documentElement, document.body].some((el) => el && /(hidden|clip)/.test(getComputedStyle(el).overflowX));
    if (!hidden && isWide(root, width)) {
        contentWidth = root.scrollWidth;
        toLeft(null);
    }
    return {
        ...page, widthLimit, contentWidth, clip: state.clip, frame: state.clip, viewportHeight: height, pageHeight: root.scrollHeight, inContainer: false,
        originX: contentWidth > width ? state.originX : state.windowX
    };
}

// Sayfa başındayken çağrılır: akıştaki öğelerin konum türü ve yüksekliği saklanır. Kaydırınca küçülen ya da sabitlenen
// başlık bununla eski yerine ve boyuna döner; yoksa altındaki içerik yukarı kayar ve görüntüde eksik kalır.
function recordLayout() {
    const state = window.__capturehub;
    state.layout = new Map();
    for (const el of CaptureGeometry.deepElements(state.frame ? state.frame.contentDocument : document)) {
        const { position } = getComputedStyle(el);
        if (position !== 'fixed' && position !== 'absolute' && el.offsetHeight) state.layout.set(el, { position, height: el.offsetHeight });
    }
    const root = document.scrollingElement || document.documentElement;
    return (state.scroller || root).scrollHeight;
}

// Kaydırmadan sonra çağrılır. Yapışkan öğeler doğal yerlerine sabitlenir (bir kez görünürler); sabit öğeler dilime göre
// gizlenir: üst başlık ve yan menü yalnız sayfa başında (first), alt bar yalnız sayfa sonunda (last) görünür.
// İlk dilimde görünen açık iletişim kutularının dikdörtgenlerini döndürür.
function applyFixedVisibility(first, last) {
    const state = window.__capturehub;
    for (const undo of state.hidden.splice(0)) undo();
    const dialogs = [];
    if (first && last) return dialogs;
    // Kaydırılan alanı içeren sabit kabuk gizlenirse sayfanın tamamı boş çıkar
    const shells = new Set();
    for (let node = state.scroller; node; node = node.assignedSlot || node.parentNode || node.host || (node.defaultView && node.defaultView.frameElement)) shells.add(node);
    const { clip, layout } = state;
    const framed = state.frame ? CaptureGeometry.deepElements(state.frame.contentDocument) : [];
    for (const el of [...CaptureGeometry.deepElements(document), ...framed]) {
        const { position, zIndex } = getComputedStyle(el);
        const natural = layout && layout.get(el);
        // Yapışkan öğe ya da kaydırınca sabitlenip akıştan çıkan öğe; yüksekliği değiştiyse sayfa başındaki boyuna döner
        const resized = natural && natural.position === 'sticky' && Math.abs(el.offsetHeight - natural.height) > 1;
        if (position === 'sticky' || resized || (position === 'fixed' && natural)) {
            state.restore.push(CaptureGeometry.overrideStyle(el, {
                transition: 'none', position: 'relative', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto',
                ...(natural && Math.abs(el.offsetHeight - natural.height) > 1 ? {
                    'box-sizing': 'border-box', height: `${natural.height}px`, 'min-height': `${natural.height}px`, 'max-height': `${natural.height}px`
                } : {})
            }));
            continue;
        }
        if (position !== 'fixed' || shells.has(el)) continue;
        const inner = el.getBoundingClientRect();
        if (inner.width === 0 || inner.height === 0) continue;
        // iframe içindeki öğenin konumu iframe'e göredir
        const view = el.ownerDocument.defaultView;
        const { x: dx, y: dy } = view === window ? { x: 0, y: 0 } : state.offset;
        const rect = new DOMRect(inner.x + dx, inner.y + dy, inner.width, inner.height);
        // Kapsayıcının dışındaki öğeler (üst çubuk, menü) görüntüye zaten bir kez girer
        const outside = rect.right <= clip.x || rect.left >= clip.x + clip.width || rect.bottom <= clip.y || rect.top >= clip.y + clip.height;
        if (outside) continue;
        // Açık iletişim kutusunun karartması gizlenemez; kutu da yeri ne olursa olsun yalnız sayfa başında görünür
        const modal = el.matches(':modal');
        if (modal && first) {
            dialogs.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
            continue;
        }
        if (!modal && (CaptureGeometry.fixedShown(first, last, inner, view.innerWidth, view.innerHeight)
            || CaptureGeometry.isBackdrop(inner, zIndex, Boolean(el.textContent.trim()), view.innerWidth, view.innerHeight))) continue;
        // opacity: görünürlüğü kendi belirleyen alt öğeler de gizlenir; geçiş animasyonu kapatılır
        state.hidden.push(CaptureGeometry.overrideStyle(el, { transition: 'none', opacity: '0' }));
    }
    return dialogs;
}

// Kaydırma animasyonlu olmasın diye anlık yapılır; gerçek konum ve güncel yükseklik okunup döndürülür. x null ise yatay
// konum korunur; y null ise kaydırılmaz, yalnız okunur.
function scrollPageTo(y, x) {
    const { scroller, side, originX } = window.__capturehub;
    if (y !== null) {
        (scroller || window).scrollTo({ top: y, behavior: 'instant' });
        if (x !== null) (side || window).scrollTo({ left: originX + x, behavior: 'instant' });
    }
    return {
        x: x === null ? 0 : (side ? side.scrollLeft : window.scrollX) - originX,
        y: scroller ? scroller.scrollTop : window.scrollY,
        pageHeight: (scroller || document.scrollingElement || document.documentElement).scrollHeight
    };
}

// Kullanıcının kaldığı konuma döner ve geçici stilleri geri alır
function restorePage() {
    const state = window.__capturehub;
    if (!state) return;
    // Aynı öğe birden çok kez değiştirilmiş olabilir: sondan başa geri alınır
    for (const undo of [...state.restore, ...state.hidden].reverse()) undo();
    if (state.side) state.side.scrollTo({ left: state.sideX, behavior: 'instant' });
    if (state.frame) state.frame.contentWindow.scrollTo({ left: state.frameX, top: state.frameY, behavior: 'instant' });
    if (state.scroller) state.scroller.scrollTo({ left: state.scrollX, top: state.scrollY, behavior: 'instant' });
    window.scrollTo({ left: state.windowX, top: state.windowY, behavior: 'instant' });
    delete window.__capturehub;
}

// Sayfada çalışır: görünümdeki hassas bilgilerin dikdörtgenleri (görünüm koordinatı) ve türü; metnin kendisi döndürülmez.
function findSensitive() {
    const state = window.__capturehub;
    const frame = state && state.frame;
    const found = [];
    const add = (kind, rect, dx, dy) => {
        const x = rect.x + dx;
        const y = rect.y + dy;
        if (rect.width < 2 || rect.height < 2 || x + rect.width <= 0 || y + rect.height <= 0 || x >= window.innerWidth || y >= window.innerHeight) return;
        found.push({ kind, x: x - 2, y: y - 2, width: rect.width + 4, height: rect.height + 4 });
    };
    for (const doc of [document, ...(frame ? [frame.contentDocument] : [])]) {
        const [dx, dy] = doc === document ? [0, 0] : [state.offset.x, state.offset.y];
        for (const el of CaptureGeometry.deepElements(doc)) {
            if (['script', 'style', 'noscript', 'template'].includes(el.localName)) continue;
            const visible = () => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
            if (['input', 'textarea'].includes(el.localName)) {
                const [match] = el.type === 'password' ? [] : CaptureSensitive.find(el.value);
                if (match && visible()) add(match.kind, el.getBoundingClientRect(), dx, dy);
                continue;
            }
            for (const node of el.childNodes) {
                if (node.nodeType !== Node.TEXT_NODE || !/@|\d{2}/.test(node.data)) continue;
                const matches = CaptureSensitive.find(node.data);
                if (!matches.length || !visible()) continue;
                for (const { kind, start, end } of matches) {
                    const range = doc.createRange();
                    range.setStart(node, start);
                    range.setEnd(node, end);
                    for (const rect of range.getClientRects()) add(kind, rect, dx, dy);
                }
            }
        }
    }
    // Aşırı uzun listelerde kayıt şişmesin
    return found.slice(0, 300);
}

// Sayfada çalışır: tamamlanmamış görsellerin yüklenmesini (ya da hata vermesini) en fazla timeout kadar bekler
function waitForImages(timeout) {
    const { frame } = window.__capturehub;
    const pending = [document, ...(frame ? [frame.contentDocument] : [])].flatMap((doc) => Array.from(doc.images)).filter((img) => !img.complete);
    const loaded = pending.map((img) => new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
    }));
    return Promise.race([Promise.all(loaded), new Promise((resolve) => setTimeout(resolve, timeout))]).then(() => pending.length);
}

// Sayfada çalışır: kısa süre içinde bitecek geçiş ve animasyonları (ör. görünüme girince beliren içerik) bekler.
// Sonsuz ya da uzun animasyonlar ve kaydırmaya bağlı olanlar beklenmez.
function waitForAnimations(timeout) {
    const { frame } = window.__capturehub;
    const running = [document, ...(frame ? [frame.contentDocument] : [])].flatMap((doc) => doc.getAnimations()
        .filter((animation) => animation.timeline === doc.timeline && animation.playState === 'running' && animation.effect
            && animation.effect.getComputedTiming().endTime - (animation.currentTime || 0) <= timeout));
    return Promise.race([
        Promise.allSettled(running.map((animation) => animation.finished)),
        new Promise((resolve) => setTimeout(resolve, timeout))
    ]).then(() => running.length);
}

// Tembel (loading="lazy") görseller ve kaydırdıkça eklenen içerik görünüme girmeden yüklenmez: dilimlerden önce sayfa
// from konumundan end'e kadar hızla kaydırılır. Sayfa uzadıkça devam eder; son yüksekliği döndürür.
async function preloadPage(target, page, from, end) {
    let y = from;
    for (;;) {
        const [{ result }] = await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [y, null] });
        await sleep(PRELOAD_STEP_MS);
        let last = Math.min(end, result.pageHeight) - page.viewportHeight;
        if (y >= last) {
            await sleep(PRELOAD_END_MS);
            await chrome.scripting.executeScript({ target, func: waitForImages, args: [PRELOAD_TIMEOUT_MS] });
            const [{ result: settled }] = await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [y, null] });
            last = Math.min(end, settled.pageHeight) - page.viewportHeight;
            if (y >= last) return settled.pageHeight;
        }
        y = Math.min(y + page.viewportHeight, last);
    }
}

// Tüm sayfayı ya da (range verilirse) sayfa koordinatında { top, height } aralığını kaydırarak yakalar. Aralıkta left ve
// width de varsa yatay taşan kısım da alınır; sonucun originX'i görüntünün sol kenarının sayfadaki yeridir. Görünümden uzun öğe ve bölge bu yolla tamamıyla alınır. selected: aralık, seçicinin bulduğu kapsayıcının koordinatındadır.
// Aralık alınamıyorsa (kapsayıcı seçilmemiş ya da görünümden yüksek) yalnız inContainer döner.
async function captureFullPage(tab, range = null, selected = false) {
    const target = { tabId: tab.id };
    await chrome.scripting.executeScript({ target, files: ['scripts/geometry.js', 'scripts/sensitive.js'] });
    const [{ result: page }] = await chrome.scripting.executeScript({ target, func: measurePage, args: [selected, !range ? 'page' : range.width ? 'element' : '', !range] });
    // Yatay taşan içerikte alınacak sütunlar; uzaktaki geniş öğede tuval öğenin sol kenarından başlar
    const wide = page.contentWidth > page.clip.width;
    const from = range && wide ? Math.max(0, range.left - page.originX) : 0;
    const wanted = !wide ? page.clip.width : range ? Math.min(range.left - page.originX + range.width, page.contentWidth) - from : page.contentWidth;
    const span = { left: from, width: Math.min(wanted, page.widthLimit) };
    const top = range ? Math.max(0, range.top) : 0;
    const rangeHeight = range ? range.height - (top - range.top) : 0;
    const slices = [];
    let height;
    try {
        if (range && page.inContainer && (!selected || page.cut)) return { inContainer: true };
        // Tuvale sığmayan kısım boşuna kaydırılıp yakalanmaz (sonsuz akışta kaydırma da burada durur)
        const limit = top + Math.ceil(CaptureGeometry.maxCanvasHeight(span.width * page.dpr) / page.dpr);
        if (page.pageHeight > page.viewportHeight) {
            page.pageHeight = await preloadPage(target, page, top, range ? Math.min(limit, top + rangeHeight) : limit);
        }
        if (!range && page.pageHeight > page.viewportHeight) {
            await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [0, null] });
            await sleep(LAYOUT_WAIT_MS);
            const [{ result: naturalHeight }] = await chrome.scripting.executeScript({ target, func: recordLayout });
            page.pageHeight = Math.max(page.pageHeight, naturalHeight);
        }
        height = Math.min(range ? rangeHeight : page.pageHeight, page.pageHeight - top);
        const offsets = CaptureGeometry.planRange(top, height, page.viewportHeight, page.pageHeight, SLICE_OVERLAP).filter((y) => y < limit);
        const end = page.pageHeight - page.viewportHeight;
        // Yatay taşan sayfada her satır soldan sağa birkaç dilimde alınır
        const columns = wide ? CaptureGeometry.planRange(span.left, span.width, page.clip.width, page.contentWidth, SLICE_OVERLAP) : [null];
        const steps = offsets.flatMap((y) => columns.map((x) => ({ x, y })));
        for (const { x, y } of steps) {
            await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [y, x] });
            await sleep(RENDER_WAIT_MS);
            // Sabit öğeler kaydırmadan sonra aranır: kaydırınca sabitlenen başlıklar da bulunur
            const [{ result: dialogs }] = await chrome.scripting.executeScript({ target, func: applyFixedVisibility, args: [x === columns[0] && y <= 0, x === columns[0] && y >= end] });
            // Başlığın eski boyuna dönmesi sayfayı kaydırmış olabilir: konum yeniden verilir ve okunur
            await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [y, x] });
            await chrome.scripting.executeScript({ target, func: waitForAnimations, args: [ANIMATION_TIMEOUT_MS] });
            await sleep(HIDE_WAIT_MS);
            // Biten bir geçiş sayfayı kaydırmış olabilir: dilimin yeri, yakalamadan hemen önceki konumdur
            const [{ result: scrolled }] = await chrome.scripting.executeScript({ target, func: scrollPageTo, args: [null, x] });
            const [{ result: found }] = await chrome.scripting.executeScript({ target, func: findSensitive });
            slices.push({ x: scrolled.x, y: scrolled.y, dialogs, found, blob: await captureVisible(tab.id) });
            setBadge(`${slices.length}/${steps.length}`);
        }
    } finally {
        await chrome.scripting.executeScript({ target, func: restorePage });
        setBadge('');
    }
    const result = await stitch(slices, page, top, height, span);
    return { ...result, truncated: result.truncated || span.width < wanted, originX: page.originX + span.left };
}

// Dilimleri, her birinin kaydırma konumuna göre tek bir tuvalde birleştirir; tuval aralığın başından (ve span.left'ten) başlar.
// Kapsayıcı kayıyorsa çevresi (frame dışı) bir kez eklenir: üst çubuk ve yan menüler ilk dilimden, alt çubuk son dilimden.
async function stitch(slices, page, top, height, span) {
    const first = await createImageBitmap(slices[0].blob);
    const scale = first.width / page.viewportWidth;
    const px = (value) => Math.round(value * scale);
    const crop = CaptureGeometry.scaleRect(page.clip, scale);
    const { frame } = page;
    const left = px(frame.x);
    const above = px(frame.y);
    const rightX = px(frame.x + frame.width);
    // Kesirli ölçekte görünümün yuvarlanmış boyu görüntüden bir piksel uzun olabilir
    const right = Math.max(0, Math.min(px(page.width), first.width) - rightX);
    const belowY = px(frame.y + frame.height);
    const viewHeight = Math.min(px(page.height), first.height);
    const below = Math.max(0, viewHeight - belowY);
    // Yuvarlama yüzünden ekran görüntüsü hesaplanandan bir piksel kısa olabilir: tuval gerçekten çizilen yerde biter
    const drawnWidth = Math.min(crop.width, first.width - crop.x);
    const drawnHeight = Math.min(crop.height, first.height - crop.y);
    const contentWidth = page.contentWidth > page.clip.width
        ? Math.min(px(span.width), px(Math.max(...slices.map((slice) => slice.x)) - span.left) + drawnWidth) : drawnWidth;
    const contentHeight = Math.min(px(height), px(Math.max(...slices.map((slice) => slice.y)) - top) + drawnHeight);
    const width = left + contentWidth + right;
    const fullHeight = above + contentHeight + below;
    const maxHeight = CaptureGeometry.maxCanvasHeight(width);
    const canvas = new OffscreenCanvas(width, Math.min(fullHeight, maxHeight));
    const ctx = canvas.getContext('2d');
    // Üst ve alt çubuk bir ekran enindedir; daha geniş içerikte son piksel sütunuyla (zemin rengi) uzatılır
    const drawStrip = (bitmap, fromY, stripHeight, toY) => {
        ctx.drawImage(bitmap, crop.x, fromY, drawnWidth, stripHeight, left, toY, drawnWidth, stripHeight);
        if (contentWidth > drawnWidth) {
            ctx.drawImage(bitmap, crop.x + drawnWidth - 1, fromY, 1, stripHeight, left + drawnWidth, toY, contentWidth - drawnWidth, stripHeight);
        }
    };
    for (const slice of slices) {
        const bitmap = await createImageBitmap(slice.blob);
        ctx.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, left + px(slice.x - span.left), above + px(slice.y - top), crop.width, crop.height);
        if (below > 0 && slice === slices.at(-1)) {
            drawStrip(bitmap, belowY, below, above + contentHeight);
        }
        bitmap.close();
    }
    // Kısa sayfada sonraki dilim ilkinin üstüne biner ve orada gizli olan iletişim kutusunu siler: kutu yeniden çizilir
    for (const dialog of slices[0].dialogs) {
        const box = CaptureGeometry.scaleRect(dialog, scale);
        const x = Math.max(box.x, crop.x);
        const y = Math.max(box.y, crop.y);
        const w = Math.min(box.x + box.width, crop.x + drawnWidth) - x;
        const h = Math.min(box.y + box.height, crop.y + drawnHeight) - y;
        if (w > 0 && h > 0) ctx.drawImage(first, x, y, w, h, left + x - crop.x, above + y - crop.y, w, h);
    }
    if (above > 0) drawStrip(first, 0, above, 0);
    // Yan sütunlar bir ekran yüksekliğindedir; altları son piksel satırıyla (zemin rengi) uzatılır
    const sideHeight = viewHeight;
    for (const [fromX, toX, sideWidth] of [[0, 0, left], [rightX, left + contentWidth, right]]) {
        if (sideWidth <= 0) continue;
        ctx.drawImage(first, fromX, 0, sideWidth, sideHeight, toX, 0, sideWidth, sideHeight);
        if (canvas.height > sideHeight) {
            ctx.drawImage(first, fromX, sideHeight - 1, sideWidth, 1, toX, sideHeight, sideWidth, canvas.height - sideHeight);
        }
    }
    first.close();

    // Bulgular, parçalarıyla aynı yere taşınır: kayan alan, üst/alt çubuk ya da yan sütun. Örtüşen dilimlerde bir kez sayılır.
    const found = [];
    slices.forEach((slice, i) => {
        for (const item of slice.found || []) {
            const box = CaptureGeometry.scaleRect(item, scale);
            const middleX = box.x + box.width / 2;
            const middleY = box.y + box.height / 2;
            let x = left + box.x - crop.x;
            let y = above + box.y - crop.y;
            if (middleX < left || middleX >= rightX) {
                if (i > 0) continue;
                [x, y] = [middleX < left ? box.x : left + contentWidth + box.x - rightX, box.y];
            } else if (middleY < above) {
                if (i > 0) continue;
                y = box.y;
            } else if (middleY >= belowY && below > 0) {
                if (i < slices.length - 1) continue;
                y = above + contentHeight + box.y - belowY;
            } else {
                x += px(slice.x - span.left);
                y += px(slice.y - top);
            }
            if (!found.some((f) => f.kind === item.kind && Math.abs(f.x - x) < 4 * scale && Math.abs(f.y - y) < 4 * scale)) {
                found.push({ kind: item.kind, x, y, width: box.width, height: box.height });
            }
        }
    });
    return { canvas, scale, found: cropFound(found, { x: 0, y: 0, width: canvas.width, height: canvas.height }), inContainer: false, truncated: fullHeight > maxHeight };
}

// Görüntü pikselindeki bulguları kırpılan alana taşır; alanın dışında kalanlar atılır
function cropFound(found, crop) {
    return found.map((f) => {
        const x = Math.max(f.x, crop.x);
        const y = Math.max(f.y, crop.y);
        return {
            kind: f.kind, x: x - crop.x, y: y - crop.y,
            width: Math.min(f.x + f.width, crop.x + crop.width) - x, height: Math.min(f.y + f.height, crop.y + crop.height) - y
        };
    }).filter((f) => f.width > 1 && f.height > 1);
}

// Sayfaya erişilemezse (ör. tarayıcının PDF görüntüleyicisi) yakalama bulgusuz sürer
async function visibleFindings(tabId) {
    const target = { tabId };
    try {
        await chrome.scripting.executeScript({ target, files: ['scripts/geometry.js', 'scripts/sensitive.js'] });
        const [{ result }] = await chrome.scripting.executeScript({ target, func: findSensitive });
        return result || [];
    } catch {
        return [];
    }
}

// Görünen alan ve içindeki hassas bilgilerin görüntüdeki yerleri
async function captureWithFindings(tabId) {
    const rects = await visibleFindings(tabId);
    const blob = await captureVisible(tabId);
    const bitmap = await createImageBitmap(blob);
    const { innerWidth } = (await pageView(tabId).catch(() => null)) || { innerWidth: bitmap.width };
    const scale = bitmap.width / innerWidth;
    const found = cropFound(rects.map((f) => ({ kind: f.kind, ...CaptureGeometry.scaleRect(f, scale) })), { x: 0, y: 0, width: bitmap.width, height: bitmap.height });
    return { blob, bitmap, found };
}

// Sekmedeki sayfanın kaydırma konumu ve ölçüleri
async function pageView(tabId) {
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
            const root = document.scrollingElement || document.documentElement;
            // Sağdan sola sayfada taşan kısım solda, eksi koordinattadır
            const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
            return {
                left: rtl ? root.clientWidth - root.scrollWidth : 0,
                innerWidth: window.innerWidth, innerHeight: window.innerHeight, scrollX: window.scrollX, scrollY: window.scrollY,
                pageWidth: Math.max(window.innerWidth, root.scrollWidth), pageHeight: Math.max(window.innerHeight, root.scrollHeight)
            };
        }
    });
    return result;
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
async function cropTo(source, found, rect, scale) {
    const crop = CaptureGeometry.clampRect(CaptureGeometry.scaleRect(rect, scale), source.width, source.height);
    const canvas = new OffscreenCanvas(Math.max(1, crop.width), Math.max(1, crop.height));
    canvas.getContext('2d').drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    return { blob: await canvas.convertToBlob({ type: 'image/png' }), found: cropFound(found, crop) };
}

// Seçim sayfa koordinatındadır (rect) ve seçim anındaki kaydırma (scroll) ile gelir. Görünüme sığıyorsa görünen alandan
// kırpılır; sığmıyorsa (uzun öğe, kenarda kaydırılarak büyütülen bölge) o aralık kaydırılıp birleştirilerek alınır.
// wide: öğe pencereden geniştir ve sayfa yatay da kayar.
// container: seçimin bir kısmı kendi içinde kayan bir alanda gizliyse o alanın koordinatındaki dikdörtgen; alan kaydırılarak alınır.
async function finishRegion(sender, { mode, rect, container, wide, scroll, viewport }) {
    const inView = { x: rect.x - scroll.x, y: rect.y - scroll.y, width: rect.width, height: rect.height };
    const fits = inView.y >= 0 && inView.y + inView.height <= viewport.height + 1;
    let result;
    let truncated = false;
    const cropVisible = async () => {
        const { bitmap, found } = await captureWithFindings(sender.tab.id);
        const cropped = await cropTo(bitmap, found, inView, bitmap.width / viewport.width);
        bitmap.close();
        return cropped;
    };
    if (fits && !container && !wide) {
        result = await cropVisible();
    } else {
        const strip = await captureFullPage(sender.tab, {
            top: (container || rect).y, height: rect.height, ...(wide ? { left: (container || rect).x, width: rect.width } : {})
        }, Boolean(container));
        // Aralık yakalanamadıysa görünen kısım kırpılır
        if (strip.inContainer) {
            result = await cropVisible();
        } else {
            result = await cropTo(strip.canvas, strip.found, { x: (container || rect).x - strip.originX, y: 0, width: rect.width, height: strip.canvas.height / strip.scale }, strip.scale);
            truncated = strip.truncated;
        }
    }
    const id = await openEditor(result.blob, mode, truncated, sender.tab, result.found);
    return { status: 'opened', id };
}

// Kaynak sayfanın adresi ve başlığı yalnız yerel geçmişte, yakalamaları ayırt etmek için saklanır
async function openEditor(blob, mode, truncated, tab, found = []) {
    const bitmap = await createImageBitmap(blob);
    const meta = { mode, width: bitmap.width, height: bitmap.height, truncated, url: tab.url || '', title: tab.title || '', found };
    // Gizli penceredeki yakalama geçmişe girmez, adresi yazılmaz ve düzenleyici sekmesi kapanınca silinir
    if (tab.incognito) Object.assign(meta, { url: '', title: '', private: true });
    bitmap.close();
    const id = await CaptureStore.save(blob, meta);
    const { afterCapture } = await chrome.storage.local.get({ afterCapture: CaptureSettings.DEFAULTS.afterCapture });
    const then = afterCapture === 'open' ? '' : `&then=${afterCapture}`;
    const editor = await chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html?id=${id}${then}`) });
    if (tab.incognito) await chrome.storage.session.set({ [`private:${editor.id}`]: id });
    return id;
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
    const key = `private:${tabId}`;
    const { [key]: id } = await chrome.storage.session.get(key);
    if (id === undefined) return;
    await CaptureStore.remove(id);
    await chrome.storage.session.remove(key);
});

// Tarayıcı düzenleyici açıkken kapandıysa gizli yakalama açılışta silinir
chrome.runtime.onStartup.addListener(() => CaptureStore.removePrivate());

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

// Son seçilen bölge (sayfa koordinatı); kayan alanda büyütülen seçimin yalnız ekrandaki kısmı saklanır
async function rememberRegion({ mode, rect, container, scroll, viewport }) {
    if (mode !== 'region') return;
    const shown = CaptureGeometry.clampRect({ x: rect.x - scroll.x, y: rect.y - scroll.y, width: rect.width, height: rect.height }, viewport.width, viewport.height);
    const region = container ? { ...shown, x: shown.x + scroll.x, y: shown.y + scroll.y } : rect;
    await chrome.storage.local.set({ lastRegion: { x: region.x, y: region.y, width: region.width, height: region.height } });
}

// Son bölgenin aynısı, seçim yapılmadan; sayfa o bölgeyi içermiyorsa önce seçim istenir
async function repeatRegion(tab) {
    const { lastRegion } = await chrome.storage.local.get('lastRegion');
    if (!lastRegion) throw new Error('errNoRegion');
    const view = await pageView(tab.id);
    const clamped = CaptureGeometry.clampRect({ ...lastRegion, x: lastRegion.x - view.left }, view.pageWidth, view.pageHeight);
    const rect = { ...clamped, x: clamped.x + view.left };
    // Yatayda ekranın dışında kalan bölge kaydırılarak alınır
    const wide = rect.x < view.scrollX || rect.x + rect.width > view.scrollX + view.innerWidth;
    if (rect.width < 4 || rect.height < 4) throw new Error('errNoRegion');
    return finishRegion({ tab }, {
        mode: 'region', rect, container: null, wide,
        scroll: { x: view.scrollX, y: view.scrollY }, viewport: { width: view.innerWidth, height: view.innerHeight }
    });
}

async function finishSelection(sender, message) {
    await rememberRegion(message);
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
    if (mode === 'repeat') return repeatRegion(tab);
    const { delay } = await chrome.storage.local.get({ delay: CaptureSettings.DEFAULTS.delay });
    if (delay > 0) await countdown(delay);
    if ((await activeTab()).id !== tab.id) throw new Error('errTabChanged');
    if (mode === 'full') {
        const result = await captureFullPage(tab);
        return { status: 'opened', id: await openEditor(await canvasBlob(result.canvas), mode, result.truncated, tab, result.found) };
    }
    const { blob, bitmap, found } = await captureWithFindings(tab.id);
    bitmap.close();
    return { status: 'opened', id: await openEditor(blob, mode, false, tab, found) };
}

// Hatanın çeviri anahtarı: Chrome'un İngilizce teknik iletileri kullanıcıya gösterilmez
function errorKey(error) {
    if (/^err[A-Z]/.test(error.message)) return error.message;
    return /cannot access|cannot be scripted|missing host permission/i.test(error.message) ? 'errRestricted' : 'captureFailed';
}

// Kısayol, sağ tık menüsü ve sayfadaki seçimden başlayan yakalamada popup yoktur: neden rozetle birlikte simgenin ipucuna yazılır
let errorTitleTimer = null;
function reportFailure(error) {
    console.error('CaptureHub:', error);
    const reason = chrome.i18n.getMessage(errorKey(error));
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
    work.then((result) => sendResponse({ ok: true, ...result }), (error) => sendResponse({ ok: false, error: errorKey(error) }));
    return true;
});

const COMMAND_MODES = { capture_visible: 'visible', capture_full: 'full', capture_region: 'region', capture_element: 'element', capture_repeat: 'repeat' };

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
    await CaptureStore.removePrivate();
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
