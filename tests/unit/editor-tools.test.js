// Düzenleyici çizim yardımcıları: boyut ölçekleri ve renk parlaklığına göre yazı rengi seçimi.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../extension/editor/tools.js');
const S = require('../../extension/shared/settings.js');

test('boyutlar: XS..XL artan sırada; ayarlardaki boyut listesiyle aynı', () => {
    assert.deepEqual(Object.keys(T.SIZE_FACTOR), S.SIZES);
    const strokes = S.SIZES.map((size) => T.strokeFor(4000, size));
    for (let i = 1; i < strokes.length; i++) assert.ok(strokes[i] > strokes[i - 1], `${S.SIZES[i]} > ${S.SIZES[i - 1]}`);
});

test('isLightColor: sarı, yeşil, beyaz açık; pembe, kırmızı, mavi, siyah koyu', () => {
    for (const color of ['#f59e0b', '#10b981', '#ffffff', '#FFFF00']) assert.equal(T.isLightColor(color), true, color);
    for (const color of ['#f74a87', '#ef4444', '#3b82f6', '#18181b', '#000000']) assert.equal(T.isLightColor(color), false, color);
});

test('trimHistory: adım ve piksel sınırı en eskiden atar; aynı taban bir kez sayılır; son adım kalır', () => {
    const base = (n) => ({ width: n, height: 1 });
    const a = base(60);
    const b = base(60);
    const steps = [{ base: a }, { base: b }, { base: b }];
    assert.deepEqual(T.trimHistory(steps, 50, 1000), steps);
    assert.deepEqual(T.trimHistory(steps, 2, 1000), steps.slice(1));
    assert.deepEqual(T.trimHistory(steps, 50, 100), steps.slice(1), 'a sığmaz, b iki adımda bir kez sayılır');
    assert.deepEqual(T.trimHistory([{ base: a }], 50, 10), [{ base: a }]);
});

test('stampLayout: sığarsa tek satır, sığmazsa iki satır; uzun adres kısaltılır', () => {
    // Her karakter 10 birim
    const measure = (text) => text.length * 10;
    const wide = T.stampLayout(measure, 1000, 'example.com/a', '01.01.2027');
    assert.deepEqual(wide.lines.map((line) => line.text), ['example.com/a', '01.01.2027']);
    assert.equal(wide.lines[0].y, wide.lines[1].y);
    const narrow = T.stampLayout(measure, 200, 'example.com/uzun/bir/adres', '01.01.2027');
    assert.ok(narrow.lines[1].y > narrow.lines[0].y);
    assert.ok(narrow.height > wide.height / 2);
    assert.ok(narrow.lines[0].text.endsWith('…') && measure(narrow.lines[0].text) <= 200);
    assert.equal(T.stampLayout(measure, 1000, '', '01.01.2027').lines.length, 1, 'adres yoksa yalnız tarih');
});

test('stampLayout: çok uzun adres az ölçümle kısaltılır, çift birimli karakter bölünmez', () => {
    let calls = 0;
    const measure = (text) => {
        calls++;
        return text.length * 10;
    };
    const { text } = T.stampLayout(measure, 205, '😀'.repeat(5000), '01.01.2027').lines[0];
    assert.ok(calls < 40, `${calls} ölçüm`);
    assert.ok(text.endsWith('…') && text.isWellFormed());
});

test('frameLayout: boşluk kısa kenarla orantılı; tuval sınırını aşan çerçeve uygulanmaz', () => {
    const small = T.frameLayout(1200, 800, 's');
    const large = T.frameLayout(1200, 800, 'l');
    assert.ok(large.pad > small.pad && small.pad > 0);
    assert.deepEqual([large.width, large.height], [1200 + large.pad * 2, 800 + large.pad * 2]);
    assert.equal(T.frameLayout(1200, 32600, 'l'), null);
});

test('uncovered: bulanık alanın tam örttüğü bulgular listeden düşer', () => {
    const finding = (x1, y1) => ({ type: 'blur', x1, y1, x2: x1 + 10, y2: y1 + 10 });
    const items = [{ type: 'blur', x1: 0, y1: 0, x2: 20, y2: 20 }, { type: 'rect', x1: 90, y1: 90, x2: 200, y2: 200 }];
    assert.deepEqual(T.uncovered([finding(5, 5), finding(15, 15), finding(100, 100)], items), [finding(15, 15), finding(100, 100)]);
});
