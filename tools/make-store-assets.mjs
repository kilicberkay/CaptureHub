// Mağaza ve README görselleri: simge (128 px), sosyal önizleme (1280×640), README afişi ve her arayüz dili için
// tanıtım kutuları (440×280, 1400×560) ile 1280×800 ekran görüntüleri. Hepsi Chromium'da çizilir; başka araç gerekmez.
// Kullanım: node tools/make-store-assets.mjs [dil ...]   (dil verilmezse 15 dilin hepsi)
// Çıktılar: store/assets/promo/<dil>/ ve store/assets/screenshots/<dil>/ (dil adları extension/_locales ile aynı).
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startEnv, pressAltShift, pressEscape, ROOT } from '../tests/e2e/harness.mjs';
import { HIDE_SCROLLBARS, renderHtml, fontFaces, wait } from './lib/capture.mjs';
import { TEXT } from './lib/store-text.mjs';

const OUT = join(ROOT, 'store', 'assets');
const SHOTS = join(OUT, 'screenshots');
const PROMO = join(OUT, 'promo');
const LOGO = `data:image/svg+xml;base64,${readFileSync(join(ROOT, 'extension', 'icons', 'logo.svg')).toString('base64')}`;
const LOCALES = readdirSync(join(ROOT, 'extension', '_locales')).sort();
const RTL = new Set(['ar', 'ur']);

// Geist'te ğ, ş, İ ile Vietnamca ve Kiril harfleri yoktur; karışık yazı tipi görünmesin diye bu diller tümüyle Noto kullanır
const GEIST = new Set(['de', 'en', 'es', 'fr', 'id', 'pt_BR']);
const FONTS = {
    ar: 'Noto Sans Arabic', ur: 'Noto Sans Arabic', bn: 'Noto Sans Bengali', hi: 'Noto Sans Devanagari',
    ja: 'Noto Sans CJK JP', zh_CN: 'Noto Sans CJK SC'
};
const INK = '#1c1017';
const PINK = '#f74a87';

// Ortak stil: pembe tonlu açık zemin, koyu yazı; logodaki köşe çerçevesi (.focus) asıl konuyu gösterir
function baseCss(locale, width, height) {
    const latin = GEIST.has(locale);
    return `${latin ? fontFaces(ROOT) : ''}*{box-sizing:border-box}html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden}`
        + `body{position:relative;background:#fdeef3;color:${INK};font-family:${latin ? 'Geist' : `'${FONTS[locale] || 'Noto Sans'}'`},'Noto Sans',sans-serif}`
        + `h1{margin:0;font-weight:700;line-height:${latin ? 1.08 : 1.25};letter-spacing:${latin ? '-.03em' : '0'};text-wrap:balance;word-break:${locale === 'ja' ? 'auto-phrase' : 'normal'}}`
        + 'p{margin:0;line-height:1.45;text-wrap:balance}img{display:block}'
        + '.window{position:absolute;overflow:hidden;border-radius:14px;box-shadow:0 0 0 1px rgb(28 16 23/.12),0 36px 70px -28px rgb(120 20 60/.45)}'
        + '.window img{width:100%}.focus{position:absolute;inset:-20px;pointer-events:none}'
        + `.focus i{position:absolute;width:46px;height:46px;border:7px solid ${PINK}}`
        + '.focus i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0;border-top-left-radius:18px}'
        + '.focus i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0;border-top-right-radius:18px}'
        + '.focus i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0;border-bottom-left-radius:18px}'
        + '.focus i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0;border-bottom-right-radius:18px}';
}
// Kısa çizgili sözcükler (Annotez-la) bölünmez; sloganda her cümle kendi içinde kalır
const keepWords = (text) => text.replace(/[^\s-]+(?:-[^\s-]+)+/g, '<span style="white-space:nowrap">$&</span>');
const keepSentences = (text) => text.replace(/[^.。，۔।]+[.。，۔।]\s*/g, (part) => `<span style="display:inline-block;padding-inline-end:.25em">${keepWords(part.trim())}</span>`);
const FOCUS = '<div class="focus"><i></i><i></i><i></i><i></i></div>';
const png = (data) => `<img src="data:image/png;base64,${data}">`;

