// Düzenleyici: yakalanan görüntüye işaret koyar, seçer, taşır, kırpar, iyileştirir, döndürür, boyutlandırır;
// kopyalar ve dışa aktarır. Taban görüntüyü değiştiren her işlem (kırpma, iyileştirme, döndürme, boyutlandırma)
// önce snapshot alır; geri alma taban görüntüyü de geri getirir.
const MODE_KEYS = { visible: 'modeVisible', full: 'modeFull', region: 'modeRegion', element: 'modeElement', import: 'modeImport' };
// Araç adları ve kısayol harfleri: düğme ipuçları çeviriden ve harften üretilir
const TOOL_NAMES = {
    select: ['toolSelect', 'V'], rect: ['toolRect', 'R'], ellipse: ['toolEllipse', 'E'], arrow: ['toolArrow', 'A'],
    pen: ['toolPen', 'P'], text: ['toolText', 'T'], number: ['toolNumber', 'N'], highlight: ['toolHighlight', 'H'],
    blur: ['toolBlur', 'B'], heal: ['toolHeal', 'J'], fill: ['toolFill', 'F'], crop: ['toolCrop', 'C']
};
const TOOL_KEYS = Object.fromEntries(Object.entries(TOOL_NAMES).map(([tool, [, letter]]) => [letter.toLowerCase(), tool]));
const SHAPE_TOOLS = ['rect', 'ellipse', 'arrow', 'blur', 'highlight'];
// Kalemde bundan yakın noktalar atlanır (görüntü pikseli)
const PEN_STEP = 2;
const HEAL_PREVIEW = 'rgba(247, 74, 135, 0.4)';
const FORMATS = { png: { mime: 'image/png', ext: 'png' }, jpeg: { mime: 'image/jpeg', ext: 'jpg' }, webp: { mime: 'image/webp', ext: 'webp' }, pdf: { mime: 'application/pdf', ext: 'pdf' } };
const HISTORY_LIMIT = 50;
// Geri almada tutulan taban görüntülerin toplam pikseli (piksel başına 4 bayt, yaklaşık 400 MB)
const HISTORY_PIXELS = 100000000;
// Tutamaç ve kenar yakalama toleransı ekrandaki piksel cinsinden; görüntü ölçeğine çevrilir
const HIT_CSS_PIXELS = 8;
// WebP kodlayıcısının kenar sınırı
const WEBP_MAX = 16383;
// Açılan görselin en büyük eni (tuval sınırı)
const IMAGE_MAX = 32000;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_STEP = 1.25;
// Otomatik kayıt son değişiklikten bu kadar sonra yazılır
const SAVE_DELAY_MS = 600;

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const textInput = document.getElementById('textInput');
const stage = document.getElementById('stage');
const toolButtons = document.querySelectorAll('[data-tool]');
const colorButtons = document.querySelectorAll('[data-color]');
const sizeButtons = document.querySelectorAll('[data-size]');
const customColor = document.getElementById('customColor');
const resizeDialog = document.getElementById('resizeDialog');
const resizeWidth = document.getElementById('resizeWidth');
const resizeHeight = document.getElementById('resizeHeight');
const zoomButton = document.getElementById('zoom');
const revertButton = document.getElementById('revert');
// Taban ve işaretlerin önbelleği: fare hareketindeki önizlemeler yalnız üst katmanı çizer (uzun görüntülerde akıcılık)
const scene = document.createElement('canvas');
const sceneCtx = scene.getContext('2d');

const state = {
    tool: 'rect', color: CaptureSettings.DEFAULTS.editorColor, size: CaptureSettings.DEFAULTS.editorSize,
    base: null, items: [], selected: -1,
    drawing: null, cropRect: null, fillRect: null, hover: null,
    past: [], future: [], id: null, mode: '', host: '', address: '', title: '', createdAt: 0,
    // version her değişiklikte artar (otomatik kayıt bununla izlenir); original yakalamanın özgün görüntüsüdür
    version: 0, original: null, editing: -1, zoom: null,
    // Yakalama sırasında bulunan hassas bilgilerin yerleri (bulanık öğe biçiminde); review: denetim açıkken seçili olanlar
    findings: [], originalFindings: [], review: null, focused: null
};
let textAnchor = null;
let settings = {};

// Düğme ipuçları: çeviri adı ve kısayol harfi (örn. "Dikdörtgen (R)")
function setToolTitles() {
    for (const [tool, [key, letter]] of Object.entries(TOOL_NAMES)) {
        document.querySelector(`[data-tool="${tool}"]`).title = `${CaptureI18n.t(key)} (${letter})`;
    }
    document.getElementById('eyedropper').title = `${CaptureI18n.t('eyedropper')} (I)`;
    document.querySelectorAll('[data-frame]').forEach((button, i) => {
        if (button.dataset.frame === 'none') button.textContent = CaptureI18n.t('frameNone');
        else button.setAttribute('aria-label', `${CaptureI18n.t('frameBackground')} ${i}`);
    });
    document.getElementById('rotate').title = CaptureI18n.t('rotate');
    document.getElementById('resize').title = CaptureI18n.t('resize');
    document.getElementById('undo').title = `${CaptureI18n.t('undo')} (Ctrl+Z)`;
    document.getElementById('redo').title = `${CaptureI18n.t('redo')} (Ctrl+Shift+Z)`;
    document.getElementById('download').title = `${CaptureI18n.t('download')} (Ctrl+S)`;
    for (const button of sizeButtons) button.title = `${CaptureI18n.t('sizeLabel')}: ${button.textContent}`;
}

function setStatus(text) {
    document.getElementById('status').textContent = text;
}

function markActive(buttons, active, activeClass = 'chip-active', idleClass = 'chip') {
    for (const button of buttons) {
        const on = button === active;
        button.setAttribute('aria-pressed', String(on));
        button.classList.toggle(activeClass, on);
        button.classList.toggle(idleClass, !on);
    }
}

// Taban görüntü değişince (kırpma, döndürme, boyutlandırma) bilgi satırındaki boyut da güncellenir
function setBase(bitmap) {
    state.base = bitmap;
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    if (state.zoom !== null) canvas.style.width = `${Math.round(canvas.width * state.zoom)}px`;
    const info = document.getElementById('info');
    info.textContent = [CaptureI18n.t(MODE_KEYS[state.mode] || 'captureTitle'), state.host, CaptureGeometry.dimensions(canvas.width, canvas.height)].filter(Boolean).join(' · ');
}

// Geri alma kaydı: öğeler, bulgular ve taban görüntü
function historyEntry() {
    return { items: structuredClone(state.items), findings: state.findings, base: state.base };
}

