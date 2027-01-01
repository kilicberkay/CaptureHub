// PDF çıktısı: görüntüyü JPEG sayfalar olarak tek dosyada toplar. Saf işlevler; Node'da test edilir, bağımlılık yoktur.
var CapturePdf = (() => {
    // A4, PDF noktası (1/72 inç) olarak
    const A4_WIDTH = 595.28;
    const A4_HEIGHT = 841.89;
    // 96 dpi'de A4 genişliği: bundan dar görüntü sayfayı doldurmak için büyütülmez
    const A4_PIXELS = 794;
    const POINTS_PER_PIXEL = 0.75;
    // PDF görüntüleyicilerin sayfa kenarı sınırı
    const MAX_POINTS = 14400;
    // Bölünecek boş satır, sayfanın son bu kadarlık kısmında aranır
    const BREAK_RANGE = 0.15;

    // Bir A4 sayfaya sığan en fazla görüntü satırı
    function pageRows(width) {
        return Math.floor(Math.max(width, A4_PIXELS) * (A4_HEIGHT / A4_WIDTH));
    }

    // y satırından önce bölmenin maliyeti: satır bir öncekinden farklıysa bölünmez (Infinity); aynıysa satırdaki renk
    // değişimi sayısı. Boş satır 0'dır; harflerin dikey çizgilerini kesen satır daha pahalıdır.
    function rowCost(pixels, width, y) {
        const row = y * width;
        let changes = 0;
        for (let x = 0; x < width; x++) {
            if (pixels[row + x] !== pixels[row - width + x]) return Infinity;
            if (x > 0 && pixels[row + x] !== pixels[row + x - 1]) changes++;
        }
        return changes;
    }

    // Görüntüyü sayfalara böler: [{ y, height }]. costAt(y): y satırından önce bölmenin maliyeti (rowCost). En ucuz satır,
    // eşitlikte sayfa sonuna en yakın olan seçilir; uygun satır yoksa sayfa tam boyunda kesilir.
    function planPages(width, height, costAt) {
        const rows = pageRows(width);
        const pages = [];
        let y = 0;
        while (height - y > rows) {
            let end = y + rows;
            const lowest = y + Math.ceil(rows * (1 - BREAK_RANGE));
            let best = Infinity;
            for (let row = y + rows; row >= lowest && best > 0; row--) {
                const cost = costAt(row);
                if (cost < best) {
                    best = cost;
                    end = row;
                }
            }
            pages.push({ y, height: end - y });
            y = end;
        }
        pages.push({ y, height: height - y });
        return pages;
    }

    const num = (value) => String(Number(value.toFixed(2)));

    // pages: [{ jpeg: Uint8Array, width, height }]. Tek sayfa görüntünün boyundadır; birden çoksa hepsi A4'tür ve
    // görüntü üstten, yatayda ortalı yerleşir.
    function build(pages) {
        const encoder = new TextEncoder();
        const parts = [];
        const offsets = [];
        let length = 0;
        const write = (data) => {
            const bytes = typeof data === 'string' ? encoder.encode(data) : data;
            parts.push(bytes);
            length += bytes.length;
        };
        const object = (id, dict, stream) => {
            offsets[id] = length;
            write(`${id} 0 obj\n`);
            if (stream) {
                write(`<< ${dict} /Length ${stream.length} >>\nstream\n`);
                write(stream);
                write('\nendstream\nendobj\n');
            } else {
                write(`<< ${dict} >>\nendobj\n`);
            }
        };
        // Sayfa i: 3 + 3i sayfa, 4 + 3i çizim, 5 + 3i görüntü
        const pageId = (i) => 3 + i * 3;

        write('%PDF-1.4\n');
        // Yorum satırındaki 127 üstü baytlar dosyanın ikili olduğunu belirtir
        write(Uint8Array.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
        object(1, '/Type /Catalog /Pages 2 0 R');
        object(2, `/Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}]`);
        pages.forEach(({ jpeg, width, height }, i) => {
            const single = pages.length === 1;
            const scale = single ? Math.min(POINTS_PER_PIXEL, MAX_POINTS / Math.max(width, height)) : A4_WIDTH / Math.max(width, A4_PIXELS);
            const pageWidth = single ? width * scale : A4_WIDTH;
            const pageHeight = single ? height * scale : A4_HEIGHT;
            const x = (pageWidth - width * scale) / 2;
            const y = pageHeight - height * scale;
            const id = pageId(i);
            object(id, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pageWidth)} ${num(pageHeight)}] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R`);
            object(id + 1, '', encoder.encode(`q ${num(width * scale)} 0 0 ${num(height * scale)} ${num(x)} ${num(y)} cm /Im Do Q`));
            object(id + 2, `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, jpeg);
        });
        const start = length;
        const entries = offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`);
        write(`xref\n0 ${entries.length + 1}\n0000000000 65535 f \n${entries.join('')}`);
        write(`trailer\n<< /Size ${entries.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);

        const file = new Uint8Array(length);
        let at = 0;
        for (const part of parts) {
            file.set(part, at);
            at += part.length;
        }
        return file;
    }

    return { rowCost, planPages, build };
})();

if (typeof module !== 'undefined') module.exports = CapturePdf;
