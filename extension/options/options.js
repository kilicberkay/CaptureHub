// Ayarlar sayfası: tercihleri kaydeder, yedekler ve sıfırlar; geçmişi listeler, arar ve siler; kısayolları gösterir.
// Her değişiklikte yalnız değişen anahtar yazılır.
const LANGUAGE_NAMES = {
    en: 'English', tr: 'Türkçe', de: 'Deutsch', es: 'Español', fr: 'Français', hi: 'हिन्दी', id: 'Bahasa Indonesia',
    ja: '日本語', pt_BR: 'Português (Brasil)', ru: 'Русский', ar: 'العربية', bn: 'বাংলা', ur: 'اردو', vi: 'Tiếng Việt', zh_CN: '简体中文'
};
const MODE_KEYS = { visible: 'modeVisible', full: 'modeFull', region: 'modeRegion', element: 'modeElement', import: 'modeImport', combined: 'modeCombined' };
// Komut adları arayüz dilinde gösterilir (Chrome'un açıklaması tarayıcı dilindedir); sıra da buradan gelir
const COMMAND_KEYS = { capture_visible: 'modeVisible', capture_full: 'modeFull', capture_region: 'modeRegion', capture_element: 'modeElement', capture_repeat: 'modeRepeat' };
// Boş bırakılan bağlantı gizlenir
const LINKS = {
    privacy: 'https://github.com/kilicberkay/CaptureHub/blob/main/PRIVACY.md',
    source: 'https://github.com/kilicberkay/CaptureHub'
};
const { DEFAULTS } = CaptureSettings;

const $ = (id) => document.getElementById(id);
let statusTimer = null;

function flashStatus(text = CaptureI18n.t('saved')) {
    $('status').textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => ($('status').textContent = ''), 2500);
}

async function save(key, value) {
    await chrome.storage.local.set({ [key]: value });
    flashStatus();
}

function fillSelects() {
    const language = $('uiLang');
    language.append(new Option(CaptureI18n.t('languageAuto'), 'auto'));
    for (const code of CaptureI18n.languages) language.append(new Option(LANGUAGE_NAMES[code] || code, code));

    const delay = $('delay');
    delay.replaceChildren(...CaptureSettings.DELAYS.map((n) => new Option(n === 0 ? CaptureI18n.t('delayNone') : CaptureI18n.t('delayFormat', { n }), String(n))));
}

// Kayıtlı değerleri denetim alanlarına yazar; tema CaptureTheme tarafından uygulanır
function showValues(values) {
    $('theme').value = values.theme;
    $('uiLang').value = values.uiLang;
    $('format').value = values.format;
    $('quality').value = Math.round(values.quality * 100);
    $('qualityValue').textContent = `${Math.round(values.quality * 100)}%`;
    $('nameTemplate').value = values.nameTemplate;
    $('delay').value = String(values.delay);
    $('historyLimit').value = String(values.historyLimit);
    $('afterCapture').value = values.afterCapture;
}

function bindControls() {
    $('theme').addEventListener('change', async (event) => {
        await CaptureTheme.set(event.target.value);
        flashStatus();
    });
    $('uiLang').addEventListener('change', async (event) => {
        await save('uiLang', event.target.value);
        location.reload();
    });
    $('format').addEventListener('change', (event) => save('format', event.target.value));
    $('quality').addEventListener('input', (event) => {
        $('qualityValue').textContent = `${event.target.value}%`;
    });
    $('quality').addEventListener('change', (event) => save('quality', Number(event.target.value) / 100));
    $('nameTemplate').addEventListener('change', (event) => save('nameTemplate', event.target.value.trim()));
    $('delay').addEventListener('change', (event) => save('delay', Number(event.target.value)));
    $('afterCapture').addEventListener('change', (event) => save('afterCapture', event.target.value));
    // Sınır düşürülünce fazla eski kayıtlar bir sonraki yakalamayı beklemeden silinir
    $('historyLimit').addEventListener('change', async (event) => {
        await save('historyLimit', Number(event.target.value));
        await CaptureStore.trim();
    });
}

