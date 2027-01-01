// Dışa aktarma: işaretli görüntüyü çizer, adres şeridini ve çerçeveyi ekler, dosyaya çevirir. Düzenleyici ve geçmişteki
// toplu işlemler aynı kodu kullanır. Tarayıcıda global, Node'da module.exports (birim testleri).
var CaptureExport = (() => {
    const FORMATS = {
        png: { mime: 'image/png', ext: 'png' }, jpeg: { mime: 'image/jpeg', ext: 'jpg' },
        webp: { mime: 'image/webp', ext: 'webp' }, pdf: { mime: 'application/pdf', ext: 'pdf' }
    };
    // WebP kodlayıcısının kenar sınırı
    const WEBP_MAX = 16383;
    // Birleştirilen görüntülerin arası (piksel)
    const STACK_GAP = 16;

    // Büyüteç, kendisinden sonra eklenen bulanık alanlardan sonra çizilir: gizlenen ayrıntıyı büyütüp göstermesin.
    // Büyütülmüş görüntünün üstüne denk gelen bulanık alan büyütecin altında kalmasın diye yeniden çizilir.
    function paintOrder(items) {
        const lastBlur = items.findLastIndex((item) => item.type === 'blur');
        const late = items.filter((item, i) => item.type === 'magnifier' && i < lastBlur);
        const again = items.filter((item, i) => item.type === 'blur' && late.some((lens) => items.indexOf(lens) < i && overlap(lens, item)));
        return [...items.slice(0, lastBlur + 1).filter((item) => !late.includes(item)), ...late, ...again, ...items.slice(lastBlur + 1)];
    }

    function overlap(first, second) {
        const [a, b] = [CaptureGeometry.itemBounds(first), CaptureGeometry.itemBounds(second)];
        return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    }

    function paintItems(ctx, items) {
        for (const item of paintOrder(items)) CaptureTools.paintItem(ctx, item);
    }

    // Çıktının yerleşimi: açıksa altta adres ve tarih şeridi, çevresinde paylaşım çerçevesi. Tuval sınırını aşan uzun
    // görüntüde frame null kalır ve çerçeve eklenmez.
    function plan({ base, address, createdAt }, settings) {
        const time = new Date(createdAt).toLocaleString(document.documentElement.lang || undefined, { dateStyle: 'medium', timeStyle: 'short' });
        const ctx = document.createElement('canvas').getContext('2d');
        const stamp = settings.stamp ? CaptureTools.stampLayout((text, font) => {
            ctx.font = font;
            return ctx.measureText(text).width;
        }, base.width, address, time) : null;
        const size = { width: base.width, height: base.height + (stamp ? stamp.height : 0) };
        const frame = settings.frame === 'none' ? null : CaptureTools.frameLayout(size.width, size.height, settings.framePadding);
        return { stamp, size, frame, background: settings.frame, width: (frame || size).width, height: (frame || size).height };
    }

    // image: işaretleriyle birlikte görüntü. scale 1'den küçükse önizlemedir.
    function paint(ctx, { stamp, size, frame, background }, image, scale = 1) {
        const draw = () => {
            ctx.drawImage(image, 0, 0);
            if (stamp) CaptureTools.paintStamp(ctx, image.width, image.height, stamp);
        };
        ctx.save();
        ctx.scale(scale, scale);
        if (frame) CaptureTools.paintFrame(ctx, size, frame, background, draw, scale);
        else draw();
        ctx.restore();
    }

    // Kopyalanan ve indirilen görüntü
    function compose(capture, settings) {
        const flat = document.createElement('canvas');
        flat.width = capture.base.width;
        flat.height = capture.base.height;
        const ctx = flat.getContext('2d');
        ctx.drawImage(capture.base, 0, 0);
        paintItems(ctx, capture.items);
        const layout = plan(capture, settings);
        if (!layout.stamp && !layout.frame) return flat;
        const out = document.createElement('canvas');
        out.width = layout.width;
        out.height = layout.height;
        paint(out.getContext('2d'), layout, flat);
        return out;
    }

    function encode(source, mime, quality) {
        return new Promise((resolve, reject) => {
            source.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(CaptureI18n.t('imageFailed')))), mime, quality);
        });
    }

    // Satırın bölme maliyetini veren işlev (CapturePdf.rowCost); pikseller öbek öbek okunur
    function rowCostReader(source) {
        const ROWS = 256;
        const { width } = source;
        const ctx = source.getContext('2d');
        let from = 0;
        let pixels = null;
        return (y) => {
            if (!pixels || y - 1 < from || y >= from + ROWS) {
                from = Math.max(0, y - ROWS + 1);
                pixels = new Uint32Array(ctx.getImageData(0, from, width, ROWS).data.buffer);
            }
            return CapturePdf.rowCost(pixels, width, y - from);
        };
    }

    // Uzun görüntü A4 sayfalara bölünür; her sayfa ayarlardaki kalitede JPEG'dir
    async function pdfPages(source, quality) {
        const page = document.createElement('canvas');
        page.width = source.width;
        const pages = [];
        for (const { y, height } of CapturePdf.planPages(source.width, source.height, rowCostReader(source))) {
            page.height = height;
            const ctx = page.getContext('2d');
            // JPEG saydamlık taşımaz; saydam yer siyah değil beyaz olur
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, page.width, height);
            ctx.drawImage(source, 0, -y);
            const blob = await encode(page, 'image/jpeg', quality);
            pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: page.width, height });
        }
        return pages;
    }

    const pdfFile = (pages) => new Blob([CapturePdf.build(pages)], { type: FORMATS.pdf.mime });

    async function toFile(source, format, quality) {
        return format === FORMATS.pdf ? pdfFile(await pdfPages(source, quality)) : encode(source, format.mime, quality);
    }

    const tooLarge = (format, { width, height }) => format === FORMATS.webp && (width > WEBP_MAX || height > WEBP_MAX);

    // Geçmiş kaydı: güncel taban görüntü, işaretler ve bilgiler; kayıt silinmişse null
    async function load(id) {
        const [meta, edits] = [await CaptureStore.getMeta(id), await CaptureStore.getEdits(id)];
        const blob = (edits && edits.base) || await CaptureStore.get(id);
        if (!meta || !blob) return null;
        const base = await createImageBitmap(blob);
        const items = ((edits && edits.items) || []).map((item) => ({ ref: base.width, ...item }));
        return { meta, base, items, address: CaptureGeometry.stampAddress(meta.url || ''), createdAt: meta.createdAt };
    }

    function fileName(template, { mode, url, title }, date, format) {
        return CaptureGeometry.fileName(template, mode || 'capture', date, format.ext, { site: CaptureGeometry.siteName(url || ''), title: title || '' });
    }

    // İndirme başladıktan sonra Chrome dosyayı kendi tutar; adres bırakılabilir
    async function save(blob, filename) {
        const url = URL.createObjectURL(blob);
        try {
            return await chrome.downloads.download({ url, filename, conflictAction: 'uniquify' });
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    // Alt alta, ortalı yerleşim; tuval sınırını aşarsa null
    function stackLayout(sizes) {
        const width = Math.max(...sizes.map((size) => size.width));
        let height = -STACK_GAP;
        const places = sizes.map((size) => {
            const place = { x: Math.round((width - size.width) / 2), y: height + STACK_GAP };
            height = place.y + size.height;
            return place;
        });
        return height > CaptureGeometry.maxCanvasHeight(width) ? null : { width, height, places };
    }

    return { FORMATS, WEBP_MAX, STACK_GAP, paintOrder, paintItems, plan, paint, compose, encode, pdfPages, pdfFile, toFile, tooLarge, load, fileName, save, stackLayout };
})();

if (typeof module !== 'undefined') module.exports = CaptureExport;
