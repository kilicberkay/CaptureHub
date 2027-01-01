// Ekran görüntüsü geometri yardımcıları. Tarayıcıda global, Node'da module.exports (birim testleri).
var CaptureGeometry = (() => {
    // İki köşeden dikdörtgen; sürükleme yönü ne olursa olsun pozitif genişlik ve yükseklik döner
    function normalizeRect(x1, y1, x2, y2) {
        return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
    }

    // Dikdörtgeni [0, maxWidth] x [0, maxHeight] içine kırpar
    function clampRect(rect, maxWidth, maxHeight) {
        const x = Math.max(0, Math.min(rect.x, maxWidth));
        const y = Math.max(0, Math.min(rect.y, maxHeight));
        const right = Math.max(x, Math.min(rect.x + rect.width, maxWidth));
        const bottom = Math.max(y, Math.min(rect.y + rect.height, maxHeight));
        return { x, y, width: right - x, height: bottom - y };
    }

    // CSS pikselinden cihaz pikseline çevirir (ekran görüntüsü cihaz pikseli döndürür)
    function scaleRect(rect, scale) {
        return {
            x: Math.round(rect.x * scale),
            y: Math.round(rect.y * scale),
            width: Math.round(rect.width * scale),
            height: Math.round(rect.height * scale)
        };
    }

    // Sayfanın [top, top + height) aralığını kaplayan kaydırma ofsetleri (görünümden uzun öğe ve bölge için).
    // Son ofset sayfa sonunu aşmaz; aralık sayfadan taşarsa kırpılır. overlap: komşu dilimlerin örtüşmesi.
    function planRange(top, height, viewport, pageHeight, overlap = 0) {
        const last = Math.max(0, Math.min(top + height, pageHeight) - viewport);
        const offsets = [];
        for (let y = Math.max(0, Math.min(top, last)); y < last; y += Math.max(1, viewport - overlap)) offsets.push(y);
        offsets.push(last);
        return offsets;
    }

    // Tuvalin en fazla yüksekliği: Chrome'un kenar sınırı (32767) ve bellek için yaklaşık 200 milyon piksel alan
    function maxCanvasHeight(width) {
        return Math.min(32000, Math.floor(200000000 / Math.max(1, width)));
    }

    // Sabit (fixed) öğe, ekranın üstündeyse yalnız sayfa başında (first), altındaysa yalnız sayfa sonunda (last) görünür.
    // Ekran boyu dar yan menü sayfa başında görünür. Ortadakiler (yüzen düğmeler) hep gizlenir; yoksa tekrar ederler.
    function fixedShown(first, last, rect, viewportWidth, viewportHeight) {
        if (first && last) return true;
        if (rect.height >= viewportHeight * 0.6 && rect.width <= viewportWidth * 0.5) return first;
        const centerY = rect.top + rect.height / 2;
        if (centerY < viewportHeight * 0.3) return first;
        if (centerY > viewportHeight * 0.7) return last;
        return false;
    }

    // Sayfanın arkasında duran tam ekran sabit katman (renk, görsel, tuval) her dilimde görünmelidir. Yazı içeren ya da
    // öne alınmış (z-index > 0) tam ekran katman arka plan değil, örtüdür.
    function isBackdrop(rect, zIndex, hasText, viewportWidth, viewportHeight) {
        if (rect.width < viewportWidth * 0.9 || rect.height < viewportHeight * 0.9) return false;
        const z = Number(zIndex) || 0;
        return z < 0 || (z === 0 && !hasText);
    }

    // Belgedeki tüm öğeler, açık shadow root'ların içi dahil
    function deepElements(root) {
        const found = [];
        for (const el of root.querySelectorAll('*')) {
            found.push(el);
            if (el.shadowRoot) found.push(...deepElements(el.shadowRoot));
        }
        return found;
    }

    // Noktadaki en içteki öğe; açık shadow root'ların içine iner
    function elementAt(x, y) {
        let el = document.elementFromPoint(x, y);
        while (el && el.shadowRoot) {
            const inner = el.shadowRoot.elementFromPoint(x, y);
            if (!inner || inner === el) break;
            el = inner;
        }
        return el;
    }

    // Öğeyi içeren en yakın dikey kaydırılabilir alan (from'un kendisi dahil); sayfanın kendisi kayıyorsa null.
    // Sabit (fixed) öğe dışındaki alanla birlikte kaymaz. sideways: yatay kayan alan aranır.
    function scrollerOf(from, sideways = false) {
        const root = document.documentElement;
        for (let el = from; el && el !== root; el = el.assignedSlot || el.parentElement || el.getRootNode().host) {
            const { overflowX, overflowY, position } = getComputedStyle(el);
            const range = sideways ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
            // html'de overflow yoksa body'nin taşması pencereye aittir
            const isViewport = el === document.scrollingElement || (el === document.body && getComputedStyle(root).overflowY === 'visible');
            if (!isViewport && /(auto|scroll)/.test(sideways ? overflowX : overflowY) && range > 1) return el;
            if (position === 'fixed') return null;
        }
        return null;
    }

    // Satır içi stilleri !important ile geçersiz kılar; eski değerleri (öncelikleriyle) geri yükleyen işlevi döndürür
    function overrideStyle(el, styles) {
        const old = Object.keys(styles).map((name) => [name, el.style.getPropertyValue(name), el.style.getPropertyPriority(name)]);
        for (const [name, value] of Object.entries(styles)) el.style.setProperty(name, value, 'important');
        return () => {
            for (const [name, value, priority] of old) el.style.setProperty(name, value, priority);
        };
    }

    // Konuşma balonunun kutusu; (x1,y1) gösterilen nokta, (x2,y2) yazının sol üst köşesidir
    function calloutBox(item) {
        const pad = item.px * 0.45;
        return { x: item.x2 - pad, y: item.y2 - pad, width: item.w + pad * 2, height: item.h + pad * 2 };
    }

    // Düzenleyici öğeleri: kutu, bulanık, vurgu, büyüteç, çizgi ve ok iki noktayla (x1,y1 ve x2,y2); metin ve numara bir noktayla
    // (x1,y1) tanımlanır, metin w/h ve numara r ile boyutlanır. Her fonksiyon yeni nesne döndürür veya saf okur.
    function itemBounds(item) {
        if (item.type === 'callout') {
            const box = calloutBox(item);
            return normalizeRect(Math.min(box.x, item.x1), Math.min(box.y, item.y1),
                Math.max(box.x + box.width, item.x1), Math.max(box.y + box.height, item.y1));
        }
        if (item.type === 'pen') {
            const xs = item.points.map((p) => p.x);
            const ys = item.points.map((p) => p.y);
            return normalizeRect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
        }
        if (item.type === 'text') return { x: item.x1, y: item.y1, width: item.w, height: item.h };
        if (item.type === 'number') return { x: item.x1 - item.r, y: item.y1 - item.r, width: item.r * 2, height: item.r * 2 };
        return normalizeRect(item.x1, item.y1, item.x2, item.y2);
    }

    // Okun çizgisine olan en kısa uzaklık; çizgi bir nokta ise nokta uzaklığı
    function distanceToSegment(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const lengthSquared = dx * dx + dy * dy;
        const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    // Noktanın altındaki en üstteki öğenin dizinini döndürür; yoksa -1. Liste sonundaki öğe üstte sayılır.
    function hitItem(items, point, tolerance) {
        for (let i = items.length - 1; i >= 0; i--) {
            const item = items[i];
            if (item.type === 'callout') {
                const box = calloutBox(item);
                const inside = point.x >= box.x - tolerance && point.x <= box.x + box.width + tolerance
                    && point.y >= box.y - tolerance && point.y <= box.y + box.height + tolerance;
                if (inside || distanceToSegment(point.x, point.y, item.x1, item.y1, box.x + box.width / 2, box.y + box.height / 2) <= tolerance) return i;
                continue;
            }
            if (item.type === 'arrow' || item.type === 'line') {
                if (distanceToSegment(point.x, point.y, item.x1, item.y1, item.x2, item.y2) <= tolerance) return i;
                continue;
            }
            // Kalem: çizginin kendisine yakınlık; sınır kutusunun boş içi seçmez
            if (item.type === 'pen') {
                const p = item.points;
                for (let k = 0; k < p.length; k++) {
                    const q = p[Math.min(k + 1, p.length - 1)];
                    if (distanceToSegment(point.x, point.y, p[k].x, p[k].y, q.x, q.y) <= tolerance) return i;
                }
                continue;
            }
            const b = itemBounds(item);
            if (point.x >= b.x - tolerance && point.x <= b.x + b.width + tolerance
                && point.y >= b.y - tolerance && point.y <= b.y + b.height + tolerance) return i;
        }
        return -1;
    }

    // Seçili öğede sürüklenebilen uç noktalar: kutu/elips/ok/vurgu/bulanık için iki uç; metin, numara ve kalem için yok
    function handlesOf(item) {
        if (item.type === 'text' || item.type === 'number' || item.type === 'pen') return [];
        return [{ key: 'a', x: item.x1, y: item.y1 }, { key: 'b', x: item.x2, y: item.y2 }];
    }

    function translateItem(item, dx, dy) {
        if (item.type === 'pen') return { ...item, points: item.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
        const moved = { ...item, x1: item.x1 + dx, y1: item.y1 + dy };
        if (item.x2 !== undefined) {
            moved.x2 = item.x2 + dx;
            moved.y2 = item.y2 + dy;
        }
        return moved;
    }

    function moveHandle(item, key, point) {
        return key === 'a' ? { ...item, x1: point.x, y1: point.y } : { ...item, x2: point.x, y2: point.y };
    }

    // Görüntü 90° saat yönünde dönünce öğe de döner: (x, y) → (yükseklik − y, x). Metin ve numara yatay kalır;
    // yalnız merkezleri döner.
    function rotateItem(item, height) {
        const turn = (x, y) => ({ x: height - y, y: x });
        if (item.type === 'pen') return { ...item, points: item.points.map((p) => turn(p.x, p.y)) };
        if (item.type === 'text') {
            const c = turn(item.x1 + item.w / 2, item.y1 + item.h / 2);
            return { ...item, x1: c.x - item.w / 2, y1: c.y - item.h / 2 };
        }
        const a = turn(item.x1, item.y1);
        if (item.type === 'callout') {
            const c = turn(item.x2 + item.w / 2, item.y2 + item.h / 2);
            return { ...item, x1: a.x, y1: a.y, x2: c.x - item.w / 2, y2: c.y - item.h / 2 };
        }
        const rotated = { ...item, x1: a.x, y1: a.y };
        if (item.x2 !== undefined) {
            const b = turn(item.x2, item.y2);
            rotated.x2 = b.x;
            rotated.y2 = b.y;
        }
        return rotated;
    }

    // Görüntü k katına ölçeklenince öğenin konumu ve saklanan boyutları (numara yarıçapı, metin ölçüleri, çizim genişliği) da ölçeklenir
    function scaleItem(item, k) {
        const scaled = { ...item };
        for (const key of ['x1', 'y1', 'x2', 'y2', 'r', 'px', 'w', 'h', 'ref']) {
            if (item[key] !== undefined) scaled[key] = item[key] * k;
        }
        if (item.points) scaled.points = item.points.map((p) => ({ x: p.x * k, y: p.y * k }));
        return scaled;
    }

    // Bir sonraki numara: mevcut en büyük numaranın bir fazlası (silinen numaralar yeniden kullanılmaz)
    function nextNumber(items) {
        return items.reduce((max, item) => (item.type === 'number' ? Math.max(max, item.n) : max), 0) + 1;
    }

    // Dosya adı şablonu: {date} (yerel saat, 2026-10-24_14-30-05), {mode}, {site} (alan adı) ve {title} (sayfa başlığı,
    // en fazla 60 karakter) yerine geçer; {tarih} ve {mod} da kabul edilir. Dosya adına uymayan karakterler tire olur,
    // boş kalan parçalar ve fazla tireler temizlenir. Şablon boşsa varsayılan kullanılır.
    function fileName(template, mode, date, extension, source = {}) {
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_`
            + `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
        const pattern = template && template.trim() ? template : 'capturehub-{date}-{mode}';
        const base = pattern.replace(/\{(date|tarih)\}/g, stamp).replace(/\{(mode|mod)\}/g, mode)
            .replace(/\{site\}/g, source.site || '').replace(/\{title\}/g, (source.title || '').trim().slice(0, 60));
        const clean = base.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ')
            .replace(/-{2,}/g, '-').replace(/^[\s.-]+|[\s.-]+$/g, '');
        return `${clean || 'capturehub'}.${extension}`;
    }

    // Geçmişte gösterilecek site adı. Yalnız http(s) adresleri; diğerleri (ve bozuk adres) boş döner,
    // böylece arayüz yalnız web adreslerini bağlantı yapar.
    function siteName(url) {
        try {
            const parsed = new URL(url);
            return /^https?:$/.test(parsed.protocol) ? parsed.hostname : '';
        } catch {
            return '';
        }
    }

    // Görüntünün altına yazılacak adres: alan adı ve yol. Sorgu, parça ve kullanıcı bilgisi özel veri taşıyabilir, yazılmaz.
    function stampAddress(url) {
        if (!siteName(url)) return '';
        const { host, pathname } = new URL(url);
        let path = pathname.replace(/\/$/, '');
        try {
            path = decodeURI(path);
        } catch { /* bozuk kodlama olduğu gibi kalır */ }
        return host + path;
    }

    // Arama için küçük harf: Türkçe İ/I/ı ile i aynı sayılır ("istanbul", "İstanbul"u bulur)
    function foldText(text) {
        return text.toLowerCase().replace(/\u0307/g, '').replace(/ı/g, 'i');
    }

    // "1280×713" biçimli boyut; soldan sağa yalıtılır, Arapça ve Urduca arayüzde sayılar yer değiştirmez
    function dimensions(width, height) {
        return `\u2066${width}×${height}\u2069`;
    }

    return {
        normalizeRect, clampRect, scaleRect, planRange, maxCanvasHeight, fixedShown, isBackdrop, deepElements, elementAt, scrollerOf, overrideStyle,
        calloutBox, itemBounds, hitItem, handlesOf, translateItem, moveHandle, rotateItem, scaleItem, nextNumber, fileName, siteName, stampAddress, foldText, dimensions
    };
})();

if (typeof module !== 'undefined') module.exports = CaptureGeometry;