function exportSettings(values) {
    const backup = CaptureSettings.createBackup(values);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    link.download = `capturehub-settings-${backup.exportedAt.slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Dosya doğrulanmadan hiçbir ayar yazılmaz; geçersiz dosyada mevcut ayarlar olduğu gibi kalır
async function importSettings(file) {
    try {
        const values = CaptureSettings.parseBackup(await file.text());
        await chrome.storage.local.set(values);
        location.reload();
    } catch (error) {
        flashStatus(CaptureI18n.t(['backupTooLarge', 'backupInvalid'].includes(error.message) ? error.message : 'backupInvalid'));
    }
}

async function resetSettings() {
    if (!confirm(CaptureI18n.t('resetConfirm'))) return;
    await chrome.storage.local.remove(CaptureSettings.KEYS);
    location.reload();
}

function formatTime(timestamp) {
    return new Date(timestamp).toLocaleString(document.documentElement.lang || undefined, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function chipButton(textKey, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.textContent = CaptureI18n.t(textKey);
    button.addEventListener('click', onClick);
    return button;
}

// İndirilen dosya hâlâ diskteyse klasörü onu seçili açar; silinmiş ya da taşınmışsa varsayılan indirme klasörü açılır
async function showInFolder(downloadId) {
    const [item] = await chrome.downloads.search({ id: downloadId });
    if (item && item.exists && item.state === 'complete') return chrome.downloads.show(downloadId);
    chrome.downloads.showDefaultFolder();
    flashStatus(CaptureI18n.t('folderMissing'));
}

// Küçük resim önce boş yer tutucu olarak eklenir, depodan gelince dolar; eski adresler yeniden çizimde bırakılır
const thumbUrls = [];
function thumbImage(id, className) {
    const img = document.createElement('img');
    img.className = className;
    img.alt = '';
    img.decoding = 'async';
    CaptureStore.getThumb(id).then((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        thumbUrls.push(url);
        img.src = url;
    }).catch(() => {});
    return img;
}

function releaseThumbs() {
    for (const url of thumbUrls.splice(0)) URL.revokeObjectURL(url);
}

// Toplu işlem için işaretlenen kayıtlar; arama değişse de korunur
const selectedIds = new Set();
function showSelection() {
    $('historyBar').hidden = selectedIds.size === 0;
    $('selectedCount').textContent = CaptureI18n.t('selectedCount', { n: selectedIds.size });
    for (const id of ['combineImage', 'combinePdf']) $(id).disabled = selectedIds.size < 2;
}

// Seçilenler eskiden yeniye sırayla yüklenir: bellekte aynı anda tek taban görüntü durur
async function eachSelected(work) {
    const buttons = $('historyBar').querySelectorAll('button');
    buttons.forEach((button) => (button.disabled = true));
    const settings = await chrome.storage.local.get(DEFAULTS);
    await document.fonts.load('600 16px Geist').catch(() => {});
    try {
        for (const id of [...selectedIds].sort((a, b) => a - b)) {
            const capture = await CaptureExport.load(id);
            if (capture) await work(capture, settings);
            if (capture) capture.base.close();
        }
        return settings;
    } finally {
        buttons.forEach((button) => (button.disabled = false));
        showSelection();
    }
}

async function downloadSelected() {
    let n = 0;
    await eachSelected(async (capture, settings) => {
        const canvas = CaptureExport.compose(capture, settings);
        const chosen = CaptureExport.FORMATS[settings.format];
        // WebP'ye sığmayan uzun görüntü PNG olarak iner
        const format = CaptureExport.tooLarge(chosen, canvas) ? CaptureExport.FORMATS.png : chosen;
        const name = CaptureExport.fileName(settings.nameTemplate, capture.meta, new Date(capture.createdAt), format);
        const downloadId = await CaptureExport.save(await CaptureExport.toFile(canvas, format, settings.quality), name);
        await CaptureStore.update(capture.meta.id, { downloadId });
        n++;
    });
    await renderHistory();
    flashStatus(CaptureI18n.t('filesDownloaded', { n }));
}

async function combinePdf() {
    const pages = [];
    const { nameTemplate } = await eachSelected(async (capture, settings) => {
        pages.push(...await CaptureExport.pdfPages(CaptureExport.compose(capture, settings), settings.quality));
    });
    const format = CaptureExport.FORMATS.pdf;
    const name = CaptureExport.fileName(nameTemplate, { mode: 'combined' }, new Date(), format);
    await CaptureExport.save(CaptureExport.pdfFile(pages), name);
    flashStatus(CaptureI18n.t('downloaded', { name }));
}

// Birleşen görüntü yeni bir kayıttır; şerit ve çerçeve onun düzenleyicisinde eklenir
async function combineImage() {
    const parts = [];
    await eachSelected((capture) => {
        // Sınırı aşan seçimde kalan görüntüler boşuna çizilmez
        if (!parts.length || CaptureExport.stackLayout([...parts, capture.base])) {
            parts.push(CaptureExport.compose(capture, { stamp: false, frame: 'none' }));
        } else parts.full = true;
    });
    const layout = !parts.full && CaptureExport.stackLayout(parts);
    if (!layout) return flashStatus(CaptureI18n.t('combineTooLarge'));
    const canvas = Object.assign(document.createElement('canvas'), { width: layout.width, height: layout.height });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    parts.forEach((part, i) => ctx.drawImage(part, layout.places[i].x, layout.places[i].y));
    const blob = await CaptureExport.encode(canvas, 'image/png');
    const id = await CaptureStore.save(blob, { mode: 'combined', width: canvas.width, height: canvas.height, truncated: false, url: '', title: '' });
    selectedIds.clear();
    await renderHistory();
    chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html?id=${id}`) });
}

