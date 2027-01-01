const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../../extension/scripts/geometry.js');

test('normalizeRect: sürükleme yönünden bağımsız pozitif dikdörtgen', () => {
    assert.deepEqual(G.normalizeRect(10, 20, 4, 8), { x: 4, y: 8, width: 6, height: 12 });
    assert.deepEqual(G.normalizeRect(4, 8, 10, 20), { x: 4, y: 8, width: 6, height: 12 });
});

test('clampRect: görünür alan dışına taşan seçimi kırpar', () => {
    assert.deepEqual(G.clampRect({ x: -10, y: 90, width: 50, height: 50 }, 100, 120), { x: 0, y: 90, width: 40, height: 30 });
    assert.deepEqual(G.clampRect({ x: 200, y: 0, width: 10, height: 10 }, 100, 100), { x: 100, y: 0, width: 0, height: 10 });
});

test('scaleRect: CSS pikselini cihaz pikseline çevirir ve yuvarlar', () => {
    assert.deepEqual(G.scaleRect({ x: 10, y: 5, width: 100, height: 50 }, 2), { x: 20, y: 10, width: 200, height: 100 });
    assert.deepEqual(G.scaleRect({ x: 1, y: 1, width: 3, height: 3 }, 1.5), { x: 2, y: 2, width: 5, height: 5 });
});

test('planRange: tam sayfada kısa sayfa tek dilim; uzun sayfada son dilim sona hizalanır, piksel atlanmaz', () => {
    assert.deepEqual(G.planRange(0, 800, 900, 800), [0]);
    assert.deepEqual(G.planRange(0, 900, 900, 900), [0]);
    const offsets = G.planRange(0, 2500, 1000, 2500);
    assert.deepEqual(offsets, [0, 1000, 1500]);
    // Her dilim [y, y + görünüm) aralığını kapsar; birleşimi tüm sayfayı örtmeli
    const covered = new Set();
    for (const y of offsets) for (let i = y; i < y + 1000; i++) covered.add(i);
    for (let i = 0; i < 2500; i++) assert.ok(covered.has(i), `piksel ${i} yakalanmadı`);
});

test('fixedShown: üst öğe ve yan menü yalnız sayfa başında, alt öğe yalnız sonunda, ortadaki hiç görünmez', () => {
    const shown = (rect) => [[true, false], [false, false], [false, true]].map(([first, last]) => G.fixedShown(first, last, rect, 1200, 1000));
    assert.deepEqual(shown({ top: 0, width: 1200, height: 80 }), [true, false, false], 'üst başlık');
    assert.deepEqual(shown({ top: 0, width: 200, height: 1000 }), [true, false, false], 'yan menü');
    assert.deepEqual(shown({ top: 920, width: 1200, height: 80 }), [false, false, true], 'alt bar');
    assert.deepEqual(shown({ top: 480, width: 40, height: 40 }), [false, false, false], 'yüzen düğme');
    assert.equal(G.fixedShown(true, true, { top: 480, width: 40, height: 40 }, 1200, 1000), true, 'tek dilimde hep görünür');
});

test('foldText: Türkçe İ, I ve ı ile i aynı sayılır', () => {
    assert.ok(G.foldText('İstanbul Gezisi').includes(G.foldText('istanbul')));
    assert.ok(G.foldText('ISPARTA').includes(G.foldText('ısparta')));
});

test('planRange: örtüşme verilince komşu dilimler o kadar üst üste gelir', () => {
    assert.deepEqual(G.planRange(0, 2500, 1000, 2500, 2), [0, 998, 1500]);
    assert.deepEqual(G.planRange(0, 900, 1000, 900, 2), [0]);
});

test('isBackdrop: arkadaki tam ekran katman arka plandır; öndeki ya da yazılı örtü değildir', () => {
    const full = { width: 1185, height: 1000 };
    assert.equal(G.isBackdrop(full, '-1', true, 1200, 1000), true);
    assert.equal(G.isBackdrop(full, 'auto', false, 1200, 1000), true);
    assert.equal(G.isBackdrop(full, 'auto', true, 1200, 1000), false);
    assert.equal(G.isBackdrop(full, '50', false, 1200, 1000), false);
    assert.equal(G.isBackdrop({ width: 1200, height: 80 }, '-1', false, 1200, 1000), false);
});

test('stampAddress: alan adı ve yol; sorgu, parça ve kullanıcı bilgisi yazılmaz', () => {
    assert.equal(G.stampAddress('https://user:pw@example.com/a/b?token=1#x'), 'example.com/a/b');
    assert.equal(G.stampAddress('https://example.com/'), 'example.com');
    assert.equal(G.stampAddress('https://example.com/%C3%A7ay'), 'example.com/çay');
    assert.equal(G.stampAddress('https://example.com/%E0%A4%A'), 'example.com/%E0%A4%A');
    assert.equal(G.stampAddress('file:///home/a.html'), '');
    assert.equal(G.stampAddress(''), '');
});
