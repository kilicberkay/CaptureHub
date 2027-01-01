// PDF çıktısı: uzun görüntünün A4 sayfalara bölünmesi ve dosyanın yapısı.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../extension/editor/pdf.js');

const never = () => Infinity;

test('planPages: bir A4 sayfaya sığan görüntü bölünmez', () => {
    assert.deepEqual(P.planPages(1280, 800, never), [{ y: 0, height: 800 }]);
    assert.deepEqual(P.planPages(300, 1000, never), [{ y: 0, height: 1000 }], 'dar öğe A4 genişliğine göre ölçülür');
});

test('planPages: uzun görüntü boşluk ve örtüşme olmadan tamamıyla bölünür', () => {
    const pages = P.planPages(1000, 5000, never);
    assert.equal(pages.length, 4);
    let y = 0;
    for (const page of pages) {
        assert.equal(page.y, y);
        assert.ok(page.height > 0 && page.height <= 1414);
        y += page.height;
    }
    assert.equal(y, 5000);
});

test('planPages: sayfa sonuna yakın boş satır varsa oradan bölünür; uzaktaki boş satır kullanılmaz', () => {
    assert.equal(P.planPages(1000, 2000, (y) => (y === 1350 ? 0 : Infinity))[0].height, 1350);
    assert.equal(P.planPages(1000, 2000, (y) => (y === 500 ? 0 : Infinity))[0].height, 1414);
});

test('planPages: en sade satır seçilir, eşitlikte sayfa sonuna yakın olan', () => {
    // 1390-1414 arası dikey bir harf çizgisi (satırlar aynı ama boş değil), 1380-1389 boş satırlar
    const cost = (y) => (y >= 1390 ? 2 : y >= 1380 ? 0 : Infinity);
    assert.equal(P.planPages(1000, 2000, cost)[0].height, 1389);
});

test('rowCost: boş satır 0, dikey çizgi kesen satır pahalı, bir öncekinden farklı satır bölünemez', () => {
    const [white, black] = [0xffffffff, 0xff000000];
    const blank = [white, white, white, white];
    const stroke = [white, black, white, white];
    const pixels = Uint32Array.from([...blank, ...blank, ...stroke, ...stroke]);
    assert.equal(P.rowCost(pixels, 4, 1), 0);
    assert.equal(P.rowCost(pixels, 4, 2), Infinity);
    assert.equal(P.rowCost(pixels, 4, 3), 2);
});

test('build: geçerli PDF; nesne konumları xref tablosuyla aynı', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0x00, 0x80, 0xff, 0xd9]);
    const bytes = Buffer.from(P.build([{ jpeg, width: 1000, height: 1414 }, { jpeg, width: 1000, height: 500 }]));
    const text = bytes.toString('latin1');
    assert.ok(text.startsWith('%PDF-1.'));
    assert.ok(text.endsWith('%%EOF\n'));
    assert.match(text, /\/Count 2\b/);
    assert.equal(bytes.indexOf(Buffer.from(jpeg)) > 0, true, 'JPEG baytları değişmez');
    const start = Number(text.match(/startxref\n(\d+)\n/)[1]);
    assert.ok(text.slice(start).startsWith('xref\n'));
    const offsets = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    assert.equal(offsets.length, 8);
    offsets.forEach((offset, i) => assert.ok(text.slice(offset).startsWith(`${i + 1} 0 obj\n`), `nesne ${i + 1}`));
});

test('build: tek sayfa görüntü boyundadır ve PDF sınırını aşmaz; bölünen sayfalar A4 olur', () => {
    const box = (pages) => [...Buffer.from(P.build(pages)).toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
        .map((m) => [Number(m[1]), Number(m[2])]);
    const jpeg = new Uint8Array(4);
    assert.deepEqual(box([{ jpeg, width: 1280, height: 800 }]), [[960, 600]]);
    assert.ok(box([{ jpeg, width: 32000, height: 800 }])[0][0] <= 14400);
    assert.deepEqual(box([{ jpeg, width: 1000, height: 1414 }, { jpeg, width: 1000, height: 100 }]), [[595.28, 841.89], [595.28, 841.89]]);
});
