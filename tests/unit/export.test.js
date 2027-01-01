// Dışa aktarma: boyama sırası ve birleştirme yerleşimi (saf işlevler).
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.CaptureGeometry = require('../../extension/scripts/geometry.js');
const E = require('../../extension/editor/export.js');
const G = require('../../extension/scripts/geometry.js');

test('paintOrder: büyüteç, kendisinden sonra gelen son bulanık alandan sonra çizilir', () => {
    const items = ['magnifier', 'rect', 'blur', 'arrow', 'magnifier'].map((type, id) => ({ type, id }));
    assert.deepEqual(E.paintOrder(items).map((item) => item.id), [1, 2, 0, 3, 4]);
    assert.deepEqual(E.paintOrder([{ type: 'magnifier', id: 0 }, { type: 'rect', id: 1 }]).map((item) => item.id), [0, 1]);
});

test('paintOrder: büyütülmüş görüntünün üstüne çizilen bulanık alan büyüteçten sonra yeniden çizilir', () => {
    const lens = { type: 'magnifier', id: 0, x1: 0, y1: 0, x2: 100, y2: 100 };
    const over = { type: 'blur', id: 1, x1: 10, y1: 10, x2: 40, y2: 30 };
    const away = { type: 'blur', id: 2, x1: 200, y1: 200, x2: 240, y2: 230 };
    assert.deepEqual(E.paintOrder([lens, over, away]).map((item) => item.id), [1, 2, 0, 1]);
    assert.deepEqual(E.paintOrder([over, away, lens]).map((item) => item.id), [1, 2, 0], 'önce gelen bulanık alan yinelenmez');
});

test('stackLayout: görüntüler alt alta, ortalı; sınırı aşarsa null', () => {
    const gap = E.STACK_GAP;
    assert.deepEqual(E.stackLayout([{ width: 400, height: 100 }, { width: 200, height: 50 }]), {
        width: 400, height: 150 + gap, places: [{ x: 0, y: 0 }, { x: 100, y: 100 + gap }]
    });
    assert.equal(E.stackLayout([{ width: 1000, height: 20000 }, { width: 1000, height: 20000 }]), null);
});

test('konuşma balonu: sınır, seçim, döndürme ve ölçek', () => {
    const item = { type: 'callout', x1: 10, y1: 10, x2: 100, y2: 100, w: 80, h: 20, px: 20, text: 'a' };
    const box = G.calloutBox(item);
    assert.ok(box.x < 100 && box.width > 80);
    const bounds = G.itemBounds(item);
    assert.deepEqual([bounds.x, bounds.y, bounds.x + bounds.width], [10, 10, box.x + box.width]);
    assert.equal(G.hitItem([item], { x: 140, y: 110 }, 2), 0);
    assert.equal(G.hitItem([item], { x: 170, y: 20 }, 2), -1, 'ucun karşısındaki boş köşe');
    const turned = G.rotateItem(item, 300);
    assert.deepEqual([turned.x1, turned.y1, turned.x2 + 40, turned.y2 + 10], [290, 10, 190, 140]);
    assert.equal(G.scaleItem(item, 2).w, 160);
});
