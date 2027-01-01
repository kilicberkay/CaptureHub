// Uçtan uca: farklı sayfa düzenlerinde yakalama ve yakalama sırasındaki hatalar.
// Kayıtlı görüntünün tek sütunu okunur; aynı renkli ardışık satırlar [başlangıç, bitiş, renk] olarak karşılaştırılır.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromeAvailable, startEnv, pressAltShift, pressEscape, drag, click, wait } from './harness.mjs';

const SKIP = chromeAvailable() ? false : 'Chromium bulunamadı (CHROME_BIN ayarlayın)';
const COLORS = ['ff0000', '00ff00', '0000ff', 'ffff00', '00ffff', 'ff00ff'];
const bandsFrom = (top) => COLORS.map((color, i) => [top + i * 500, top + (i + 1) * 500, color]);

describe('CaptureHub sayfa düzenleri', { skip: SKIP, timeout: 300000 }, () => {
    let env;

    before(async () => {
        env = await startEnv();
        // Testler kayıt sayar; varsayılan sınır (30) dolunca sayı artmaz
        await env.swEval('chrome.storage.local.set({ historyLimit: 100 })');
    });
    after(async () => {
        if (env) await env.close();
    });

    // Komut kısayolu activeTab iznini verir; seçim katmanı hemen kapatılır
    async function open(path) {
        const page = await env.openPage(path);
        await env.focus(page);
        await pressAltShift(env, page, 'E');
        await pressEscape(env, page);
        return page;
    }

    const count = () => env.swEval('CaptureStore.list().then((rows) => rows.length)');

    function column(id, x) {
        return env.swEval(`(async () => {
            const bitmap = await createImageBitmap(await CaptureStore.get(${id}));
            const ctx = new OffscreenCanvas(1, bitmap.height).getContext('2d');
            ctx.drawImage(bitmap, -${x}, 0);
            const { data } = ctx.getImageData(0, 0, 1, bitmap.height);
            const runs = [];
            for (let y = 0; y < bitmap.height; y++) {
                const color = [0, 1, 2].map((c) => data[y * 4 + c].toString(16).padStart(2, '0')).join('');
                const last = runs.at(-1);
                if (last && last[2] === color) last[1] = y + 1;
                else runs.push([y, y + 1, color]);
            }
            return runs;
        })()`);
    }

    async function full(path, x = 600) {
        const page = await open(path);
        const { id } = await env.swEval('runCapture("full")');
        const runs = await column(id, x);
        const leftovers = await page.eval('Array.from(document.querySelectorAll("body *")).filter((el) => el.style.opacity || el.style.position === "relative").length');
        assert.equal(leftovers, 0, 'geçici stiller geri alınır');
        await page.close();
        return { id, runs };
    }

    it('sabit kabuk: içerik tam; üst ve alt çubuk birer kez', async () => {
        const { runs } = await full('layouts.html?case=fixedShell');
        assert.deepEqual(runs, [[0, 60, '111111'], ...bandsFrom(60), [3060, 3100, '222222']]);
    });

    it('body kayan sayfa: içerik tam, sabit yan menü başta görünür', async () => {
        const { id, runs } = await full('body-scroll.html');
        assert.deepEqual(runs, bandsFrom(0));
        assert.equal((await column(id, 100))[0][2], '600000');
    });

    it('uygulama kabuğu: kayan alan tam, yan menü bir kez ve zemini aşağı uzar', async () => {
        const { id, runs } = await full('shell.html');
        assert.deepEqual(runs, bandsFrom(0));
        const side = await column(id, 100);
        assert.deepEqual(side.map((run) => run[2]), ['404000', '006060']);
        assert.equal(side[1][1], 3000);
    });

    it('yumuşak kaydırmalı kapsayıcı ve az kayan pencere: dilimler yerinde', async () => {
        assert.deepEqual((await full('layouts.html?case=smooth')).runs, bandsFrom(0));
        assert.deepEqual((await full('layouts.html?case=slight')).runs.slice(0, 6), bandsFrom(0));
    });

    it('bölüme yapışan kaydırma: içerik tam, sayfanın kendi ayarı geri gelir', async () => {
        assert.deepEqual((await full('layouts.html?case=snap')).runs, bandsFrom(0));
        const page = await open('layouts.html?case=snap');
        await env.swEval('runCapture("full")');
        assert.equal(await page.eval('document.documentElement.style.scrollSnapType'), '');
        await page.close();
    });

    it('tam ekran sabit arka plan her dilimde görünür', async () => {
        assert.deepEqual((await full('layouts.html?case=backdrop')).runs, [[0, 3000, '123456']]);
    });

    it('açık iletişim kutusu sayfa başında bir kez görünür', async () => {
        // Ortada, kısa sayfada (dilimler üst üste biner), altta ve tam ekran (null: görünüm yüksekliği)
        for (const [name, height] of [['modal', 300], ['modalShort', 300], ['modalBottom', 100], ['modalFull', null]]) {
            const { runs } = await full(`layouts.html?case=${name}`);
            const shown = runs.filter((run) => run[2] === '123456');
            assert.equal(shown.length, 1, name);
            const drawn = shown[0][1] - shown[0][0];
            if (height) assert.equal(drawn, height, name);
            else assert.ok(shown[0][0] === 0 && drawn < 1000, `${name}: ${drawn}`);
        }
    });

    it('kesirli yakınlaştırma: dilimler arasında ve sonda boş satır kalmaz', async () => {
        for (const zoom of [1.1, 1.25]) {
            const page = await open('layouts.html?case=smooth');
            const tab = await env.swEval(`activeTab().then((tab) => chrome.tabs.setZoom(tab.id, ${zoom}).then(() => tab.id))`);
            await wait(400);
            const { id } = await env.swEval('runCapture("full")');
            const runs = await column(id, 600);
            await env.swEval(`chrome.tabs.setZoom(${tab}, 1)`);
            assert.deepEqual(runs.map((run) => run[2]), COLORS, `yakınlaştırma ${zoom}`);
            await page.close();
        }
    });

    it('kaydırınca uzayan sayfa: eklenen içerik de alınır', async () => {
        const { runs } = await full('layouts.html?case=grow');
        assert.deepEqual(runs.slice(0, 7), [...bandsFrom(0), [3000, 4000, 'abcdef']]);
    });

    it('yapışkan bölüm başlığı doğal yerinde bir kez görünür', async () => {
        const { runs } = await full('layouts.html?case=sticky');
        assert.deepEqual(runs, [[0, 1300, 'ff0000'], [1300, 1360, '111111'], [1360, 3000, '00ff00']]);
    });

    it('sabit başlık shadow root içinde ya da geçiş animasyonluyken tekrar etmez', async () => {
        const expected = [[0, 60, '111111'], [60, 500, 'ff0000'], ...bandsFrom(0).slice(1)];
        assert.deepEqual((await full('layouts.html?case=shadow')).runs, expected);
        assert.deepEqual((await full('layouts.html?case=transition')).runs, expected);
    });

    const latest = () => env.swEval('CaptureStore.list().then((rows) => rows[0])');

    async function waitForNew(before) {
        for (let i = 0; i < 40 && await count() === before; i++) await wait(250);
        return latest();
    }

    it('yatay taşan sayfa tüm eniyle alınır; kaydırma çubuğu görüntüye girmez', async () => {
        const { id, runs } = await full('layouts.html?case=wide');
        assert.deepEqual(runs, bandsFrom(0));
        assert.deepEqual(await column(id, 1950), bandsFrom(0));
        assert.equal((await latest()).width, 2000);
        const rtl = await full('layouts.html?case=wideRtl', 790);
        assert.equal((await latest()).width, 2000);
        assert.deepEqual(rtl.runs, [[0, 900, '800080']]);
        assert.deepEqual(await column(rtl.id, 810), [[0, 900, '008080']]);
    });

    it('kaydırınca küçülen ya da sabitlenen başlık: içerik eksilmez, başlık bir kez görünür', async () => {
        assert.deepEqual((await full('layouts.html?case=shrink')).runs, [[0, 120, '111111'], ...bandsFrom(120)]);
        assert.deepEqual((await full('layouts.html?case=detach')).runs, [[0, 100, '111111'], ...bandsFrom(100)]);
    });

    it('en büyük yüksekliği küçülen başlık ve sonda kapanan boşluk: içerik eksilmez, kaymaz', async () => {
        assert.deepEqual((await full('layouts.html?case=shrinkMax')).runs, [[0, 120, '111111'], ...bandsFrom(120)]);
        assert.deepEqual((await full('layouts.html?case=collapse')).runs.slice(0, 6), bandsFrom(0));
    });

    it('dar iframe ana içerik sayılmaz; iframe içindeki taşan alan satır atlatmaz', async () => {
        const narrow = await full('layouts.html?case=narrowFrame');
        assert.ok(narrow.runs.at(-1)[1] < 1000);
        // iframe'in kendi kaydırması kullanılır: yalnız ekrandaki ilk bantlar görünür, sıraları ve boyları bozulmaz
        const { runs } = await full('layouts.html?case=frameTall');
        assert.deepEqual([runs[0], runs[1][0], runs[1][2]], [[0, 500, 'ff0000'], 500, '00ff00']);
    });

    it('yan sütunlar yatay sınırdan düşülür; iframe içindeki yüklenmemiş görsel de beklenir', async () => {
        const page = await open('layouts.html?case=sideColumn');
        const inPage = (func, args) => env.swEval(`(async () => {
            const target = { tabId: (await activeTab()).id };
            await chrome.scripting.executeScript({ target, files: ['scripts/geometry.js'] });
            return (await chrome.scripting.executeScript({ target, func: ${func}, args: ${JSON.stringify(args)} }))[0].result;
        })()`);
        const { widthLimit } = await inPage('measurePage', [false, 'page']);
        await inPage('restorePage', []);
        assert.ok(widthLimit <= 31600, `sınır ${widthLimit}`);
        await page.close();
        const framed = await open('layouts.html?case=frame');
        await inPage(`() => {
            const frame = document.querySelector('iframe');
            window.__capturehub = { frame };
            frame.contentDocument.body.insertAdjacentHTML('beforeend', '<div style="height:9000px"></div><img loading="lazy" src="/x.png">');
        }`, []);
        assert.equal(await inPage('waitForImages', [50]), 1);
        await framed.close();
    });

    it('her görünüşte beliren içerik yarı saydam alınmaz', async () => {
        assert.deepEqual((await full('layouts.html?case=fade')).runs, bandsFrom(0));
    });

    it('sayfayı kaplayan aynı kaynaklı iframe tam boyuyla alınır', async () => {
        const { runs } = await full('layouts.html?case=frame');
        assert.deepEqual(runs, [[0, 60, '111111'], [60, 500, 'ff0000'], ...bandsFrom(0).slice(1)]);
    });

    it('iç alan yatay da taşıyorsa tüm eniyle alınır; üst çubuk görüntü boyunca uzar', async () => {
        const { id, runs } = await full('layouts.html?case=wideBox');
        const expected = [[0, 60, '111111'], ...bandsFrom(60)];
        assert.ok((await latest()).width >= 2000);
        assert.deepEqual(runs.slice(0, 7), expected);
        assert.deepEqual((await column(id, 1950)).slice(0, 7), expected);
    });

    // Öğe modunda (x, y) noktasındaki öğe yakalanır; up: üst öğeye çıkma sayısı
    async function captureElement(page, x, y, up = 0) {
        const before = await count();
        await pressAltShift(env, page, 'E');
        await env.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, page.sid);
        for (const [key, code] of [...Array(up).fill(['ArrowUp', 38]), ['Enter', 13]]) {
            await env.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: code }, page.sid);
            await wait(100);
        }
        return waitForNew(before);
    }

    it('pencereden geniş öğe tüm eniyle alınır; sayfa eski yatay konumuna döner', async () => {
        const page = await open('layouts.html?case=wideElement');
        await page.eval('scrollTo(200, 0)');
        const { id, width, height } = await captureElement(page, 300, 100);
        assert.deepEqual([width, height], [2000, 300]);
        assert.deepEqual([(await column(id, 10))[0][2], (await column(id, 990))[0][2], (await column(id, 1990))[0][2]], ['ff0000', 'ff0000', '0000ff']);
        assert.equal(await page.eval('scrollX'), 200);
        await page.close();
    });

    it('kayan alandaki geniş öğe tüm eniyle alınır', async () => {
        const page = await open('layouts.html?case=wideBox');
        await page.eval('document.getElementById("box").scrollTo(150, 0)');
        const { id, width, height } = await captureElement(page, 300, 200, 1);
        assert.deepEqual([width, height], [2000, 3000]);
        assert.deepEqual(await column(id, 1950), bandsFrom(0));
        assert.equal(await page.eval('document.getElementById("box").scrollLeft'), 150);
        await page.close();
    });

    it('yalnız yatay kayan alandaki geniş tablo tüm eniyle alınır', async () => {
        const page = await open('layouts.html?case=table');
        const { id, width, height } = await captureElement(page, 300, 300);
        assert.deepEqual([width, height], [1500, 200]);
        assert.deepEqual([await column(id, 700), await column(id, 1490)], [[[0, 200, 'ff0000']], [[0, 200, '0000ff']]]);
        await page.close();
    });

    it('geniş öğe: sayfada ilgisiz kayan alan varken ve tuval sınırının sağındayken de tam alınır', async () => {
        let page = await open('layouts.html?case=wideAndPanel');
        let shot = await captureElement(page, 300, 100);
        assert.deepEqual([shot.width, shot.height], [2000, 200]);
        assert.deepEqual(await column(shot.id, 1990), [[0, 200, '0000ff']]);
        await page.close();
        page = await open('layouts.html?case=far');
        await page.eval('scrollTo(35900, 0)');
        shot = await captureElement(page, 300, 100);
        assert.deepEqual([shot.width, shot.height], [1500, 300]);
        assert.deepEqual([await column(shot.id, 10), await column(shot.id, 1490)], [[[0, 300, 'ff0000']], [[0, 300, '0000ff']]]);
        await page.close();
    });

    it('dikey kayan paneldeki ve ekrandan uzun geniş tablo iki yönde de tam alınır', async () => {
        for (const [name, y] of [['tablePanel', 300], ['tableTall', 300]]) {
            const page = await open(`layouts.html?case=${name}`);
            await page.eval('document.getElementById("box").scrollTo(100, 0)');
            const { id, width, height } = await captureElement(page, 300, y);
            assert.deepEqual([width, height], [1500, 1600], name);
            assert.deepEqual([await column(id, 700), await column(id, 1490)], [[[0, 1600, 'ff0000']], [[0, 1600, '0000ff']]], name);
            assert.equal(await page.eval('document.getElementById("box").scrollLeft'), 100);
            await page.close();
        }
    });

    it('hassas bilgiler: tam sayfada yerleri bulunur, metinleri saklanmaz; düzenleyicide onayla pikselleşir', async () => {
        const page = await open('layouts.html?case=personal');
        const { id } = await env.swEval('runCapture("full")');
        const meta = await env.swEval(`CaptureStore.getMeta(${id})`);
        assert.deepEqual(meta.found.map((f) => f.kind).sort(), ['card', 'email', 'email', 'phone']);
        assert.ok(!JSON.stringify(meta.found).includes('example'));
        const phone = meta.found.find((f) => f.kind === 'phone');
        assert.ok(Math.abs(phone.y - 900) < 6 && phone.x < 3 && phone.width > 150, JSON.stringify(phone));
        assert.ok(meta.found.some((f) => f.y < 60), 'sabit başlıktaki');
        const editor = await env.openExtensionPage(`editor/editor.html?id=${id}`);
        await editor.waitFor('!document.getElementById("findPrivate").hidden', 8000);
        await editor.eval('document.getElementById("findPrivate").click()');
        // Biri klavyeyle listeden çıkarılır, tuvalden geri eklenir ve yeniden çıkarılır
        const boxes = 'document.querySelectorAll("#reviewList input")';
        assert.equal(await editor.eval(`${boxes}.length`), 4);
        await editor.eval(`[...${boxes}][state.findings.findIndex((f) => f.kind === 'phone')].click()`);
        assert.equal(await editor.eval('state.review.size'), 3);
        await editor.eval('toggleFinding({ x: 20, y: 910 })');
        assert.equal(await editor.eval(`[...${boxes}].every((box) => box.checked)`), true);
        await editor.eval('toggleFinding({ x: 20, y: 910 })');
        await editor.eval('document.getElementById("reviewApply").click()');
        assert.deepEqual(await editor.eval('state.items.map((item) => item.type)'), ['blur', 'blur', 'blur']);
        assert.ok(await editor.eval('state.items.every((item) => item.y1 < 800 || item.y1 > 1000)'));
        await editor.eval('undo()');
        assert.equal(await editor.eval('state.items.length'), 0);
        await editor.close();
        await page.close();
    });

    it('hassas bilgiler: öğe yakalamada yer kırpılan görüntüye göredir; döndürünce birlikte döner', async () => {
        const page = await open('layouts.html?case=personal');
        await page.eval('scrollTo(0, 800)');
        await wait(200);
        const y = await page.eval('document.getElementById("phone").getBoundingClientRect().top + 5');
        const { id, height } = await captureElement(page, 50, y);
        const { found } = await env.swEval(`CaptureStore.getMeta(${id})`);
        assert.deepEqual(found.map((f) => f.kind), ['phone']);
        assert.ok(found[0].y < 3 && found[0].y + found[0].height <= height);
        const editor = await env.openExtensionPage(`editor/editor.html?id=${id}`);
        await editor.waitFor('!document.getElementById("findPrivate").hidden', 8000);
        await editor.eval('rotate()');
        assert.ok(await editor.eval('CaptureGeometry.itemBounds(state.findings[0]).height > 150'));
        await editor.eval('startReview(); window.confirm = () => true; revertToOriginal()');
        assert.equal(await editor.eval('state.review'), null, 'eski yerlerle denetim sürmez');
        assert.ok(await editor.eval('CaptureGeometry.itemBounds(state.findings[0]).width > 150'), 'orijinale dönünce bulgular da döner');
        await editor.close();
        await page.close();
    });

    it('son bölge: önce seçim ister, sonra aynı alanı seçim yapmadan yakalar', async () => {
        await env.swEval("chrome.storage.local.remove('lastRegion')");
        const page = await open('tall.html');
        assert.equal(await env.swEval('runCapture("repeat").then(() => "", errorKey)'), 'errNoRegion');
        let before = await count();
        await pressAltShift(env, page, 'S');
        await drag(env, page, { x: 100, y: 200 }, { x: 400, y: 350 });
        const first = await waitForNew(before);
        before = await count();
        await env.focus(page);
        await page.eval('scrollTo(0, 2000)');
        await wait(200);
        const { id } = await env.swEval('runCapture("repeat")');
        const again = await latest();
        assert.deepEqual([again.id, again.width, again.height, again.mode], [id, first.width, first.height, 'region']);
        assert.deepEqual(await column(id, 50), await column(first.id, 50));
        await page.close();
    });

    it('son bölge: yatay kaydırılmış ve sağdan sola sayfada, ekranın dışında kalsa da aynı alan alınır', async () => {
        const page = await open('layouts.html?case=wideRtl');
        await page.eval('scrollTo(-720, 0)');
        await wait(200);
        const before = await count();
        await pressAltShift(env, page, 'S');
        await drag(env, page, { x: 700, y: 100 }, { x: 900, y: 200 });
        const first = await waitForNew(before);
        await env.focus(page);
        await page.eval('scrollTo(0, 0)');
        await wait(200);
        const { id } = await env.swEval('runCapture("repeat")');
        const again = await latest();
        assert.deepEqual([again.width, again.height], [first.width, first.height]);
        assert.deepEqual([(await column(id, 50))[0][2], (await column(id, 150))[0][2]], ['800080', '008080']);
        await page.close();
    });

    it('kendi içinde kayan alandaki uzun öğe tamamıyla alınır ve alan eski konumuna döner', async () => {
        const page = await open('shell.html');
        await page.eval('document.getElementById("main").scrollTo(0, 700)');
        const before = await count();
        await pressAltShift(env, page, 'E');
        await env.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 300 }, page.sid);
        for (const [key, code] of [['ArrowUp', 38], ['Enter', 13]]) {
            await env.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: code }, page.sid);
            await wait(100);
        }
        const { id, height } = await waitForNew(before);
        assert.equal(height, 3000);
        assert.deepEqual(await column(id, 300), bandsFrom(0));
        assert.equal(await page.eval('document.getElementById("main").scrollTop'), 700);
        await page.close();
    });

    it('web uygulamasında kenarda bekletilen bölge, kayan alanla birlikte büyür', async () => {
        const page = await open('shell.html');
        const before = await count();
        await pressAltShift(env, page, 'S');
        const mouse = (type, x, y) => env.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 }, page.sid);
        const bottom = await page.eval('innerHeight - 5');
        await mouse('mousePressed', 400, 100);
        await mouse('mouseMoved', 600, bottom);
        await page.waitFor('document.getElementById("main").scrollTop > 900', 8000);
        await mouse('mouseReleased', 600, bottom);
        const { id, width, height } = await waitForNew(before);
        assert.equal(width, 200);
        assert.ok(height > 1400, `yükseklik ${height}`);
        assert.deepEqual((await column(id, 100)).slice(0, 3), [[0, 400, 'ff0000'], [400, 900, '00ff00'], [900, 1400, '0000ff']]);
        await page.close();
    });

    it('gizli pencere: adres yazılmaz, geçmişte görünmez, düzenleyici kapanınca silinir', async () => {
        const page = await open('demo.html');
        const before = await count();
        const id = await env.swEval(`(async () => {
            const tab = await activeTab();
            return openEditor(await captureVisible(tab.id), 'visible', false, { ...tab, incognito: true });
        })()`);
        const meta = await env.swEval(`CaptureStore.getMeta(${id})`);
        assert.deepEqual([meta.url, meta.title, meta.private], ['', '', true]);
        assert.equal(await count(), before);
        await env.swEval(`chrome.storage.session.get().then((open) => chrome.tabs.remove(Number(Object.keys(open).find((key) => open[key] === ${id}).split(':')[1])))`);
        await wait(600);
        assert.equal(await env.swEval(`CaptureStore.get(${id}).then(Boolean)`), false);
        await page.close();
    });

    it('hatalar: disk dolu ve erişilemeyen sayfa anlaşılır nedenle bildirilir', async () => {
        const page = await open('demo.html');
        const key = await env.swEval(`(async () => {
            const { put } = IDBObjectStore.prototype;
            IDBObjectStore.prototype.put = function () { this.transaction.abort(); throw new DOMException('full', 'QuotaExceededError'); };
            const db = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'error');
            Object.defineProperty(IDBTransaction.prototype, 'error', { configurable: true, get: () => new DOMException('full', 'QuotaExceededError') });
            try {
                return await runCapture('visible').then(() => 'opened', errorKey);
            } finally {
                IDBObjectStore.prototype.put = put;
                Object.defineProperty(IDBTransaction.prototype, 'error', db);
            }
        })()`);
        assert.equal(key, 'errStorage');
        assert.equal(await env.swEval('errorKey(new Error("Cannot access contents of the page."))'), 'errRestricted');
        assert.equal(await env.swEval('errorKey(new Error("x"))'), 'captureFailed');
        await page.close();
    });

    it('uzun öğe: sabit başlık öğenin üstünü örtmez', async () => {
        const page = await open('layouts.html?case=covered');
        await page.eval('window.scrollTo(0, 800)');
        await wait(200);
        const before = await count();
        await pressAltShift(env, page, 'E');
        await click(env, page, { x: 450, y: 400 });
        for (let i = 0; i < 40 && await count() === before; i++) await wait(250);
        const [{ id }] = await env.swEval('CaptureStore.list()');
        assert.deepEqual(await column(id, 50), [[0, 1500, '00aa00']]);
        await page.close();
    });

    it('üst üste başlatma: ilk yakalama bozulmadan biter, ikincisi yok sayılır', async () => {
        const page = await open('tall.html');
        const before = await count();
        const [first, second] = await env.swEval('Promise.all([runCapture("full"), sleep(700).then(() => runCapture("full"))])');
        assert.equal(first.status, 'opened');
        assert.equal(second.status, 'busy');
        assert.equal(await count(), before + 1);
        await page.close();
    });

    it('yakalama sırasında sekme değişirse iptal edilir; başka sekmenin görüntüsü kaydedilmez', async () => {
        const other = await open('long.html');
        const page = await open('tall.html');
        const before = await count();
        const work = env.swEval('runCapture("full").then(() => "opened", (error) => error.message)');
        await wait(2500);
        await env.focus(other);
        assert.equal(await work, 'errTabChanged');
        assert.equal(await count(), before);
        await page.close();
        await other.close();
    });

    it('açık modal: bölge ve öğe seçilir; Esc yalnız seçimi kapatır', async () => {
        const page = await open('modal.html');
        await page.eval('document.getElementById("dialog").showModal()');
        await pressAltShift(env, page, 'S');
        await pressEscape(env, page);
        assert.equal(await page.eval('document.querySelector("[data-capturehub]") === null'), true);
        assert.equal(await page.eval('document.getElementById("dialog").open'), true, 'sayfanın penceresi açık kalır');
        await pressAltShift(env, page, 'S');
        await drag(env, page, { x: 60, y: 60 }, { x: 160, y: 120 });
        await wait(1200);
        let [meta] = await env.swEval('CaptureStore.list()');
        assert.deepEqual([meta.mode, meta.width, meta.height], ['region', 100, 60]);
        assert.deepEqual(await column(meta.id, 50), [[0, 60, '008000']], 'karartma görüntüye girmez');
        await env.focus(page);
        await pressAltShift(env, page, 'E');
        await click(env, page, { x: 100, y: 100 });
        await wait(1200);
        [meta] = await env.swEval('CaptureStore.list()');
        assert.deepEqual([meta.mode, meta.width, meta.height], ['element', 200, 100]);
        await page.close();
    });

    it('shadow root içindeki öğe seçilir; ↑ host öğesine çıkar', async () => {
        const page = await open('modal.html');
        await pressAltShift(env, page, 'E');
        await env.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 50, y: 50 }, page.sid);
        const label = () => page.eval('document.querySelector("[data-capturehub] span").textContent');
        assert.match(await label(), /^200 × 100/);
        await env.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, page.sid);
        await wait(200);
        assert.match(await label(), /^400 × 300/);
        await pressEscape(env, page);
        await page.close();
    });

    it('bölge yakalaması başarısız olursa neden simgede gösterilir', async () => {
        const page = await open('tall.html');
        await env.swEval('globalThis.realCapture = captureVisible; captureVisible = async () => { throw new Error("errTabChanged"); }; 0');
        await pressAltShift(env, page, 'S');
        await drag(env, page, { x: 100, y: 100 }, { x: 300, y: 300 });
        await wait(600);
        const badge = await env.swEval('chrome.action.getBadgeText({})');
        const title = await env.swEval('chrome.action.getTitle({})');
        await env.swEval('captureVisible = realCapture; 0');
        assert.equal(badge, '!');
        assert.match(title, /active tab changed/i);
        await page.close();
    });

    it('düzenleyici: kırpma bulanıklığı ve çizgi kalınlığını değiştirmez; silinen kaydın verisi geri yazılmaz', async () => {
        const page = await open('demo.html');
        const { id } = await env.swEval('runCapture("visible")');
        const editor = await env.openExtensionPage(`editor/editor.html?id=${id}`);
        await editor.waitFor('document.getElementById("info").textContent.length > 0', 10000);
        const same = await editor.eval(`(async () => {
            const common = { color: '#ff0000', size: 'm', ref: canvas.width };
            state.items = [{ type: 'blur', ...common, x1: 100, y1: 100, x2: 300, y2: 200 }, { type: 'rect', ...common, x1: 120, y1: 220, x2: 280, y2: 280 }];
            render();
            const pixels = (x, y) => exportCanvas().getContext('2d').getImageData(x, y, 240, 220).data.join();
            const before = pixels(80, 80);
            state.cropRect = { x: 80, y: 80, width: 240, height: 220 };
            await applyCrop();
            return before === pixels(0, 0);
        })()`);
        assert.equal(same, true, 'kırpılan bölge piksel piksel aynı');
        await env.swEval(`CaptureStore.remove(${id})`);
        await editor.eval('snapshot(); state.items.pop(); render()');
        await editor.waitFor('document.getElementById("status").textContent.includes("not found")', 5000);
        assert.equal(await env.swEval(`CaptureStore.getEdits(${id}).then(Boolean)`), false);
        await editor.close();
        await page.close();
    });

    it('geçmiş: kaydı kalmamış artık düzenlemeler sonraki yakalamada temizlenir', async () => {
        const page = await open('tall.html');
        await env.swEval(`new Promise((resolve, reject) => {
            const request = indexedDB.open('capturehub', 2);
            request.onsuccess = () => {
                const tx = request.result.transaction('edits', 'readwrite');
                tx.objectStore('edits').put({ items: [], base: null }, 99999);
                tx.oncomplete = () => { request.result.close(); resolve(); };
                tx.onerror = () => reject(tx.error);
            };
        })`);
        const { id } = await env.swEval('runCapture("visible")');
        assert.equal(await env.swEval('CaptureStore.getEdits(99999).then(Boolean)'), false);
        assert.ok(await env.swEval(`CaptureStore.get(${id}).then(Boolean)`));
        await page.close();
    });
});
