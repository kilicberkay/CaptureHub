// Düzenleyici çizim işlevleri. Her öğe görüntü pikselleriyle çizilir; ekran ve dışa aktarma aynı işlevi kullanır.
// Seçim çerçevesi ve tutamaçlar yalnız ekranda çizilir (paintSelection); dışa aktarılan görüntüye girmez.
var CaptureTools = (() => {
    const SIZE_FACTOR = { xs: 0.4, s: 0.6, m: 1, l: 1.6, xl: 2.4 };
    const FONT = 'Geist, ui-sans-serif, system-ui, sans-serif';
    const DARK_INK = '#18181b';
    const LINE_HEIGHT = 1.25;

    // WCAG göreli parlaklığı (0 siyah, 1 beyaz); renk #rrggbb biçimindedir
    function luminance(hex) {
        const channel = (i) => {
            const c = parseInt(hex.slice(i, i + 2), 16) / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    }

    // Açık renkli numaranın yazısı koyu, koyu renklinin beyaz olur. Eşik 0.3: sarı, yeşil ve beyaz açık;
    // pembe, kırmızı, mavi ve siyah koyu sayılır.
    function isLightColor(hex) {
        return luminance(hex) > 0.3;
    }

    // Geri alma listesini adım sayısına ve taban görüntülerin toplam pikseline göre sınırlar (en eskiden atar, son adım
    // hep kalır): uzun görüntüde her taban değişikliği yüzlerce MB tutabilir
    function trimHistory(past, maxEntries, maxPixels) {
        const bases = new Set();
        let pixels = 0;
        let start = past.length;
        while (start > 0 && past.length - start < maxEntries) {
            const { base } = past[start - 1];
            if (!bases.has(base)) {
                bases.add(base);
                pixels += base.width * base.height;
            }
            if (pixels > maxPixels && start < past.length) break;
            start--;
        }
        return past.slice(start);
    }

    function strokeFor(width, size) {
        return Math.max(2, Math.round((width / 400) * SIZE_FACTOR[size]));
    }

    function fontFor(width, size) {
        return Math.max(12, Math.round((width / 45) * SIZE_FACTOR[size]));
    }

    function radiusFor(width, size) {
        return Math.max(12, Math.round(fontFor(width, size) * 0.8));
    }

    // İyileştirme fırçasının yarıçapı (görüntü pikseli); boyut düğmeleriyle büyür
    function brushFor(width, size) {
        return Math.max(6, Math.round((width / 90) * SIZE_FACTOR[size]));
    }

    // Metin öğesinin kutusu: tıklama ve seçim için ölçülür, öğede saklanır
    // Çok satırlı metinde genişlik en uzun satır, yükseklik satır sayısı × satır yüksekliği (1,25)
    function measureText(ctx, text, size) {
        ctx.font = `600 ${size}px ${FONT}`;
        const lines = text.split('\n');
        const w = Math.max(...lines.map((line) => ctx.measureText(line).width));
        return { w: Math.ceil(w), h: Math.ceil(size * LINE_HEIGHT * lines.length) };
    }

    function drawArrow(ctx, { x1, y1, x2, y2 }, stroke) {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = stroke * 5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.moveTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
    }

    // Bulanıklaştırma: bölgeyi kaba bir ızgaraya indirip büyütür; piksel bloklu bir gizleme
    // Saydam görselde alttaki ayrıntı görünmesin diye bölge önce silinir; bu yüzden tam piksele ve tuvale sınırlanır.
    function pixelate(ctx, rect, refWidth) {
        const x = Math.max(0, Math.floor(rect.x));
        const y = Math.max(0, Math.floor(rect.y));
        const width = Math.min(ctx.canvas.width, Math.ceil(rect.x + rect.width)) - x;
        const height = Math.min(ctx.canvas.height, Math.ceil(rect.y + rect.height)) - y;
        if (width < 1 || height < 1) return;
        const block = Math.max(6, Math.round(refWidth / 80));
        const small = document.createElement('canvas');
        small.width = Math.max(1, Math.round(width / block));
        small.height = Math.max(1, Math.round(height / block));
        small.getContext('2d').drawImage(ctx.canvas, x, y, width, height, 0, 0, small.width, small.height);
        ctx.clearRect(x, y, width, height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(small, 0, 0, small.width, small.height, x, y, width, height);
        ctx.imageSmoothingEnabled = true;
    }

    // Konuşma balonu: yuvarlak köşeli dolu kutu, gösterilen noktaya uzanan kuyruk ve karşıt renkli yazı
    function drawCallout(ctx, item) {
        const box = CaptureGeometry.calloutBox(item);
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const angle = Math.atan2(item.y1 - cy, item.x1 - cx);
        const half = Math.min(box.width, box.height) * 0.28;
        ctx.beginPath();
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(cx - half * Math.sin(angle), cy + half * Math.cos(angle));
        ctx.lineTo(cx + half * Math.sin(angle), cy - half * Math.cos(angle));
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(box.x, box.y, box.width, box.height, item.px * 0.4);
        ctx.fill();
        ctx.font = `600 ${item.px}px ${FONT}`;
        ctx.textBaseline = 'top';
        ctx.fillStyle = isLightColor(item.color) ? DARK_INK : '#ffffff';
        item.text.split('\n').forEach((line, i) => ctx.fillText(line, item.x2, item.y2 + i * item.px * LINE_HEIGHT));
    }

    // Büyüteç: dairenin ortasındaki alan iki kat büyük gösterilir
    function magnify(ctx, rect, stroke) {
        if (rect.width < 2 || rect.height < 2) return;
        const { x, y, width, height } = rect;
        const copy = document.createElement('canvas');
        copy.width = Math.max(1, Math.round(width / 2));
        copy.height = Math.max(1, Math.round(height / 2));
        copy.getContext('2d').drawImage(ctx.canvas, x + width / 4, y + height / 4, width / 2, height / 2, 0, 0, copy.width, copy.height);
        const lens = new Path2D();
        lens.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
        ctx.save();
        ctx.clip(lens);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, width, height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(copy, x, y, width, height);
        ctx.restore();
        ctx.lineWidth = stroke;
        ctx.stroke(lens);
    }

    function paintItem(ctx, item) {
        // ref: öğe çizildiğindeki görüntü genişliği. Kırpma ya da döndürme çizgiyi inceltmez, bulanıklığı zayıflatmaz.
        const width = item.ref || ctx.canvas.width;
        const stroke = strokeFor(width, item.size);
        const rect = item.type === 'pen' ? null : CaptureGeometry.normalizeRect(item.x1, item.y1, item.x2, item.y2);
        ctx.save();
        ctx.strokeStyle = item.color;
        ctx.fillStyle = item.color;
        ctx.lineWidth = stroke;
        ctx.lineJoin = 'round';
        if (item.type === 'rect') {
            ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
        } else if (item.type === 'ellipse') {
            ctx.beginPath();
            ctx.ellipse(rect.x + rect.width / 2, rect.y + rect.height / 2, rect.width / 2, rect.height / 2, 0, 0, Math.PI * 2);
            ctx.stroke();
        } else if (item.type === 'pen') {
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(item.points[0].x, item.points[0].y);
            for (const p of item.points.slice(1)) ctx.lineTo(p.x, p.y);
            // Tek noktalı çizgi (tıklama) yuvarlak uçla nokta olarak görünsün
            if (item.points.length === 1) ctx.lineTo(item.points[0].x + 0.01, item.points[0].y);
            ctx.stroke();
        } else if (item.type === 'arrow') {
            drawArrow(ctx, item, stroke);
        } else if (item.type === 'line' || (item.type === 'callout' && !item.text)) {
            // Balon sürüklenirken henüz yazısı yoktur: çizgi olarak gösterilir
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(item.x1, item.y1);
            ctx.lineTo(item.x2, item.y2);
            ctx.stroke();
        } else if (item.type === 'callout') {
            drawCallout(ctx, item);
        } else if (item.type === 'magnifier') {
            magnify(ctx, rect, stroke);
        } else if (item.type === 'blur') {
            pixelate(ctx, rect, width);
        } else if (item.type === 'highlight') {
            // Çarpım kipi: koyu metnin üstündeki vurgu metni okunur bırakır
            ctx.globalCompositeOperation = 'multiply';
            ctx.globalAlpha = 0.55;
            ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
        } else if (item.type === 'number') {
            const r = item.r;
            ctx.beginPath();
            ctx.arc(item.x1, item.y1, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = `700 ${r}px ${FONT}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = isLightColor(item.color) ? DARK_INK : '#ffffff';
            ctx.fillText(String(item.n), item.x1, item.y1 + 1);
        } else if (item.type === 'text') {
            ctx.font = `600 ${item.px}px ${FONT}`;
            ctx.textBaseline = 'top';
            ctx.lineJoin = 'round';
            ctx.lineWidth = Math.max(2, item.px / 6);
            // Karşıt renkli kenarlık: metin açık ya da koyu her zeminde okunur
            ctx.strokeStyle = luminance(item.color) < 0.1 ? '#ffffff' : DARK_INK;
            ctx.fillStyle = item.color;
            // Önce tüm kenarlıklar, sonra dolgular: alt satırın kenarlığı üst satırın harflerini örtmesin
            const lines = item.text.split('\n');
            lines.forEach((line, i) => ctx.strokeText(line, item.x1, item.y1 + i * item.px * LINE_HEIGHT));
            lines.forEach((line, i) => ctx.fillText(line, item.x1, item.y1 + i * item.px * LINE_HEIGHT));
        }
        ctx.restore();
    }

    // Seçili öğenin çerçevesi ve uç tutamaçları (yalnız ekranda)
    function paintSelection(ctx, item, handles, bounds) {
        const unit = Math.max(2, Math.round(ctx.canvas.width / 600));
        ctx.save();
        ctx.strokeStyle = '#f74a87';
        ctx.lineWidth = unit;
        ctx.setLineDash([unit * 3, unit * 2]);
        ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffffff';
        for (const handle of handles) {
            ctx.beginPath();
            ctx.arc(handle.x, handle.y, unit * 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
    }

    // Görüntünün altındaki adres ve tarih şeridi. measure(text, font): yazının eni. Adres solda, tarih sağdadır; ikisi yan
    // yana sığmazsa alt alta yazılır. Sığmayan yazı sondan kısaltılır.
    function stampLayout(measure, width, address, time) {
        const px = Math.max(12, Math.min(28, Math.round(width / 80)));
        const font = `${px}px Geist, system-ui, sans-serif`;
        const pad = Math.round(px * 0.75);
        const room = Math.max(1, width - pad * 2);
        const fit = (text) => {
            if (measure(text, font) <= room) return text;
            const letters = Array.from(text);
            const cut = (count) => `${letters.slice(0, count).join('')}…`;
            let low = 0;
            let high = letters.length;
            while (low < high) {
                const middle = Math.ceil((low + high) / 2);
                if (measure(cut(middle), font) <= room) low = middle;
                else high = middle - 1;
            }
            return cut(low);
        };
        const stacked = Boolean(address) && measure(address, font) + measure(time, font) + pad * 2 > room;
        const row = Math.round(px * 1.4);
        const middle = (i) => pad + row * i + row / 2;
        const lines = address ? [{ text: fit(address), x: pad, y: middle(0), align: 'left' }] : [];
        lines.push(stacked ? { text: fit(time), x: pad, y: middle(1), align: 'left' } : { text: fit(time), x: width - pad, y: middle(0), align: 'right' });
        return { font, lines, height: pad * 2 + row * (stacked ? 2 : 1) };
    }

    function paintStamp(ctx, width, top, layout) {
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, top, width, layout.height);
        ctx.fillStyle = '#d4d4d8';
        ctx.fillRect(0, top, width, 1);
        ctx.fillStyle = '#3f3f46';
        ctx.font = layout.font;
        ctx.textBaseline = 'middle';
        ctx.direction = 'ltr';
        for (const line of layout.lines) {
            ctx.textAlign = line.align;
            ctx.fillText(line.text, line.x, top + line.y);
        }
        ctx.restore();
    }

    // Çerçeve arka planları: köşegen geçişin iki ucu
    const FRAME_COLORS = {
        white: ['#ffffff', '#ffffff'], slate: ['#334155', '#0f172a'], rose: ['#fda4af', '#db2777'],
        sunset: ['#fbbf24', '#ef4444'], ocean: ['#38bdf8', '#4f46e5'], forest: ['#a3e635', '#059669']
    };
    const FRAME_PADDING = { s: 0.04, m: 0.08, l: 0.14 };
    const CANVAS_EDGE = 32767;
    const CANVAS_AREA = 260000000;

    // Boşluk kısa kenarla orantılıdır; uzun sayfada eni aşmasın. Tuval sınırını aşan çerçeve için null.
    function frameLayout(width, height, padding) {
        const pad = Math.max(12, Math.round(Math.min(width, height) * FRAME_PADDING[padding]));
        const total = { pad, radius: Math.round(pad * 0.25), width: width + pad * 2, height: height + pad * 2 };
        const fits = total.width <= CANVAS_EDGE && total.height <= CANVAS_EDGE && total.width * total.height <= CANVAS_AREA;
        return fits ? total : null;
    }

    // size: çerçevelenen görüntünün boyu, draw: onu (0, 0) noktasına çizen işlev. scale: bağlamın ölçeği; gölge ölçeklenmez.
    function paintFrame(ctx, size, layout, name, draw, scale = 1) {
        const { pad, radius, width, height } = layout;
        const fill = ctx.createLinearGradient(0, 0, width, height);
        FRAME_COLORS[name].forEach((color, i) => fill.addColorStop(i, color));
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, width, height);
        const box = new Path2D();
        box.roundRect(pad, pad, size.width, size.height, radius);
        ctx.save();
        ctx.shadowColor = 'rgba(9, 9, 11, 0.35)';
        ctx.shadowBlur = pad * 0.5 * scale;
        ctx.shadowOffsetY = pad * 0.15 * scale;
        ctx.fillStyle = '#ffffff';
        ctx.fill(box);
        ctx.restore();
        ctx.save();
        ctx.clip(box);
        ctx.translate(pad, pad);
        draw();
        ctx.restore();
    }

    // Bir bulanık işaretin tamamen örttüğü bulgular çıkarılır
    function uncovered(findings, items) {
        const boxes = items.filter((item) => item.type === 'blur')
            .map((i) => [Math.min(i.x1, i.x2), Math.min(i.y1, i.y2), Math.max(i.x1, i.x2), Math.max(i.y1, i.y2)]);
        return findings.filter((f) => !boxes.some(([x1, y1, x2, y2]) => x1 <= Math.min(f.x1, f.x2) && y1 <= Math.min(f.y1, f.y2)
            && x2 >= Math.max(f.x1, f.x2) && y2 >= Math.max(f.y1, f.y2)));
    }

    return { FRAME_COLORS, frameLayout, paintFrame, uncovered, stampLayout, paintStamp, SIZE_FACTOR, trimHistory, luminance, isLightColor, strokeFor, fontFor, radiusFor, brushFor, measureText, paintItem, paintSelection };
})();

if (typeof module !== 'undefined') module.exports = CaptureTools;