function historyRow(row) {
    const item = document.createElement('li');
    item.className = 'history-row';
    const info = document.createElement('span');
    info.className = 'history-info';
    const title = document.createElement('span');
    title.className = 'history-title';
    title.textContent = row.title || CaptureI18n.t(MODE_KEYS[row.mode] || 'captureTitle');
    const detail = document.createElement('span');
    detail.className = 'meta';
    detail.textContent = `${formatTime(row.createdAt)} · ${CaptureI18n.t(MODE_KEYS[row.mode] || 'captureTitle')} · ${CaptureGeometry.dimensions(row.width, row.height)}`;
    info.append(title, detail);
    // Yalnız http(s) adresleri bağlantı olur; javascript: gibi adresler hiç gösterilmez
    const site = CaptureGeometry.siteName(row.url);
    if (site) {
        const link = Object.assign(document.createElement('a'), { href: row.url, target: '_blank', rel: 'noopener noreferrer', textContent: site, title: row.url });
        link.className = 'history-site';
        info.append(link);
    }

    const actions = document.createElement('span');
    actions.className = 'buttons';
    const star = chipButton('star', async () => {
        await CaptureStore.update(row.id, { starred: !row.starred });
        // Yıldızı kalkan eski kayıt sınırın dışında kalmış olabilir; bir sonraki yakalamada silinir
        renderHistory();
    });
    star.classList.add('star');
    star.textContent = row.starred ? '★' : '☆';
    star.title = CaptureI18n.t('starHint');
    star.setAttribute('aria-label', CaptureI18n.t('star'));
    star.setAttribute('aria-pressed', String(Boolean(row.starred)));
    actions.append(star);
    actions.append(chipButton('historyOpen', () => chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html?id=${row.id}`) })));
    if (Number.isInteger(row.downloadId)) actions.append(chipButton('historyFolder', () => showInFolder(row.downloadId)));
    actions.append(chipButton('historyDelete', async () => {
        await CaptureStore.remove(row.id);
        renderHistory();
    }));
    const pick = Object.assign(document.createElement('input'), { type: 'checkbox', value: row.id, checked: selectedIds.has(row.id) });
    pick.setAttribute('aria-label', `${CaptureI18n.t('toolSelect')}: ${title.textContent}`);
    pick.addEventListener('change', () => {
        if (pick.checked) selectedIds.add(row.id);
        else selectedIds.delete(row.id);
        showSelection();
    });
    item.append(pick, thumbImage(row.id, 'history-thumb'), info, actions);
    return item;
}

function matches(row, query) {
    if (!query) return true;
    const mode = CaptureI18n.t(MODE_KEYS[row.mode] || 'captureTitle');
    return [row.title, row.url, mode].some((text) => CaptureGeometry.foldText(text || '').includes(query));
}

async function renderHistory() {
    const rows = await CaptureStore.list();
    const query = CaptureGeometry.foldText($('historySearch').value.trim());
    const shown = rows.filter((row) => matches(row, query) && (row.starred || !$('starredOnly').checked));
    const ids = new Set(rows.map((row) => row.id));
    for (const id of selectedIds) if (!ids.has(id)) selectedIds.delete(id);
    showSelection();
    releaseThumbs();
    $('historyList').replaceChildren(...shown.map(historyRow));
    $('historyEmpty').textContent = CaptureI18n.t(rows.length === 0 ? 'historyEmpty' : 'historyNoMatch');
    $('historyEmpty').hidden = shown.length > 0;
    $('historySearch').hidden = rows.length === 0;
    $('starredRow').hidden = rows.length === 0;
    $('historyClear').hidden = rows.length === 0;
}

// Chrome'daki güncel atamalar; kullanıcı kısayolu kaldırdıysa "atanmamış" yazılır
async function renderShortcuts() {
    const commands = (await chrome.commands.getAll()).filter((command) => COMMAND_KEYS[command.name]);
    const order = Object.keys(COMMAND_KEYS);
    commands.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
    const rows = commands.flatMap((command) => {
        const term = document.createElement('dt');
        term.textContent = CaptureI18n.t(COMMAND_KEYS[command.name]);
        const value = document.createElement('dd');
        if (command.shortcut) {
            const key = document.createElement('kbd');
            key.textContent = command.shortcut;
            value.append(key);
        } else {
            value.className = 'meta';
            value.textContent = CaptureI18n.t('shortcutNone');
        }
        return [term, value];
    });
    $('shortcutList').replaceChildren(...rows);
}

function showSection() {
    const name = location.hash.slice(1) || 'general';
    const target = document.querySelector(`section#${CSS.escape(name)}`) || $('general');
    for (const section of document.querySelectorAll('section.panel')) section.hidden = section !== target;
    for (const link of document.querySelectorAll('.nav-link')) {
        const active = link.dataset.section === target.id;
        link.classList.toggle('active', active);
        link.setAttribute('aria-current', active ? 'page' : 'false');
    }
    if (target.id === 'history') renderHistory();
    if (target.id === 'shortcuts') renderShortcuts();
}

(async () => {
    await CaptureI18n.load();
    CaptureI18n.apply();
    document.title = `CaptureHub | ${CaptureI18n.t('settingsTitle')}`;
    fillSelects();
    const values = await chrome.storage.local.get(DEFAULTS);
    showValues(values);
    bindControls();

    $('backupExport').addEventListener('click', async () => exportSettings(await chrome.storage.local.get(DEFAULTS)));
    $('backupImport').addEventListener('click', () => $('backupFile').click());
    $('backupFile').addEventListener('change', (event) => {
        const [file] = event.target.files;
        event.target.value = '';
        if (file) importSettings(file);
    });
    $('reset').addEventListener('click', resetSettings);

    $('historySearch').placeholder = CaptureI18n.t('historySearch');
    $('historySearch').addEventListener('input', renderHistory);
    $('starredOnly').addEventListener('change', renderHistory);
    for (const [id, work] of Object.entries({ downloadSelected, combineImage, combinePdf })) {
        $(id).addEventListener('click', () => work().catch((error) => flashStatus(CaptureI18n.t(/^err[A-Z]/.test(error.message) ? error.message : 'downloadFailed', { error: error.message }))));
    }
    $('historyClear').addEventListener('click', async () => {
        if (!confirm(CaptureI18n.t('historyClearConfirm'))) return;
        await CaptureStore.clear();
        renderHistory();
    });
    $('openShortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

    $('aboutVersion').textContent = CaptureI18n.t('aboutVersion', { version: chrome.runtime.getManifest().version });
    const links = [];
    if (LINKS.privacy) links.push(Object.assign(document.createElement('a'), { href: LINKS.privacy, target: '_blank', rel: 'noopener', textContent: CaptureI18n.t('aboutPrivacy') }));
    if (LINKS.source) links.push(Object.assign(document.createElement('a'), { href: LINKS.source, target: '_blank', rel: 'noopener', textContent: CaptureI18n.t('aboutSource') }));
    $('aboutLinks').replaceChildren(...links);
    $('aboutLinks').hidden = links.length === 0;

    $('versionLabel').textContent = `v${chrome.runtime.getManifest().version}`;

    // Üst düğme açık ve koyu tema arasında geçer (FillHub'daki gibi); sistem tercihi seçim kutusundan seçilir
    $('themeToggle').addEventListener('click', async () => {
        const next = CaptureTheme.isDark() ? 'light' : 'dark';
        await CaptureTheme.set(next);
        flashStatus();
    });

    // Tema başka bir sayfadan (popup) değişirse seçim kutusu ve düğme etiketi de güncellenir
    CaptureTheme.onChange((preference, dark) => {
        $('theme').value = preference;
        $('themeToggle').setAttribute('aria-label', CaptureI18n.t(dark ? 'switchToLight' : 'switchToDark'));
    });
    window.addEventListener('hashchange', showSection);
    showSection();
})();