// Her değişiklikten önce çağrılır: geri alma yığınına o anki durum eklenir
function snapshot() {
    state.past.push(historyEntry());
    state.past = CaptureTools.trimHistory(state.past, HISTORY_LIMIT, HISTORY_PIXELS);
    state.future = [];
    state.version++;
    updateHistoryButtons();
}

function restoreEntry(entry) {
    state.items = entry.items;
    state.findings = entry.findings;
    endReview();
    if (entry.base !== state.base) setBase(entry.base);
    state.selected = -1;
    render();
    updateHistoryButtons();
}

function undo() {
    if (state.past.length === 0) return;
    state.version++;
    state.future.push(historyEntry());
    restoreEntry(state.past.pop());
}

function redo() {
    if (state.future.length === 0) return;
    state.version++;
    state.past.push(historyEntry());
    restoreEntry(state.future.pop());
}

function updateHistoryButtons() {
    document.getElementById('undo').disabled = state.past.length === 0;
    document.getElementById('redo').disabled = state.future.length === 0;
}

// Görüntünün kendisi ve öğeler; seçim çerçevesi ve tutamaçlar dışarıda bırakılır. skip: düzenlenmekte olan metin.
function drawScene(target, items, skip = -1) {
    target.drawImage(state.base, 0, 0);
    items.forEach((item, i) => {
        if (i !== skip) CaptureTools.paintItem(target, item);
    });
}

// Tam çizim: önbellek yeniden kurulur. Öğe ya da taban değişince çağrılır.
function render(preview) {
    if (scene.width !== canvas.width || scene.height !== canvas.height) {
        scene.width = canvas.width;
        scene.height = canvas.height;
    } else {
        sceneCtx.clearRect(0, 0, scene.width, scene.height);
    }
    drawScene(sceneCtx, state.items, state.editing);
    renderOverlay(preview);
    showFindings();
    revertButton.hidden = !state.original || (state.items.length === 0 && state.base === state.original);
    updateZoomLabel();
    if (state.version !== savedVersion) scheduleSave();
}

// Üst katman: önbellekteki sahne + önizleme, seçim, kırpma/doldurma alanı, iyileştirme izi ve fırça imleci
function renderOverlay(preview) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(scene, 0, 0);
    if (preview) CaptureTools.paintItem(ctx, preview);
    const selected = state.items[state.selected];
    if (selected && !preview) {
        CaptureTools.paintSelection(ctx, selected, CaptureGeometry.handlesOf(selected), CaptureGeometry.itemBounds(selected));
    }
    if (state.review) paintReview();
    if (state.tool === 'crop' && state.cropRect) paintCrop();
    if (state.tool === 'fill' && state.fillRect) paintFillRect();
    if (state.drawing && state.drawing.mode === 'heal') {
        // İz opak çizilir, burada yarı saydam basılır: kendi üstüne binen yerler koyulaşmaz
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.drawImage(state.drawing.preview, 0, 0);
        ctx.restore();
    }
    if (state.tool === 'heal' && state.hover) paintBrush(state.hover);
}

// İçeriğe duyarlı doldurma seçimi: doldurulacak alan yarı saydam pembe
function paintFillRect() {
    const r = state.fillRect;
    ctx.save();
    ctx.fillStyle = HEAL_PREVIEW;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.strokeStyle = '#f74a87';
    ctx.lineWidth = Math.max(2, Math.round(canvas.width / 600));
    ctx.strokeRect(r.x, r.y, r.width, r.height);
    ctx.restore();
}

// Denetim: pikselleşecek bulgular dolu pembe, çıkarılanlar kesik gri çerçevelidir
function paintReview() {
    ctx.save();
    ctx.lineWidth = Math.max(2, Math.round(canvas.width / 700));
    for (const finding of CaptureTools.uncovered(state.findings, state.items)) {
        const b = CaptureGeometry.itemBounds(finding);
        const on = state.review.has(finding);
        ctx.setLineDash(on ? [] : [6, 4]);
        ctx.strokeStyle = on ? '#f74a87' : '#71717a';
        ctx.fillStyle = HEAL_PREVIEW;
        if (on) ctx.fillRect(b.x, b.y, b.width, b.height);
        ctx.strokeRect(b.x, b.y, b.width, b.height);
        if (finding !== state.focused) continue;
        ctx.setLineDash([]);
        ctx.strokeRect(b.x - ctx.lineWidth * 2, b.y - ctx.lineWidth * 2, b.width + ctx.lineWidth * 4, b.height + ctx.lineWidth * 4);
    }
    ctx.restore();
}

// Bulunan, henüz örtülmemiş bilgi varsa düğme sayısıyla görünür
function showFindings() {
    const open = CaptureTools.uncovered(state.findings, state.items);
    const button = document.getElementById('findPrivate');
    button.hidden = open.length === 0 || Boolean(state.review);
    button.textContent = CaptureI18n.t('findPrivate', { n: open.length });
    document.getElementById('reviewGroup').hidden = !state.review;
    if (state.review) document.getElementById('reviewApply').textContent = CaptureI18n.t('pixelateSelected', { n: state.review.size });
}

function startReview() {
    setTool('select');
    state.selected = -1;
    state.review = new Set(CaptureTools.uncovered(state.findings, state.items));
    listFindings();
    render();
    setStatus(CaptureI18n.t('findHint'));
}

function endReview() {
    if (!state.review) return;
    state.review = null;
    state.focused = null;
    document.getElementById('reviewList').replaceChildren();
    setStatus('');
}

// Klavye ve ekran okuyucu için: her bulgunun onay kutusu. Odaklanan bulgu görünüme kaydırılır.
const KIND_KEYS = { email: 'kindEmail', phone: 'kindPhone', card: 'kindCard' };
function listFindings() {
    const rows = [...state.review].map((finding, i) => {
        const label = document.createElement('label');
        label.className = 'review-item';
        const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
        box.addEventListener('change', () => setFinding(finding, box.checked));
        box.addEventListener('focus', () => {
            const scale = currentScale();
            const b = CaptureGeometry.itemBounds(finding);
            stage.scrollTo({ left: b.x * scale - stage.clientWidth / 2, top: b.y * scale - stage.clientHeight / 2 });
            state.focused = finding;
            renderOverlay();
        });
        label.append(box, ` ${CaptureI18n.t(KIND_KEYS[finding.kind] || 'kindEmail')} ${i + 1}`);
        label.finding = finding;
        return label;
    });
    document.getElementById('reviewList').replaceChildren(...rows);
}

