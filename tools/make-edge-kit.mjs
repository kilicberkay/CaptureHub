// Edge mağazası başvuru klasörü: dist/edge/ içinde paket, logo ve her dil için açıklama, arama terimleri, görseller.
// Kullanım: npm run edge (önce paketi üretir). Adımlar: store/edge.md
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { edgeDescription, SEARCH_TERMS } from './lib/edge-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STORE = join(ROOT, 'store');
const OUT = join(ROOT, 'dist', 'edge');
const { version } = JSON.parse(readFileSync(join(ROOT, 'extension', 'manifest.json'), 'utf8'));
const zip = `capturehub-${version}.zip`;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
copyFileSync(join(ROOT, 'dist', zip), join(OUT, zip));
copyFileSync(join(STORE, 'assets', 'store-logo-300.png'), join(OUT, 'logo-300.png'));
copyFileSync(join(STORE, 'edge.md'), join(OUT, 'README.md'));

for (const file of readdirSync(join(STORE, 'listing'))) {
    const locale = file.replace('.md', '');
    const dir = join(OUT, locale);
    mkdirSync(dir);
    writeFileSync(join(dir, 'description.txt'), `${edgeDescription(locale, readFileSync(join(STORE, 'listing', file), 'utf8'))}\n`);
    writeFileSync(join(dir, 'search-terms.txt'), `${SEARCH_TERMS[locale].join('\n')}\n`);
    for (const from of [join(STORE, 'assets', 'screenshots', locale), join(STORE, 'assets', 'promo', locale)]) {
        for (const image of readdirSync(from)) copyFileSync(join(from, image), join(dir, image));
    }
}
console.log(`dist/edge: ${zip} ve ${readdirSync(join(STORE, 'listing')).length} dil`);