function tileHtml({ width, height, layout }, locale, editorShot) {
    const t = TEXT[locale];
    const base = `<style>${baseCss(locale, width, height)}`;
    const brand = (size) => `<div class="brand"><img src="${LOGO}" width="${size}" height="${size}"><span>CaptureHub</span></div>`;
    const brandCss = '.brand{display:flex;align-items:center;font-weight:700;direction:ltr}.brand img{border-radius:22%}';
    if (layout === 'small') {
        return `${base}${brandCss}body{background:${PINK};color:#fff}.box{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:0 44px;text-align:center}`
            + '.brand{gap:14px;font-size:42px;letter-spacing:-.03em}.brand img{box-shadow:0 0 0 3px #fff}p{font-size:20px;font-weight:600}'
            + `.focus{inset:26px}.focus i{border-color:#fff;width:34px;height:34px;border-width:5px}</style><div class="box">${brand(58)}<p>${keepWords(t.short)}</p></div>${FOCUS}`;
    }
    const social = layout === 'social';
    return `${base}${brandCss}body{background:${PINK};color:#fff}.text{position:absolute;inset-inline-start:72px;top:0;bottom:0;width:${social ? 470 : 520}px;display:flex;flex-direction:column;justify-content:center;gap:30px}`
        + `.brand{gap:16px;font-size:34px;letter-spacing:-.02em;align-self:flex-start}.brand img{box-shadow:0 0 0 3px #fff}h1{font-size:${social ? 52 : 56}px}`
        + `.window{inset-inline-start:${social ? 610 : 680}px;top:78px;width:1040px;box-shadow:0 40px 80px -24px rgb(90 0 40/.6)}</style>`
        + `<div class="text">${brand(64)}<h1>${keepSentences(t.tagline)}</h1></div><div class="window">${png(editorShot)}</div>`;
}

// 1280×800 mağaza karesi: tek fayda, dile göre başlık ve gerçek arayüz görüntüsü
function panelHtml(index, locale, shots) {
    const t = TEXT[locale];
    const text = `<div class="text"><h1>${keepWords(t.h[index])}</h1><p>${keepWords(t.s[index])}</p></div>`;
    const css = `${baseCss(locale, 1280, 800)}p{margin-top:14px;font-size:23px;color:#6d4556}`;
    const above = `${css}.text{position:absolute;top:52px;left:64px;right:64px;text-align:center}h1{font-size:50px}`;
    const beside = `${css}.text{position:absolute;top:0;bottom:0;inset-inline-start:72px;width:500px;display:flex;flex-direction:column;justify-content:center}h1{font-size:58px}p{margin-top:22px;font-size:25px}`;
    const panels = [
        () => `<style>${above}.window{left:80px;top:232px;width:1120px}</style>${text}<div class="window">${png(shots.editor)}</div>`,
        () => `<style>${beside}.page{position:absolute;inset-inline-end:110px;top:58px;height:684px}.page img{height:100%;border-radius:8px;box-shadow:0 36px 70px -28px rgb(120 20 60/.45)}</style>`
            + `${text}<div class="page">${png(shots.full)}${FOCUS}</div>`,
        () => `<style>${above}.window{left:80px;top:232px;width:1120px}.popup{left:auto;right:36px;top:272px;width:316px}</style>`
            + `${text}<div class="window">${png(shots.region)}</div><div class="window popup">${png(shots.popup)}</div>`,
        () => `<style>${beside}.card{position:absolute;inset-inline-end:84px;width:510px}.card img{width:100%;border-radius:14px;box-shadow:0 0 0 1px rgb(28 16 23/.1),0 30px 60px -28px rgb(120 20 60/.45)}`
            + `.before{top:76px}.after{bottom:76px}.arrow{position:absolute;inset-inline-end:311px;top:366px;width:56px;height:56px;border-radius:50%;background:${PINK};display:grid;place-items:center}</style>`
            + `${text}<div class="card before">${png(shots.before)}</div><div class="card after">${png(shots.after)}${FOCUS}</div>`
            + '<div class="arrow"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M5 13l7 7 7-7"/></svg></div>',
        () => `<style>${above}body{background:${INK};color:#fff}p{color:#e8c3d1}.window{left:110px;top:232px;width:1060px}</style>${text}<div class="window">${png(shots.history)}</div>`
    ];
    return panels[index]();
}