function setFinding(finding, on) {
    if (on) state.review.add(finding);
    else state.review.delete(finding);
    for (const row of document.getElementById('reviewList').children) if (row.finding === finding) row.firstChild.checked = on;
    render();
}

// Noktadaki bulguyu listeye ekler ya da çıkarır
function toggleFinding(point) {
    const open = CaptureTools.uncovered(state.findings, state.items);
    const finding = open[CaptureGeometry.hitItem(open, point, hitTolerance())];
    if (finding) setFinding(finding, !state.review.has(finding));
}

function applyReview() {
    const chosen = [...state.review];
    endReview();
    if (chosen.length) {
        snapshot();
        state.items.push(...chosen.map((finding) => ({ ...finding, color: state.color, size: 'l', ref: canvas.width })));
    }
    render();
    if (chosen.length) setStatus(CaptureI18n.t('pixelated', { n: chosen.length }));
}

// İyileştirme fırçasının imleci: fırça boyutunda çember (gerçek imleç gizlidir)
function paintBrush(point) {
    ctx.save();
    ctx.lineWidth = Math.max(1.5, canvas.width / 900);
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(point.x, point.y, CaptureTools.brushFor(canvas.width, state.size), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#18181b';
    ctx.stroke();
    ctx.restore();
}

function paintCrop() {
    const c = state.cropRect;
    if (c.width < 1 || c.height < 1) return;
    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 11, 0.55)';
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.rect(c.x, c.y, c.width, c.height);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#f74a87';
    ctx.lineWidth = Math.max(2, Math.round(canvas.width / 600));
    ctx.strokeRect(c.x, c.y, c.width, c.height);
    ctx.restore();
}

// Çıktının yerleşimi: açıksa altta adres ve tarih şeridi, çevresinde paylaşım çerçevesi. Tuval sınırını aşan uzun
// görüntüde frame null kalır ve çerçeve eklenmez.
function outputPlan() {
    const time = new Date(state.createdAt).toLocaleString(document.documentElement.lang || undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const measure = (text, font) => {
        ctx.save();
        ctx.font = font;
        const { width } = ctx.measureText(text);
        ctx.restore();
        return width;
    };
    const stamp = settings.stamp ? CaptureTools.stampLayout(measure, canvas.width, state.address, time) : null;
    const size = { width: canvas.width, height: canvas.height + (stamp ? stamp.height : 0) };
    const frame = settings.frame === 'none' ? null : CaptureTools.frameLayout(size.width, size.height, settings.framePadding);
    return { stamp, size, frame, width: (frame || size).width, height: (frame || size).height };
}

// image: işaretleriyle birlikte görüntü. scale 1'den küçükse önizlemedir.
function paintOutput(target, plan, image, scale = 1) {
    const draw = () => {
        target.drawImage(image, 0, 0);
        if (plan.stamp) CaptureTools.paintStamp(target, canvas.width, canvas.height, plan.stamp);
    };
    target.save();
    target.scale(scale, scale);
    if (plan.frame) CaptureTools.paintFrame(target, plan.size, plan.frame, settings.frame, draw, scale);
    else draw();
    target.restore();
}

// Kopyalanan ve indirilen görüntü
function exportCanvas() {
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    drawScene(flat.getContext('2d'), state.items);
    const plan = outputPlan();
    if (!plan.stamp && !plan.frame) return flat;
    const out = document.createElement('canvas');
    out.width = plan.width;
    out.height = plan.height;
    paintOutput(out.getContext('2d'), plan, flat);
    return out;
}

function toImagePoint(event) {
    const box = canvas.getBoundingClientRect();
    return {
        x: Math.min(canvas.width, Math.max(0, ((event.clientX - box.left) * canvas.width) / box.width)),
        y: Math.min(canvas.height, Math.max(0, ((event.clientY - box.top) * canvas.height) / box.height))
    };
}

function hitTolerance() {
    return (HIT_CSS_PIXELS * canvas.width) / canvas.getBoundingClientRect().width;
}

function setTool(tool) {
    endReview();
    state.tool = tool;
    state.cropRect = null;
    state.fillRect = null;
    state.hover = null;
    if (tool !== 'select') state.selected = -1;
    stage.dataset.activeTool = tool;
    markActive(toolButtons, document.querySelector(`[data-tool="${tool}"]`), 'chip-active', 'chip');
    document.getElementById('cropGroup').hidden = tool !== 'crop';
    render();
}

function selectedItem() {
    return state.items[state.selected];
}

// Hazır renklerden biri değilse özel renk alanı etkin görünür
function showColor(color) {
    let preset = false;
    for (const button of colorButtons) {
        const on = button.dataset.color.toLowerCase() === color.toLowerCase();
        preset = preset || on;
        button.setAttribute('aria-pressed', String(on));
    }
    customColor.parentElement.classList.toggle('active', !preset);
    customColor.value = color;
}

function showSize(size) {
    markActive(sizeButtons, document.querySelector(`[data-size="${size}"]`));
}

// Renk ve boyut seçili öğeye de uygulanır; seçim yoksa yalnız sonraki öğeler için geçerlidir. Son seçim hatırlanır.
function chooseColor(color) {
    state.color = color;
    showColor(color);
    applyToSelection({ color });
    chrome.storage.local.set({ editorColor: color });
}

function chooseSize(size) {
    state.size = size;
    showSize(size);
    applyToSelection({ size });
    chrome.storage.local.set({ editorSize: size });
}

// Numara yarıçapı ve metin boyutu öğede saklanır; boyut değişince bunlar da yeniden hesaplanır
function applyToSelection(change) {
    const item = selectedItem();
    if (!item) return;
    snapshot();
    Object.assign(item, change);
    if (change.size && item.type === 'number') item.r = CaptureTools.radiusFor(canvas.width, item.size);
    if (change.size && item.type === 'text') {
        item.px = CaptureTools.fontFor(canvas.width, item.size);
        Object.assign(item, CaptureTools.measureText(ctx, item.text, item.px));
    }
    render();
}

// Metin girişi: yeni metin için tıklanan noktada, var olan metin (index) için onun yerinde, renginde ve boyutunda açılır.
// Düzenlenen metin tuvalden gizlenir; giriş onun yerini alır.
function openTextInput(point, index = -1) {
    const item = state.items[index];
    state.editing = item ? index : -1;
    textAnchor = item ? { x: item.x1, y: item.y1 } : point;
    const scale = canvas.getBoundingClientRect().width / canvas.width;
    const px = item ? item.px : CaptureTools.fontFor(canvas.width, state.size);
    const color = item ? item.color : state.color;
    textInput.value = item ? item.text : '';
    Object.assign(textInput.style, {
        left: `${textAnchor.x * scale}px`,
        top: `${textAnchor.y * scale}px`,
        fontSize: `${px * scale}px`,
        color,
        borderColor: color
    });
    textInput.hidden = false;
    fitTextInput();
    textInput.focus();
    if (item) render();
}

// Giriş, içeriği kadar geniş ve satır sayısı kadar yüksek olur
function fitTextInput() {
    textInput.style.width = '0px';
    textInput.style.height = '0px';
    textInput.style.width = `${Math.max(120, textInput.scrollWidth + 12)}px`;
    textInput.style.height = `${textInput.scrollHeight}px`;
}

// Enter ve blur aynı işlemi çağırabilir; görünürlük denetimi metnin iki kez eklenmesini önler.
// Var olan metin boşaltılırsa silinir.
function closeTextInput(commit) {
    if (textInput.hidden) return;
    const text = textInput.value.trim();
    const index = state.editing;
    const item = state.items[index];
    textInput.hidden = true;
    state.editing = -1;
    if (item) {
        if (commit && text !== item.text) {
            snapshot();
            if (text) Object.assign(item, { text }, CaptureTools.measureText(ctx, text, item.px));
            else state.items.splice(index, 1);
        }
        return render();
    }
    if (!commit || !text) return;
    const px = CaptureTools.fontFor(canvas.width, state.size);
    const { w, h } = CaptureTools.measureText(ctx, text, px);
    snapshot();
    state.items.push({ type: 'text', color: state.color, size: state.size, x1: textAnchor.x, y1: textAnchor.y, text, px, w, h });
    render();
}

// Yakınlaştırma: null = görüntüyü sahneye sığdır; sayı = görüntü pikseli başına CSS pikseli.
// anchor verilirse (tekerlek) imlecin altındaki nokta yerinde kalır.
function currentScale() {
    return canvas.getBoundingClientRect().width / canvas.width;
}

function applyZoom(zoom, anchor) {
    closeTextInput(true);
    const before = canvas.getBoundingClientRect();
    state.zoom = zoom === null ? null : Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
    stage.classList.toggle('actual', state.zoom !== null);
    canvas.style.width = state.zoom === null ? '' : `${Math.round(canvas.width * state.zoom)}px`;
    updateZoomLabel();
    if (anchor && before.width) {
        const fx = (anchor.clientX - before.left) / before.width;
        const fy = (anchor.clientY - before.top) / before.height;
        const after = canvas.getBoundingClientRect();
        stage.scrollLeft += after.left + fx * after.width - anchor.clientX;
        window.scrollBy(0, after.top + fy * after.height - anchor.clientY);
    }
}

function zoomBy(factor, anchor) {
    applyZoom((state.zoom === null ? currentScale() : state.zoom) * factor, anchor);
}

function updateZoomLabel() {
    if (!canvas.width) return;
    zoomButton.textContent = `${Math.round(currentScale() * 100)}%`;
    zoomButton.setAttribute('aria-pressed', String(state.zoom !== null));
}

// Otomatik kayıt: işaretler ve (değiştiyse) taban görüntü IndexedDB'ye yazılır; özgün görüntü hep korunur.
// Hiç düzenleme kalmadıysa (ör. Orijinale dön) kayıt silinir.
let saveTimer = null;
let saving = null;
let savedVersion = 0;
// Aynı taban görüntü için PNG bir kez üretilir (uzun görüntüde pahalıdır)
const baseBlobs = new WeakMap();

function baseBlob(bitmap) {
    if (!baseBlobs.has(bitmap)) {
        const out = new OffscreenCanvas(bitmap.width, bitmap.height);
        out.getContext('2d').drawImage(bitmap, 0, 0);
        baseBlobs.set(bitmap, out.convertToBlob({ type: 'image/png' }));
    }
    return baseBlobs.get(bitmap);
}

function scheduleSave() {
    if (!state.id) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveEdits, SAVE_DELAY_MS);
}

