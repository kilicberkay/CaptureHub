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