// Simge: 128 px tuval, 96 px sanat + 16 px saydam kenar (Chrome Web Store kuralı)
function iconHtml() {
    return `<style>html,body{margin:0;background:transparent}img{display:block;margin:16px}</style><img src="${LOGO}" width="96" height="96">`;
}

// Edge mağazası logosu: kenar boşluğu istemez, 300 px önerilir
function logoHtml(size) {
    return `<style>html,body{margin:0;background:transparent}img{display:block}</style><img src="${LOGO}" width="${size}" height="${size}">`;
}

// Dile göre dil ve yazı yönü (ar, ur sağdan sola) belgeye yazılır; yazı tipi seçimi buna bağlıdır
function render(env, locale, html, file, width, height) {
    return renderHtml(env.cdp, html, file, { width, height, lang: locale.replace('_', '-'), dir: RTL.has(locale) ? 'rtl' : 'ltr' });
}

// showcase.html içinde işaretlenecek yerler (CSS pikseli = görüntü pikseli, yakalama 1:1)
function showcaseTargets(page) {
    return page.eval(`JSON.stringify((() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        return {
            revenue: r(document.querySelector('.stats .card')), chart: r(document.getElementById('chart')),
            peak: r(document.getElementById('peak')), sources: r(document.querySelector('.src')),
            newsletter: r(document.getElementById('newsletter')), email: r(document.querySelector('.email'))
        };
    })())`).then(JSON.parse);
}

// Kutu + 1 (gelir kartı), konuşma balonu (grafiğin tepesi), vurgu + 2 (bülten satırı), e-posta bulanıklaştırma
function showcaseAnnotations(t, label) {
    return `(() => {
        const t = ${JSON.stringify(t)};
        const W = canvas.width;
        const pink = '#f74a87';
        const amber = '#f59e0b';
        const item = (o) => state.items.push({ size: 'm', ref: W, ...o });
        const r = CaptureTools.radiusFor(W, 'm');
        const v = t.revenue;
        item({ type: 'rect', color: pink, x1: v.x - 6, y1: v.y - 6, x2: v.x + v.w + 6, y2: v.y + v.h + 6 });
        item({ type: 'number', color: pink, x1: v.x + v.w - r - 6, y1: v.y + r + 6, r, n: 1 });
        // Konuşma balonu grafiğin boş sol üst bölümünde; kuyruğu tepe noktasını gösterir
        const px = CaptureTools.fontFor(W, 'm');
        const text = ${JSON.stringify(label)};
        const size = CaptureTools.measureText(ctx, text, px);
        const peak = { x: t.peak.x + t.peak.w / 2, y: t.peak.y + t.peak.h / 2 };
        const tx = Math.max(t.chart.x + 70, peak.x - size.w - 130);
        const ty = peak.y + 14;
        item({ type: 'callout', color: '#c2185b', x1: peak.x - 8, y1: peak.y + 2, x2: tx, y2: ty, text, px, ...size });
        const n = t.newsletter;
        item({ type: 'highlight', color: amber, x1: n.x - 8, y1: n.y + 2, x2: n.x + n.w + 8, y2: n.y + n.h - 2 });
        const s = t.sources;
        item({ type: 'number', color: amber, x1: s.x + s.w - r - 10, y1: s.y + r + 10, r, n: 2 });
        const e = t.email;
        item({ type: 'blur', color: pink, x1: e.x - 3, y1: e.y - 1, x2: e.x + e.w + 3, y2: e.y + e.h + 1 });
        render();
    })()`;
}

const SCALE = 2;
const FILES = ['01-editor.png', '02-full-page.png', '03-region.png', '04-hide-details.png', '05-history.png'];

async function openShowcase(env, path) {
    const page = await env.openPage(path);
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: SCALE, mobile: false }, page.sid);
    await page.waitFor('document.fonts.status === "loaded"', 10000);
    await page.eval(HIDE_SCROLLBARS);
    await env.focus(page);
    // Kısayol bu sekmeye activeTab verir; açılan seçici hemen kapatılır
    await pressAltShift(env, page, 'S');
    await pressEscape(env, page);
    return page;
}