async function saveEdits() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const version = state.version;
    const items = structuredClone(state.items);
    const { base, findings } = state;
    saving = (async () => {
        if (items.length === 0 && base === state.original) await CaptureStore.clearEdits(state.id);
        else {
            const saved = await CaptureStore.saveEdits(state.id, { items, findings, base: base === state.original ? null : await baseBlob(base) },
                await CaptureStore.makeThumb(scene));
            if (!saved) setStatus(CaptureI18n.t('notFound'));
        }
        savedVersion = version;
    })();
    try {
        await saving;
    } catch (error) {
        setStatus(CaptureI18n.t('saveFailed', { error: CaptureI18n.t(error.message) }));
    } finally {
        saving = null;
    }
}

// Orijinale dön: işaretler ve taban değişiklikleri kaldırılır; geri alınabilir
function revertToOriginal() {
    if (!state.original || !confirm(CaptureI18n.t('revertConfirm'))) return;
    closeTextInput(false);
    snapshot();
    state.items = [];
    state.selected = -1;
    setBase(state.original);
    state.findings = state.originalFindings;
    endReview();
    render();
}

// İyileştirme maskesine iki nokta arasında fırça izi basılır; önizleme tuvaline de aynı iz çizilir
function stampHeal(drawing, from, to) {
    const r = drawing.radius;
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (r / 3)));
    const { mask } = drawing;
    const W = canvas.width;
    const H = canvas.height;
    for (let s = 0; s <= steps; s++) {
        const cx = from.x + ((to.x - from.x) * s) / steps;
        const cy = from.y + ((to.y - from.y) * s) / steps;
        for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
            for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
                if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) mask[y * W + x] = 1;
            }
        }
    }
    const p = drawing.preview.getContext('2d');
    p.strokeStyle = 'rgb(247, 74, 135)';
    p.lineWidth = r * 2;
    p.lineCap = 'round';
    p.lineJoin = 'round';
    p.beginPath();
    p.moveTo(from.x, from.y);
    p.lineTo(to.x, to.y);
    p.stroke();
}

// Maskelenen alan çevresinden yeniden üretilir ve yeni taban görüntü olur; işaretler etkilenmez
async function applyHeal(mask) {
    const work = document.createElement('canvas');
    work.width = canvas.width;
    work.height = canvas.height;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    wctx.drawImage(state.base, 0, 0);
    const image = wctx.getImageData(0, 0, work.width, work.height);
    try {
        if (CaptureHeal.inpaint(image, mask) === 0) return render();
    } catch (error) {
        setStatus(CaptureI18n.t(error.message === 'healTooLarge' ? 'healTooLarge' : 'imageFailed'));
        return render();
    }
    wctx.putImageData(image, 0, 0);
    const healed = await createImageBitmap(work);
    snapshot();
    setBase(healed);
    render();
}

