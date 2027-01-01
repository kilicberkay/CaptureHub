// Hassas bilgi bulucu: e-posta, telefon ve kart numarası; tarih, fiyat ve sıradan sayılar bulunmaz.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../extension/scripts/sensitive.js');

const found = (text) => S.find(text).map(({ kind, start, end }) => [kind, text.slice(start, end)]);

test('e-posta bulunur; cümle sonundaki nokta alınmaz', () => {
    assert.deepEqual(found('Yazın: jane.cooper+x@north-wind.example.com.'), [['email', 'jane.cooper+x@north-wind.example.com']]);
    assert.deepEqual(found('a@b ve @kullanici'), []);
});

test('kart numarası yalnız geçerli sağlama basamağıyla bulunur', () => {
    assert.deepEqual(found('Kart 4111 1111 1111 1111 kayıtlı'), [['card', '4111 1111 1111 1111']]);
    assert.deepEqual(found('5500-0000-0000-0004'), [['card', '5500-0000-0000-0004']]);
    assert.deepEqual(found('Sipariş 4111 1111 1111 1112'), []);
});

test('telefon numaraları bulunur', () => {
    for (const phone of ['+90 532 123 45 67', '0532 123 45 67', '(212) 555-0147', '212-555-0147', '+44 20 7946 0958', '05321234567']) {
        assert.deepEqual(found(`Tel: ${phone} (mobil)`), [['phone', phone]], phone);
    }
});

test('tarih, fiyat, IP adresi, sipariş numarası telefon sayılmaz', () => {
    for (const text of ['2027-01-01 14:30:25', '01.01.2027 - 05.01.2027', '$1,234,567.89', '192.168.100.200', '1234567890123', 'INV-2041 2040 2039', '48.920.000']) {
        assert.deepEqual(found(text), [], text);
    }
});