// Ekranın kendisi, PNG (base64); arayüz iki kat çözünürlükte alınır ki küçültülünce net kalsın
async function grab(page, width, height) {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: SCALE, mobile: false }, page.sid);
    await wait(500);
    return (await page.cdp.send('Page.captureScreenshot', { format: 'png' }, page.sid)).data;
}

// Dilden bağımsız kaynaklar: uzun sayfanın gerçek tam sayfa yakalaması, gizleme öncesi/sonrası ve geçmiş kayıtları
async function prepare(env) {
    const tall = await openShowcase(env, 'showcase.html?long');
    const { id: fullId } = await env.swEval('runCapture("full")');
    await tall.close();
    const page = await openShowcase(env, 'showcase.html');
    await page.eval('window.scrollTo(0, document.body.scrollHeight)');
    await wait(200);
    const table = JSON.parse(await page.eval(`JSON.stringify((() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        return { card: r(document.querySelector('table').closest('.card')), who: [...document.querySelectorAll('tbody .who')].map(r), order: [...document.querySelectorAll('tbody tr')].map((tr) => r(tr.cells[0])) };
    })())`));
    const { id: hideId } = await env.swEval('runCapture("visible")');
    const editor = await env.openExtensionPage(`editor/editor.html?id=${hideId}`);
    await editor.waitFor('canvas.width > 0', 10000);
    // Adlar bulanıklaştırılır, sipariş numaraları içeriğe duyarlı doldurmayla silinir (uzantının kendi araçları)
    const hidden = JSON.parse(await editor.eval(`(async () => {
        const t = ${JSON.stringify(table)};
        const k = canvas.width / 1280;
        const cut = (source) => {
            const c = document.createElement('canvas');
            c.width = 480 * k;
            c.height = t.card.h * k;
            c.getContext('2d').drawImage(source, -t.card.x * k, -t.card.y * k);
            return c.toDataURL('image/png').split(',')[1];
        };
        const before = cut(state.original);
        for (const r of t.who) state.items.push({ type: 'blur', color: '#f74a87', size: 'm', ref: canvas.width, x1: (r.x + 34) * k, y1: (r.y + 3) * k, x2: (r.x + 140) * k, y2: (r.y + r.h - 3) * k });
        for (const r of t.order) await applyHeal(rectMask({ x: (r.x - 3) * k, y: (r.y + 10) * k, width: 62 * k, height: (r.h - 20) * k }));
        return JSON.stringify({ before, after: cut(exportCanvas()) });
    })()`));
    await editor.close();
    await page.eval('window.scrollTo(0, 0)');
    await env.focus(page);
    const { id: editorId } = await env.swEval('runCapture("visible")');
    const full = await env.swEval(`(async () => {
        const bytes = new Uint8Array(await (await CaptureStore.get(${fullId})).arrayBuffer());
        let text = '';
        for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(text);
    })()`);
    // .example: gerçek bir siteye ait olmayan örnek adresler
    const history = [
        [fullId, 'Orders · Northwind', 'https://shop.northwind.example/orders'],
        [hideId, 'Customers · Northwind', 'https://crm.northwind.example/customers'],
        [editorId, 'Weekly performance · Northwind', 'https://app.northwind.example/reports/weekly']
    ];
    for (const [id, title, url] of history) await env.swEval(`CaptureStore.update(${id}, ${JSON.stringify({ title, url })})`);
    await env.swEval(`CaptureStore.update(${editorId}, { starred: true })`);
    // Geçmişte dört mod da görünsün diye iki parça daha
    for (const [mode, rect, title, url] of [
        ['element', { x: 267, y: 296, width: 636, height: 306 }, 'Revenue by day · Northwind', 'https://app.northwind.example/reports/revenue'],
        ['region', { x: 267, y: 152, width: 480, height: 130 }, 'Key figures · Northwind', 'https://app.northwind.example/dashboard']
    ]) {
        await env.swEval(`(async () => {
            const { blob } = await cropTo(await createImageBitmap(await CaptureStore.get(${editorId})), [], ${JSON.stringify(rect)}, 1);
            await CaptureStore.save(blob, ${JSON.stringify({ mode, width: rect.width, height: rect.height, truncated: false, title, url })});
        })()`);
    }
    return { page, editorId, full, ...hidden };
}