function rectMask(rect) {
    const W = canvas.width;
    const mask = new Uint8Array(W * canvas.height);
    for (let y = Math.round(rect.y); y < Math.round(rect.y + rect.height); y++) {
        mask.fill(1, y * W + Math.round(rect.x), y * W + Math.round(rect.x + rect.width));
    }
    return mask;
}

function endDrawing() {
    const drawing = state.drawing;
    state.drawing = null;
    if (!drawing) return;
    if (drawing.mode === 'heal') return applyHeal(drawing.mask);
    if (drawing.mode === 'fill') {
        const r = state.fillRect;
        state.fillRect = null;
        if (r && r.width >= 2 && r.height >= 2) return applyHeal(rectMask(r));
        return render();
    }
    if (drawing.mode === 'pen') {
        snapshot();
        state.items.push(drawing.item);
        return render();
    }
    if (drawing.mode === 'create') {
        const item = drawing.item;
        // Yanlışlıkla tıklamada çok küçük işaret oluşmasın
        const minLength = Math.max(6, canvas.width / 200);
        if (Math.hypot(item.x2 - item.x1, item.y2 - item.y1) < minLength) return render();
        snapshot();
        state.items.push(item);
    }
    if (drawing.mode === 'crop') {
        const c = state.cropRect;
        if (c && (c.width < 1 || c.height < 1)) state.cropRect = null;
    }
    render();
}

function onPointerDown(event) {
    if (event.button !== 0 || !state.base) return;
    const point = toImagePoint(event);
    if (state.review) return toggleFinding(point);
    const tolerance = hitTolerance();
    canvas.setPointerCapture(event.pointerId);

    if (state.tool === 'select') {
        const selected = selectedItem();
        const handle = selected && CaptureGeometry.handlesOf(selected)
            .find((h) => Math.hypot(h.x - point.x, h.y - point.y) <= tolerance * 1.5);
        if (handle) {
            state.drawing = { mode: 'handle', index: state.selected, key: handle.key, snapshotted: false };
            return;
        }
        const index = CaptureGeometry.hitItem(state.items, point, tolerance);
        state.selected = index;
        if (index >= 0) state.drawing = { mode: 'move', index, last: point, snapshotted: false };
        return render();
    }
    if (state.tool === 'text') {
        // Açık bir metin varsa önce eklenir; var olan metnin üstüne tıklanırsa o düzenlenir, yoksa yeni giriş açılır
        closeTextInput(true);
        const index = CaptureGeometry.hitItem(state.items, point, tolerance);
        return openTextInput(point, state.items[index] && state.items[index].type === 'text' ? index : -1);
    }
    if (state.tool === 'number') {
        snapshot();
        state.items.push({
            type: 'number', color: state.color, size: state.size, x1: point.x, y1: point.y,
            r: CaptureTools.radiusFor(canvas.width, state.size), n: CaptureGeometry.nextNumber(state.items)
        });
        return render();
    }
    if (state.tool === 'crop') {
        state.cropRect = { x: point.x, y: point.y, width: 0, height: 0 };
        state.drawing = { mode: 'crop', start: point };
        return;
    }
    if (state.tool === 'fill') {
        state.fillRect = { x: point.x, y: point.y, width: 0, height: 0 };
        state.drawing = { mode: 'fill', start: point };
        return;
    }
    if (state.tool === 'pen') {
        state.drawing = { mode: 'pen', item: { type: 'pen', color: state.color, size: state.size, ref: canvas.width, points: [point] } };
        return renderOverlay(state.drawing.item);
    }
    if (state.tool === 'heal') {
        const preview = document.createElement('canvas');
        preview.width = canvas.width;
        preview.height = canvas.height;
        state.drawing = {
            mode: 'heal', last: point, radius: CaptureTools.brushFor(canvas.width, state.size),
            mask: new Uint8Array(canvas.width * canvas.height), preview
        };
        stampHeal(state.drawing, point, point);
        return renderOverlay();
    }
    if (SHAPE_TOOLS.includes(state.tool)) {
        state.drawing = {
            mode: 'create',
            item: { type: state.tool, color: state.color, size: state.size, ref: canvas.width, x1: point.x, y1: point.y, x2: point.x, y2: point.y }
        };
    }
}

function onPointerMove(event) {
    const drawing = state.drawing;
    const point = toImagePoint(event);
    if (state.tool === 'heal') state.hover = point;
    if (!drawing) {
        if (state.tool === 'heal') renderOverlay();
        return;
    }
    if (drawing.mode === 'create') {
        let { x, y } = point;
        // Shift ile elips tam daire olur
        if (drawing.item.type === 'ellipse' && event.shiftKey) {
            const d = Math.max(Math.abs(x - drawing.item.x1), Math.abs(y - drawing.item.y1));
            x = drawing.item.x1 + Math.sign(x - drawing.item.x1 || 1) * d;
            y = drawing.item.y1 + Math.sign(y - drawing.item.y1 || 1) * d;
        }
        Object.assign(drawing.item, { x2: x, y2: y });
        return renderOverlay(drawing.item);
    }
    if (drawing.mode === 'pen') {
        const last = drawing.item.points.at(-1);
        if (Math.hypot(point.x - last.x, point.y - last.y) >= PEN_STEP) drawing.item.points.push(point);
        return renderOverlay(drawing.item);
    }
    if (drawing.mode === 'heal') {
        stampHeal(drawing, drawing.last, point);
        drawing.last = point;
        return renderOverlay();
    }
    if (drawing.mode === 'fill') {
        const rect = CaptureGeometry.normalizeRect(drawing.start.x, drawing.start.y, point.x, point.y);
        state.fillRect = CaptureGeometry.clampRect(rect, canvas.width, canvas.height);
        return renderOverlay();
    }
    if (drawing.mode === 'move') {
        if (!drawing.snapshotted) {
            snapshot();
            drawing.snapshotted = true;
        }
        const dx = point.x - drawing.last.x;
        const dy = point.y - drawing.last.y;
        state.items[drawing.index] = CaptureGeometry.translateItem(state.items[drawing.index], dx, dy);
        drawing.last = point;
        return render();
    }
    if (drawing.mode === 'handle') {
        if (!drawing.snapshotted) {
            snapshot();
            drawing.snapshotted = true;
        }
        state.items[drawing.index] = CaptureGeometry.moveHandle(state.items[drawing.index], drawing.key, point);
        return render();
    }
    if (drawing.mode === 'crop') {
        const rect = CaptureGeometry.normalizeRect(drawing.start.x, drawing.start.y, point.x, point.y);
        state.cropRect = CaptureGeometry.clampRect(rect, canvas.width, canvas.height);
        renderOverlay();
    }
}

