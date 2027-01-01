# Chrome Web Store ilanı: CaptureHub (Türkçe)

**Ad:** CaptureHub: Tam Sayfa Ekran Görüntüsü ve PDF

**Özet (en fazla 132 karakter):**
Tam sayfa, bölge veya öğe ekran görüntüsü alın. İşaretleyin, özel bilgileri bulanıklaştırın, PNG, JPEG veya PDF kaydedin.

**Kategori:** Üretkenlik

**Dil:** Türkçe (yerel özet ve açıklama 14 dilde daha, her dil için ayrı dosya)

**Tek amaç:** Geçerli web sayfasının ekran görüntüsünü alıp üzerinde işaretleme yapmak.

## Açıklama

CaptureHub herhangi bir web sayfasının ekran görüntüsünü alır ve işaretlemeniz, kopyalamanız veya kaydetmeniz için düzenleyicide açar.

YAKALAYIN

- Görünür alan (Alt+Shift+V): o anda ekranda olan
- Tam sayfa (Alt+Shift+F): sayfayı kaydırır ve tek görüntüde birleştirir. Yalnızca içerik alanı kayan web uygulamalarında da çalışır; başlıklar ve menüler bir kez görünür
- Bölge (Alt+Shift+S): sürükleyerek seçin, ekranın dışına devam etmek için kenarda bekleyin
- Öğe (Alt+Shift+E): tek bir karta, tabloya veya görsele tıklayın
- Son bölgeyi yeniden yakalayın ya da dosyadan veya panodan görsel açın

İŞARETLEYİN

- Ok, kutu, elips, kalem, metin, fosforlu kalem ve numaralı adımlar
- Çizgi, konuşma balonu ve küçük ayrıntılar için büyüteç
- Adları, adresleri ve numaraları bulanıklaştırın
- Özel bilgiler: sayfadaki e-posta adreslerini, telefon ve kart numaralarını bulur, siz onaylayınca bulanıklaştırır
- Leke iyileştirme fırçası ve içeriğe duyarlı doldurmayla ayrıntıları silin
- Kırpma, döndürme ve boyutlandırma; geri alma ve yineleme

KAYDEDİN VE YENİDEN BULUN

- Panoya kopyalayın ya da PNG, JPEG, WebP veya PDF olarak kaydedin
- Birkaç yakalamayı tek görüntüde veya PDF'te birleştirin, saklamak istediklerinizi yıldızlayın
- Renkli arka planlı çerçeve ya da görüntünün altında sayfa adresi ve tarih
- Sayfa başlığı ve siteyle aranabilen geçmiş; düzenlemeler otomatik kaydedilir
- Önce bir menü veya ipucu açabilmeniz için 3, 5 veya 10 saniyelik isteğe bağlı gecikme
- 15 arayüz dili, açık ve koyu tema

GİZLİLİK

Hesap yok, analitik yok, ağ isteği yok. Yakalamalar, geçmiş ve ayarlar cihazınızda kalır. CaptureHub bir sekmeye yalnızca orada yakalama başlattığınızda erişebilir.

Chrome, kendi sayfalarının ve Chrome Web Mağazası'nın yakalanmasına izin vermez. macOS'te Alt yerine Option tuşuna basın. Kısayolları chrome://extensions/shortcuts adresinden değiştirebilirsiniz.

Ücretsiz ve açık kaynak (MIT): https://github.com/kilicberkay/CaptureHub
Gizlilik politikası: https://github.com/kilicberkay/CaptureHub/blob/main/PRIVACY.md
Projeyi destekleyin: https://github.com/sponsors/kilicberkay

## İzin gerekçeleri

- **activeTab:** Araç çubuğu simgesine tıkladığınızda, bir kısayol kullandığınızda ya da bir yakalama modu seçtiğinizde
  görüntülediğiniz sekmeyi yakalayabilmek için kullanılır. Diğer sitelere erişim yoktur.
- **scripting:** Sayfayı ölçmek, tam sayfa yakalamada kaydırmak ve bölge ile öğe seçiciyi göstermek için kullanılır.
- **storage:** Ayarlarınızı ve yerel yakalama geçmişinizi, yakalanan sayfanın adresi ve başlığıyla birlikte saklamak için.
  Hepsi cihazınızda kalır ve yakalamayla birlikte silinir.
- **contextMenus:** Yakalama modlarını, Geçmiş'i ve Ayarlar'ı araç çubuğu simgesinin sağ tık menüsüne ekler.
- **downloads:** Düzenlenen yakalamaları tarayıcının indirme yöneticisiyle kaydeder ve geçmişten istendiğinde indirilen
  dosyayı klasöründe gösterir.

## Ekran görüntüleri

Her görselde o dile ait bir başlık bulunur (`tools/lib/store-text.mjs`). Sırayla:

1. `01-editor.png`: kutu, ok, metin, numaralı işaret, vurgu ve bulanıklaştırılmış adresle düzenleyici.
2. `02-full-page.png`: uzun bir sayfanın gerçek tam sayfa yakalaması.
3. `03-region.png`: süren bölge seçimi ve araç çubuğu penceresi.
4. `04-hide-details.png`: adların bulanıklaştırılması ve sipariş numaralarının silinmesi, önce ve sonra.
5. `05-history.png`: yerel yakalama geçmişi.

## Varlıklar

- Simge: `store/assets/store-icon-128.png`
- Küçük tanıtım görseli: `store/assets/promo/<locale>/promo-small-440x280.png`
- Marquee: `store/assets/promo/<locale>/promo-marquee-1400x560.png`
- GitHub sosyal önizlemesi: `store/assets/social-preview-1280x640.png`
- Ekran görüntüleri (1280×800): `store/assets/screenshots/<locale>/`

## Gizlilik

Depodaki `PRIVACY.md` dosyasına bakın. CaptureHub hiçbir veri toplamaz.
