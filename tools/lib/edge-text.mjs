// Edge mağazası metinleri: uzun açıklama Chrome ilanından türetilir, arama terimleri buradadır.
// Edge sınırları: açıklama 250–10000 karakter; en çok 7 terim, terim başına 30 karakter, toplam 21 sözcük.
const STORE_NAMES = {
    ar: ['سوق Chrome الإلكتروني', 'متجر Microsoft Edge Add-ons'],
    de: ['des Chrome Web Store', 'des Stores Microsoft Edge Add-ons'],
    es: ['la Chrome Web Store', 'la tienda Microsoft Edge Add-ons'],
    fr: ['le Chrome Web Store', 'la boutique Microsoft Edge Add-ons'],
    ja: ['Chrome ウェブストア', 'Microsoft Edge Add-ons'],
    pt_BR: ['a Chrome Web Store', 'a loja Microsoft Edge Add-ons'],
    tr: ["Chrome Web Mağazası'nın", 'Microsoft Edge Add-ons mağazasının'],
    zh_CN: ['Chrome 应用商店', 'Microsoft Edge Add-ons 商店'],
    default: ['Chrome Web Store', 'Microsoft Edge Add-ons'],
};

export const SEARCH_TERMS = {
    ar: ['لقطة شاشة', 'تصوير الصفحة كاملة', 'تصوير الشاشة', 'إخفاء البيانات', 'حفظ الصفحة PDF'],
    bn: ['স্ক্রিনশট', 'পুরো পেজ স্ক্রিনশট', 'স্ক্রিন ক্যাপচার', 'ছবিতে টীকা', 'পেজ থেকে PDF'],
    de: ['Screenshot', 'Screenshot ganze Seite', 'Bildschirmfoto', 'Screenshot bearbeiten', 'Webseite als PDF'],
    en: ['full page screenshot', 'screen capture', 'annotate screenshot', 'blur screenshot', 'webpage to PDF'],
    es: ['captura de pantalla', 'captura página completa', 'anotar captura', 'pixelar imagen', 'página a PDF'],
    fr: ["capture d'écran", 'capture page entière', 'annoter une capture', 'flouter une image', 'page web en PDF'],
    hi: ['स्क्रीनशॉट', 'पूरे पेज का स्क्रीनशॉट', 'स्क्रीन कैप्चर', 'स्क्रीनशॉट एडिटर', 'वेब पेज से PDF'],
    id: ['tangkapan layar', 'screenshot halaman penuh', 'edit screenshot', 'sensor gambar', 'halaman web ke PDF'],
    ja: ['スクリーンショット', 'ページ全体 スクリーンショット', '画面キャプチャ', 'モザイク', 'ウェブページ PDF'],
    pt_BR: ['captura de tela', 'captura página inteira', 'print da tela', 'anotar captura', 'página para PDF'],
    ru: ['скриншот', 'скриншот всей страницы', 'снимок экрана', 'редактор скриншотов', 'страница в PDF'],
    tr: ['ekran görüntüsü', 'tam sayfa ekran görüntüsü', 'ekran yakalama', 'görüntü bulanıklaştırma', 'sayfayı PDF yap'],
    ur: ['اسکرین شاٹ', 'پورے صفحے کا اسکرین شاٹ', 'اسکرین کیپچر', 'اسکرین شاٹ ایڈیٹر', 'ویب صفحہ PDF'],
    vi: ['chụp màn hình', 'chụp toàn trang', 'chú thích ảnh', 'làm mờ ảnh', 'trang web sang PDF'],
    zh_CN: ['截图', '整页截图', '网页截图', '截图标注', '网页转 PDF'],
};

// İlan dosyasındaki uzun açıklama bölümü, Edge adlarıyla
export function edgeDescription(locale, markdown) {
    const body = markdown.replace(/\r/g, '').split(/^## .*$/m)[1];
    if (!body) throw new Error(`${locale}: açıklama bölümü yok`);
    const [from, to] = STORE_NAMES[locale] || STORE_NAMES.default;
    if (!body.includes(from)) throw new Error(`${locale}: mağaza adı bulunamadı`);
    return body.replace(from, to).replaceAll('chrome://', 'edge://').replaceAll('Chrome', 'Edge').trim();
}