async function applyCrop() {
    const c = state.cropRect;
    if (!c || c.width < 4 || c.height < 4) return setStatus(CaptureI18n.t('cropTooSmall'));
    const rect = { x: Math.round(c.x), y: Math.round(c.y), width: Math.round(c.width), height: Math.round(c.height) };
    const out = document.createElement('canvas');
    out.width = rect.width;
    out.height = rect.height;
    out.getContext('2d').drawImage(state.base, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    const cropped = await createImageBitmap(out);
    snapshot();
    state.items = state.items.map((item) => CaptureGeometry.translateItem(item, -rect.x, -rect.y));
    state.findings = state.findings.map((item) => CaptureGeometry.translateItem(item, -rect.x, -rect.y)).filter((item) => {
        const b = CaptureGeometry.itemBounds(item);
        return b.x < rect.width && b.y < rect.height && b.x + b.width > 0 && b.y + b.height > 0;
    });
    setBase(cropped);
    state.cropRect = null;
    setTool('select');
    setStatus(CaptureI18n.t('cropped'));
}

// 90° saat yönünde: taban görüntü ve tüm işaretler döner
async function rotate() {
    if (!state.base) return;
    const out = document.createElement('canvas');
    out.width = canvas.height;
    out.height = canvas.width;
    const octx = out.getContext('2d');
    octx.translate(out.width, 0);
    octx.rotate(Math.PI / 2);
    octx.drawImage(state.base, 0, 0);
    const rotated = await createImageBitmap(out);
    snapshot();
    state.items = state.items.map((item) => CaptureGeometry.rotateItem(item, canvas.height));
    state.findings = state.findings.map((item) => CaptureGeometry.rotateItem(item, canvas.height));
    endReview();
    state.selected = -1;
    setBase(rotated);
    render();
}

// Oran korunarak küçültülür; işaretlerin konumu ve saklanan ölçüleri aynı oranda ölçeklenir
async function resizeTo(width) {
    const k = width / canvas.width;
    const out = document.createElement('canvas');
    out.width = Math.round(width);
    out.height = Math.max(1, Math.round(canvas.height * k));
    const octx = out.getContext('2d');
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(state.base, 0, 0, out.width, out.height);
    const resized = await createImageBitmap(out);
    snapshot();
    state.items = state.items.map((item) => CaptureGeometry.scaleItem(item, k));
    state.findings = state.findings.map((item) => CaptureGeometry.scaleItem(item, k));
    endReview();
    state.selected = -1;
    setBase(resized);
    render();
}

function openResize() {
    if (!state.base) return;
    for (const [input, value] of [[resizeWidth, canvas.width], [resizeHeight, canvas.height]]) {
        input.max = String(value);
        input.value = String(value);
    }
    resizeDialog.returnValue = '';
    resizeDialog.showModal();
}

// Damlalık: Chrome'un yerleşik renk seçicisi; kullanıcı Esc ile vazgeçerse sessizce kapanır
async function pickColor() {
    if (!('EyeDropper' in window)) return;
    try {
        const { sRGBHex } = await new EyeDropper().open();
        chooseColor(sRGBHex.toLowerCase());
    } catch {
        // Vazgeçildi
    }
}

function cancelCrop() {
    state.cropRect = null;
    render();
}

function deleteSelected() {
    if (state.selected < 0) return;
    snapshot();
    state.items.splice(state.selected, 1);
    state.selected = -1;
    render();
}

function nudgeSelected(dx, dy) {
    const item = selectedItem();
    if (!item) return;
    snapshot();
    state.items[state.selected] = CaptureGeometry.translateItem(item, dx, dy);
    render();
}

function toBlob(format, source) {
    return new Promise((resolve, reject) => {
        source.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error(CaptureI18n.t('imageFailed')))),
            format.mime,
            settings.quality
        );
    });
}

// Satırın bölme maliyetini veren işlev (CapturePdf.rowCost); pikseller öbek öbek okunur
function rowCostReader(source) {
    const ROWS = 256;
    const { width } = source;
    const sctx = source.getContext('2d');
    let from = 0;
    let pixels = null;
    return (y) => {
        if (!pixels || y - 1 < from || y >= from + ROWS) {
            from = Math.max(0, y - ROWS + 1);
            pixels = new Uint32Array(sctx.getImageData(0, from, width, ROWS).data.buffer);
        }
        return CapturePdf.rowCost(pixels, width, y - from);
    };
}

// Uzun görüntü A4 sayfalara bölünür; her sayfa ayarlardaki kalitede JPEG'dir
async function toPdf(source) {
    const page = document.createElement('canvas');
    page.width = source.width;
    const pages = [];
    for (const { y, height } of CapturePdf.planPages(source.width, source.height, rowCostReader(source))) {
        page.height = height;
        const pctx = page.getContext('2d');
        // JPEG saydamlık taşımaz; saydam yer siyah değil beyaz olur
        pctx.fillStyle = '#ffffff';
        pctx.fillRect(0, 0, page.width, height);
        pctx.drawImage(source, 0, -y);
        const blob = await new Promise((resolve) => page.toBlob(resolve, 'image/jpeg', settings.quality));
        if (!blob) throw new Error(CaptureI18n.t('imageFailed'));
        pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: page.width, height });
    }
    return new Blob([CapturePdf.build(pages)], { type: FORMATS.pdf.mime });
}

async function copy() {
    try {
        const blob = await toBlob(FORMATS.png, exportCanvas());
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setStatus(CaptureI18n.t('copied'));
    } catch (error) {
        setStatus(CaptureI18n.t('copyFailed', { error: error.message }));
    }
}

// İndirme kimliği geçmiş kaydına yazılır; ayarlardaki "Klasörde göster" dosyayı bununla bulur
async function download() {
    const format = FORMATS[document.getElementById('format').value];
    // Çıktı tuvali büyüktür: taban görüntü zaten sığmıyorsa hiç hazırlanmaz; eklenen şerit ayrıca denetlenir
    const tooLarge = ({ width, height }) => format.ext === 'webp' && (width > WEBP_MAX || height > WEBP_MAX);
    const source = tooLarge(canvas) ? canvas : exportCanvas();
    if (tooLarge(source)) return setStatus(CaptureI18n.t('webpTooLarge', { px: WEBP_MAX }));
    const name = CaptureGeometry.fileName(settings.nameTemplate, state.mode || 'capture', new Date(), format.ext,
        { site: state.host, title: state.title });
    const url = URL.createObjectURL(await (format === FORMATS.pdf ? toPdf(source) : toBlob(format, source)));
    try {
        const downloadId = await chrome.downloads.download({ url, filename: name, conflictAction: 'uniquify' });
        await CaptureStore.update(state.id, { downloadId });
        setStatus(CaptureI18n.t('downloaded', { name }));
    } catch (error) {
        setStatus(CaptureI18n.t('downloadFailed', { error: error.message }));
    } finally {
        // İndirme başladıktan sonra Chrome görüntüyü kendi tutar; adres serbest bırakılabilir
        URL.revokeObjectURL(url);
    }
}

