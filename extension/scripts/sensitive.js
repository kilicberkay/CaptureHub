// Hassas bilgi bulucu: metindeki e-posta, telefon ve kart numaralarının yerini verir. Saf işlev; tarayıcıda global,
// Node'da module.exports (birim testleri). Metin hiçbir yere gönderilmez ve saklanmaz.
var CaptureSensitive = (() => {
    const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/gu;
    // Boşluk ya da tireyle ayrılmış 13-19 basamak; sağlama basamağı ayrıca denetlenir
    const CARD = /(?<![\d.,-])\d(?:[ -]?\d){12,18}(?![\d-])/g;
    const PHONE = /(?<![\d\p{L}.,:/$€£₺#-])(?:\+|\()?\d[\d ().\u00a0-]{6,18}\d(?![\d\p{L}:/-])/gu;

    // Luhn sağlaması
    function isCard(digits) {
        if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) return false;
        let sum = 0;
        for (let i = 0; i < digits.length; i++) {
            let digit = Number(digits[digits.length - 1 - i]);
            if (i % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
            sum += digit;
        }
        return sum % 10 === 0;
    }

    // Uluslararası (+), alan kodu parantezli, sıfırla başlayan ya da 3-3-4 yazılan numaralar
    function isPhone(text) {
        const digits = text.replace(/\D/g, '');
        if (digits.length > 15 || /\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4}/.test(text)) return false;
        if (text.startsWith('+')) return digits.length >= 8;
        if (digits.length < 10) return false;
        return /^0[1-9]/.test(text) || /^\(0?\d{2,4}\)/.test(text) || /^\d{3}[ .-]\d{3}[ .-]\d{4}$/.test(text);
    }

    // [{ kind, start, end }], başlangıca göre sıralı; üst üste binenlerden ilk bulunan kalır
    function find(text) {
        const found = [];
        const add = (kind, pattern, accept) => {
            for (const match of text.matchAll(pattern)) {
                const start = match.index;
                const end = start + match[0].length;
                if (accept(match[0]) && !found.some((f) => start < f.end && end > f.start)) found.push({ kind, start, end });
            }
        };
        add('email', EMAIL, () => true);
        add('card', CARD, (value) => isCard(value.replace(/\D/g, '')));
        add('phone', PHONE, isPhone);
        return found.sort((a, b) => a.start - b.start);
    }

    return { find };
})();

if (typeof module !== 'undefined') module.exports = CaptureSensitive;
