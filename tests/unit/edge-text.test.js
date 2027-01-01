// Edge mağazası metinleri: Chrome ilanından türetilir; Chrome sözü kalmamalı ve Edge sınırlarına uymalı
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const LISTING = path.join(__dirname, '..', '..', 'store', 'listing');
const locales = fs.readdirSync(LISTING).map((f) => f.replace('.md', ''));

test('Edge metinleri 15 dilde Chrome sözü içermez ve sınırlara uyar', async () => {
    const { edgeDescription, SEARCH_TERMS } = await import('../../tools/lib/edge-text.mjs');
    assert.equal(locales.length, 15);
    for (const locale of locales) {
        const text = edgeDescription(locale, fs.readFileSync(path.join(LISTING, `${locale}.md`), 'utf8'));
        assert.ok(!/chrome/i.test(text), locale);
        assert.ok(text.includes('edge://extensions/shortcuts') && text.includes('Microsoft Edge Add-ons'), locale);
        assert.ok(text.length >= 250 && text.length <= 10000, `${locale}: ${text.length}`);
        assert.ok(!text.includes('##'), locale);
        const terms = SEARCH_TERMS[locale];
        assert.ok(terms.length >= 1 && terms.length <= 7, locale);
        assert.ok(terms.every((t) => t.length <= 30), locale);
        assert.ok(terms.join(' ').split(/\s+/).length <= 21, locale);
    }
});