const stampButton = document.getElementById('stamp');
function showStamp() {
    stampButton.setAttribute('aria-pressed', String(settings.stamp));
    stampButton.classList.toggle('chip-active', settings.stamp);
    stampButton.classList.toggle('chip', !settings.stamp);
}

// Şerit tuvalde değil yalnız çıktıda yer alır; bu, açılınca durum satırında söylenir
stampButton.addEventListener('click', async () => {
    settings.stamp = !settings.stamp;
    showStamp();
    setStatus(settings.stamp ? CaptureI18n.t('stampHint') : '');
    await chrome.storage.local.set({ stamp: settings.stamp });
});

// Çerçeve penceresi: seçimler hemen saklanır, küçük önizleme çıktının aynısıdır
const frameDialog = document.getElementById('frameDialog');
function showFrame() {
    const on = settings.frame !== 'none';
    const open = document.getElementById('frameOpen');
    open.setAttribute('aria-pressed', String(on));
    open.classList.toggle('chip-active', on);
    open.classList.toggle('chip', !on);
    document.querySelectorAll('[data-frame]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.frame === settings.frame)));
    markActive(document.querySelectorAll('[data-padding]'), document.querySelector(`[data-padding="${settings.framePadding}"]`));
    if (!frameDialog.open) return;
    const plan = outputPlan();
    const preview = document.getElementById('framePreview');
    const k = Math.min(320 / plan.width, 240 / plan.height, 1);
    preview.width = Math.max(1, Math.round(plan.width * k));
    preview.height = Math.max(1, Math.round(plan.height * k));
    const pctx = preview.getContext('2d');
    pctx.imageSmoothingQuality = 'high';
    paintOutput(pctx, plan, scene, k);
    document.getElementById('frameNote').textContent = on && !plan.frame ? CaptureI18n.t('frameTooLarge') : '';
}

async function setFrame(patch) {
    Object.assign(settings, patch);
    showFrame();
    await chrome.storage.local.set(patch);
}

for (const name of CaptureSettings.FRAMES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.frame = name;
    button.className = name === 'none' ? 'chip' : 'swatch';
    if (name !== 'none') button.style.setProperty('--swatch', `linear-gradient(135deg, ${CaptureTools.FRAME_COLORS[name].join(', ')})`);
    button.addEventListener('click', () => setFrame({ frame: name }));
    document.getElementById('frameColors').append(button);
}
document.querySelectorAll('[data-padding]').forEach((button) => button.addEventListener('click', () => setFrame({ framePadding: button.dataset.padding })));
document.getElementById('frameOpen').addEventListener('click', () => {
    if (!state.base) return;
    frameDialog.showModal();
    showFrame();
});
document.getElementById('findPrivate').addEventListener('click', startReview);
document.getElementById('reviewApply').addEventListener('click', applyReview);
document.getElementById('reviewCancel').addEventListener('click', () => {
    endReview();
    render();
});

// Dosyadan, panodan ya da sürükleyerek gelen görsel yeni bir kayıt olur ve düzenleyicide açılır
async function openImage(file) {
    setStatus('');
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) return setStatus(CaptureI18n.t('notImage'));
    const { width, height } = bitmap;
    bitmap.close();
    if (width > IMAGE_MAX || height > CaptureGeometry.maxCanvasHeight(width)) return setStatus(CaptureI18n.t('imageTooLarge'));
    try {
        const title = (file.name || '').replace(/\.[^.]+$/, '');
        const id = await CaptureStore.save(file, { mode: 'import', width, height, truncated: false, url: '', title });
        const url = chrome.runtime.getURL(`editor/editor.html?id=${id}`);
        // Açık bir düzenleme varsa yeni görsel ayrı sekmede açılır
        if (state.base) await chrome.tabs.create({ url });
        else location.replace(url);
    } catch (error) {
        setStatus(CaptureI18n.t('openFailed', { error: error.message }));
    }
}

const imageFile = document.getElementById('imageFile');
document.getElementById('chooseImage').addEventListener('click', () => imageFile.click());
imageFile.addEventListener('change', () => {
    const [file] = imageFile.files;
    // Boşaltılmazsa aynı dosya yeniden seçilince change olayı gelmez
    imageFile.value = '';
    if (file) openImage(file);
});
document.addEventListener('paste', (event) => {
    if (event.target instanceof Element && event.target.matches('input, textarea')) return;
    const file = Array.from(event.clipboardData.files).find((item) => item.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    openImage(file);
});
document.addEventListener('dragover', (event) => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
document.addEventListener('drop', (event) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    openImage(event.dataTransfer.files[0]);
});

canvas.addEventListener('pointerdown', onPointerDown);
// Tuvale basmak odağı gövdeye taşır; metin aracında bu, yeni açılan girişi blur ile hemen kapatırdı
canvas.addEventListener('mousedown', (event) => {
    if (state.tool === 'text') event.preventDefault();
});
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', endDrawing);
canvas.addEventListener('pointercancel', () => {
    state.drawing = null;
    render();
});
canvas.addEventListener('pointerleave', () => {
    state.hover = null;
    if (!state.drawing) renderOverlay();
});

textInput.addEventListener('input', fitTextInput);
// Enter onaylar, Shift+Enter yeni satır açar
textInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        closeTextInput(true);
    } else if (event.key === 'Escape') {
        event.preventDefault();
        closeTextInput(false);
    }
});
textInput.addEventListener('blur', () => closeTextInput(true));