async function screenshots(env, uiLang, common) {
    const { page, editorId } = common;
    const shots = { full: common.full, before: common.before, after: common.after };
    const setTheme = (theme) => env.swEval(`chrome.storage.local.set(${JSON.stringify({ uiLang, theme })})`);

    // Bölge seçimi sürerken: karartma, seçim kutusu ve boyut etiketi
    const { chart } = await showcaseTargets(page);
    await env.focus(page);
    await pressAltShift(env, page, 'S');
    const mouse = (type, x, y, buttons) => env.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 }, page.sid);
    const end = { x: chart.x + chart.w + 8, y: chart.y + chart.h + 8 };
    await mouse('mousePressed', chart.x - 8, chart.y - 8, 1);
    await mouse('mouseMoved', end.x, end.y, 1);
    shots.region = await grab(page, 1280, 800);
    await pressEscape(env, page);
    await mouse('mouseReleased', end.x, end.y, 0);

    await setTheme('dark');
    const editor = await env.openExtensionPage(`editor/editor.html?id=${editorId}`);
    await editor.waitFor('canvas.width > 0', 10000);
    await editor.eval(HIDE_SCROLLBARS);
    await editor.eval(`state.items = []; ${showcaseAnnotations(await showcaseTargets(page), TEXT[uiLang].label)}`);
    shots.editor = await grab(editor, 1280, 800);
    await editor.close();

    const popup = await env.openExtensionPage('popup/popup.html');
    await popup.eval(HIDE_SCROLLBARS);
    shots.popup = await grab(popup, 340, 640);
    await popup.close();

    await setTheme('light');
    const history = await env.openExtensionPage('options/options.html#history');
    await history.eval(HIDE_SCROLLBARS);
    shots.history = await grab(history, 1180, 680);
    await history.close();
    return shots;
}

// Yalnızca ekran görüntüsü üretimi kesilirse belirli dillerle yeniden çalıştırmak için: node tools/make-store-assets.mjs ja zh_CN
async function withRetry(label, run) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await run();
        } catch (e) {
            if (attempt >= 2) throw e;
            console.log(`yeniden deneniyor (${label}): ${e.message.split('\n')[0]}`);
        }
    }
}

async function main() {
    const only = process.argv.slice(2);
    const locales = only.length ? LOCALES.filter((l) => only.includes(l)) : LOCALES;
    const env = await startEnv();
    try {
        const common = await prepare(env);
        for (const locale of locales) {
            const shots = await withRetry(locale, () => screenshots(env, locale, common));
            const promo = join(PROMO, locale);
            const dir = join(SHOTS, locale);
            for (const folder of [promo, dir]) mkdirSync(folder, { recursive: true });
            for (const [i, file] of FILES.entries()) await render(env, locale, panelHtml(i, locale, shots), join(dir, file), 1280, 800);
            await render(env, locale, tileHtml({ width: 440, height: 280, layout: 'small' }, locale), join(promo, 'promo-small-440x280.png'), 440, 280);
            await render(env, locale, tileHtml({ width: 1400, height: 560, layout: 'marquee' }, locale, shots.editor), join(promo, 'promo-marquee-1400x560.png'), 1400, 560);
            if (locale === 'en') {
                await renderHtml(env.cdp, iconHtml(), join(OUT, 'store-icon-128.png'), { width: 128, height: 128, transparent: true });
                await renderHtml(env.cdp, logoHtml(300), join(OUT, 'store-logo-300.png'), { width: 300, height: 300, transparent: true });
                await render(env, 'en', tileHtml({ width: 1280, height: 640, layout: 'social' }, 'en', shots.editor), join(OUT, 'social-preview-1280x640.png'), 1280, 640);
                copyFileSync(join(promo, 'promo-marquee-1400x560.png'), join(ROOT, 'docs', 'images', 'banner.png'));
            }
            console.log(`${locale}: tamam`);
        }
    } finally {
        await env.close();
    }
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