window.addEventListener('keydown', (event) => {
    // Görüntü açılmadan kısayolların işi yoktur
    if (!state.base) return;
    // Yazı alanlarında ve seçim kutusunda harfler araç değiştirmez
    if (event.target === textInput || event.target.matches('input:not(.review-item input), select')) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (mod && key === 'c') {
        // Sayfada seçili yazı yoksa görüntü kopyalanır
        if (!String(window.getSelection())) {
            event.preventDefault();
            copy();
        }
    } else if (mod && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
    } else if (mod && ((key === 'z' && event.shiftKey) || key === 'y')) {
        event.preventDefault();
        redo();
    } else if (mod && key === 's') {
        event.preventDefault();
        download();
    } else if (!mod && TOOL_KEYS[key]) {
        setTool(TOOL_KEYS[key]);
    } else if (!mod && key === 'i') {
        pickColor();
    } else if (!mod && (key === '+' || key === '=')) {
        zoomBy(ZOOM_STEP);
    } else if (!mod && key === '-') {
        zoomBy(1 / ZOOM_STEP);
    } else if (!mod && key === '0') {
        applyZoom(null);
    } else if (!mod && key === '1') {
        applyZoom(1);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelected();
    } else if (event.key === 'Escape') {
        if (state.review) {
            endReview();
            render();
        } else if (state.tool === 'crop') cancelCrop();
        else if (state.selected >= 0) {
            state.selected = -1;
            render();
        }
    } else if (arrows[event.key] && state.selected >= 0) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        nudgeSelected(arrows[event.key][0] * step, arrows[event.key][1] * step);
    }
});

toolButtons.forEach((button) => button.addEventListener('click', () => setTool(button.dataset.tool)));

colorButtons.forEach((button) => button.addEventListener('click', () => chooseColor(button.dataset.color)));
customColor.addEventListener('change', () => chooseColor(customColor.value));
sizeButtons.forEach((button) => button.addEventListener('click', () => chooseSize(button.dataset.size)));

document.getElementById('undo').addEventListener('click', undo);
document.getElementById('redo').addEventListener('click', redo);
document.getElementById('copy').addEventListener('click', copy);
document.getElementById('download').addEventListener('click', download);
document.getElementById('cropApply').addEventListener('click', applyCrop);
document.getElementById('cropCancel').addEventListener('click', cancelCrop);
document.getElementById('rotate').addEventListener('click', rotate);
document.getElementById('resize').addEventListener('click', openResize);
document.getElementById('eyedropper').addEventListener('click', pickColor);
document.getElementById('eyedropper').hidden = !('EyeDropper' in window);
// Oran kilitli: biri değişince diğeri hesaplanır
resizeWidth.addEventListener('input', () => {
    resizeHeight.value = String(Math.max(1, Math.round((Number(resizeWidth.value) * canvas.height) / canvas.width)));
});
resizeHeight.addEventListener('input', () => {
    resizeWidth.value = String(Math.max(1, Math.round((Number(resizeHeight.value) * canvas.width) / canvas.height)));
});
resizeDialog.addEventListener('close', () => {
    const width = Number(resizeWidth.value);
    if (resizeDialog.returnValue === 'apply' && width >= 16 && width <= canvas.width && width !== canvas.width) resizeTo(width);
});
zoomButton.addEventListener('click', () => applyZoom(state.zoom === null ? 1 : null));
revertButton.addEventListener('click', revertToOriginal);
// Ctrl+tekerlek imlecin altındaki noktayı sabit tutarak yakınlaştırır
stage.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, event);
}, { passive: false });
window.addEventListener('resize', updateZoomLabel);
// Seç aracında metne çift tıklamak onu düzenler
canvas.addEventListener('dblclick', (event) => {
    if (state.tool !== 'select') return;
    const index = CaptureGeometry.hitItem(state.items, toImagePoint(event), hitTolerance());
    if (state.items[index] && state.items[index].type === 'text') openTextInput(null, index);
});
// Sekme gizlenince bekleyen kayıt hemen yazılır; kapanırken kayıt sürüyorsa uyarılır
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveTimer) saveEdits();
});
window.addEventListener('beforeunload', (event) => {
    if (!saveTimer && !saving) return;
    if (saveTimer) saveEdits();
    event.preventDefault();
    event.returnValue = '';
});

async function init() {
    await CaptureI18n.load();
    CaptureI18n.apply();
    setToolTitles();
    const { DEFAULTS } = CaptureSettings;
    settings = await chrome.storage.local.get({
        format: DEFAULTS.format, quality: DEFAULTS.quality, nameTemplate: DEFAULTS.nameTemplate,
        editorColor: DEFAULTS.editorColor, editorSize: DEFAULTS.editorSize, stamp: DEFAULTS.stamp,
        frame: DEFAULTS.frame, framePadding: DEFAULTS.framePadding
    });
    document.getElementById('format').value = settings.format in FORMATS ? settings.format : 'png';
    state.color = settings.editorColor;
    state.size = CaptureTools.SIZE_FACTOR[settings.editorSize] ? settings.editorSize : DEFAULTS.editorSize;
    showColor(state.color);
    showSize(state.size);
    showStamp();
    showFrame();

    const query = new URLSearchParams(location.search);
    if (query.has('open')) {
        document.title = `CaptureHub | ${CaptureI18n.t('openImage')}`;
        document.body.classList.add('opening');
        document.getElementById('opener').hidden = false;
        return;
    }
    const id = Number(query.get('id'));
    state.id = id;
    const blob = await CaptureStore.get(id);
    if (!blob) return setStatus(CaptureI18n.t('notFound'));
    const meta = await CaptureStore.getMeta(id);
    state.mode = meta ? meta.mode : '';
    const sourceUrl = meta && meta.url ? meta.url : '';
    state.host = CaptureGeometry.siteName(sourceUrl);
    state.address = CaptureGeometry.stampAddress(sourceUrl);
    state.createdAt = meta ? meta.createdAt : Date.now();
    state.title = meta && meta.title ? meta.title : '';
    document.title = `CaptureHub | ${CaptureI18n.t(MODE_KEYS[state.mode] || 'captureTitle')}`;
    // Kaydedilmiş düzenleme varsa kaldığı yerden açılır; özgün görüntü ayrıca tutulur (Orijinale dön)
    state.original = await createImageBitmap(blob);
    const edits = await CaptureStore.getEdits(id);
    setBase(edits && edits.base ? await createImageBitmap(edits.base) : state.original);
    // Eski kayıtlarda ref yoktur: şimdiki görünüm korunur
    state.items = (edits && edits.items ? edits.items : []).map((item) => ({ ref: canvas.width, ...item }));
    state.originalFindings = ((meta && meta.found) || [])
        .map((f) => ({ type: 'blur', kind: f.kind, x1: f.x, y1: f.y, x2: f.x + f.width, y2: f.y + f.height }));
    state.findings = (edits && edits.findings) || state.originalFindings;
    document.getElementById('info').title = state.title ? `${state.title}\n${sourceUrl}` : sourceUrl;
    if (meta && meta.truncated) setStatus(CaptureI18n.t('truncated', { px: state.original.height }));
    setTool(state.tool);
    updateHistoryButtons();
}

init().catch((error) => setStatus(CaptureI18n.t('openFailed', { error: error.message })));
