# Arkadaşlık Evreni

Arkadaşlık temalı web uygulaması. Misafir girişi, soru önerileri içeren bir test editörü, paylaşılabilir arkadaşlık testleri ve sonuç ekranları içerir.

## Yerelde çalıştırma

Bu klasörde aşağıdaki komutu çalıştırıp `http://localhost:4173` adresini aç.

```sh
python -m http.server 4173 --bind 127.0.0.1 --directory dist
```

### 3D kediler

Misafir ekranında sağ alttaki kedi simgesinden **Kedi profilin** ekranını açıp kedini seçebilirsin. Seçim açık sayfanın belleğinde tutulur ve çıkışta ya da yenilemede sıfırlanır. Ana ekranın ve soru editörünün sağ altındaki küçük önizleme aynı kediyi gösterir. Büyük 3D model yalnızca profilde yüklenir. Profil kapatıldığında 3D sahnenin kaynakları serbest bırakılır. İleride kalıcı tercih eklenirse bu akıştaki kedi kimliği, yetkili kullanıcı hesabına bağlanabilir.

[Model kaynakları ve lisanslar](dist/cats/ATTRIBUTION.txt). Three.js paketini değiştirdiğinde `npm run build:cat-viewer` ile tarayıcı paketini yeniden oluştur.

Uygulama, bir derleme adımı ya da paket kurulumu gerektirmeyen HTML, CSS ve JavaScript modüllerinden oluşur.

## Düzenleme

- `dist/config.js` uygulama adını ve sayfa dilini tanımlar. Giriş metinleri HTML şablonunda, pencere ve ana ekran metinleri ilgili bileşenlerde bulunur.
- `dist/style.css` paleti, ortak ölçüleri ve giriş ekranını tanımlar.
- `dist/dialogs.js` giriş yöntemi bildirimlerini ve misafir formunu yönetir. `dist/app.js` tercihleri görünüm değişikliklerine bağlar.
- `dist/dashboard.js` misafir karşılamasını ve “Yakında” kartlarını oluşturur.

Kaydedilmemiş taslak açık sayfada kalır. GitHub, Google, e-posta veya telefon hesabı gerektirmeden misafir olarak bir test hazırlayabilirsin. Basit Python sunucusu giriş ekranını ve taslak editörünü önizler. Kalıcı kayıt ve paylaşım için Vercel API’si ve Postgres bağlantısı gerekir.

## Vercel’de kalıcı kayıt ve paylaşımı açma

1. Mevcut Supabase Postgres projesini kullan. Yeni bir kurulumda SQL Editor’da önce [001_quizzes.sql](migrations/001_quizzes.sql), sonra [002_guest_sessions.sql](migrations/002_guest_sessions.sql) çalıştır. İlk migration zaten uygulandıysa yalnızca 002’yi çalıştır. 002, önceki testleri ve sonuçları korur. Şemayı Supabase Data API’nin açık şemalarına ekleme.
2. Supabase **Connect** ekranından **Transaction pooler** bağlantı bilgisini al. Vercel projesinde **Settings → Environment Variables** bölümünde **Production** için `DATABASE_URL` değişkenini oluştur. Bağlantı değerini doğrudan Vercel’e gir. Parolada özel karakter varsa URI biçiminde kodlandığından emin ol ve bağlantıyı TLS üzerinden kullan. Bu değer kaynak koduna, sohbete veya istemci ortam değişkenlerine konmamalı. Bkz. [Supabase bağlantı rehberi](https://supabase.com/docs/guides/database/connecting-to-postgres) ve [Vercel ortam değişkenleri](https://vercel.com/docs/environment-variables).
3. Güncel kodu Vercel’e bağlı GitHub deposunun üretim dalına gönder ve dağıtımı başlat. Vercel kök dizini repo kökü olmalıdır. `vercel.json` statik dosyaları `dist` üzerinden sunar ve `/test/<token>` yolunu açar. `api/quiz.js` sunucuda çalışır. Preview kullanacaksan üretim verilerinden ayrı bir veri tabanı önerilir.
4. Kullanıcılara üretimdeki HTTPS adresini paylaş. Vercel’de projeye erişim koruması uygulanıyorsa, arkadaşların için üretim adresinin oturum açmadan erişilebilir olduğunu gizli sekmeden kontrol et. Sahiplik çerezi alan adına bağlı olduğu için test oluşturma ve yönetimde aynı adresi kullan.
5. İlk kez doğrulamak için misafir oturumunda bir test kaydet ve bağlantıyı farklı bir telefon veya gizli sekmede aç. Görünen adla cevapla ve kendi puanını gör. İlk tarayıcıda ana ekrandan **Testlerim → Sonuçları gör** bölümünü aç. Bağlantıyı kapatıp ikinci cihazda artık açılamadığını, ilk cihazda sonucun durduğunu kontrol et.

## Sahiplik ve veriler

Misafir olarak oluşturduğun testleri **Testlerim** bölümünde aynı adresi ve tarayıcı profilini kullanarak yönetebilirsin. Sunucu sahiplik anahtarını `HttpOnly`, `SameSite=Strict`, üretimde `Secure` nitelikli ve bir yıl ömürlü çerez ile saklar; veri tabanında anahtarın özeti bulunur. Uygulamadan çıkmak bu ayrı sahiplik çerezini silmez. Çerez silinir, süresi dolar veya başka cihaz kullanılırsa erişim kaybolabilir. Yönetici kurtarma mekanizması bulunmuyor.

Misafir olarak devam edildiğinde mevcut tarayıcı anahtarının özeti, ilk kayıt zamanı ve varsa girilen son takma ad saklanır. Adsız devam edilirse misafir ad alanı boş kalır. Paylaşım kartında adsız test sahibi için “Arkadaşın” ifadesi kullanılır. Siteyi yalnızca açan ziyaretçiye misafir kaydı oluşturulmaz. E-posta, telefon, şifre, kesin konum, rehber veya dosya toplanmaz.

Paylaşım bağlantısı 256 bit rastgele bir erişim anahtarıdır. Sahibi daha sonra aynı bağlantıyı tekrar kopyalayabildiği için anahtar, doğrudan web erişimine kapalı şemada saklanır. Oyuncuların cevapları puanlama için kullanılır; tek tek cevaplar saklanmaz. Sonuçta görünen ad, özet puan ve tamamlanma zamanı saklanır. Uygulama belirli bir saklama süresi vaat etmez. Öneri, kullanım politikasını belirledikten sonra örneğin bir yıl geçince testleri ve ilişkili sonuçları silen zamanlanmış bir işlem uygulamaktır. Hız sınırı tablosundaki bir günden eski sayaçlar için düzenli temizlik planlanabilir.

Hız sınırları Postgres’te atomik olarak güncellenir ve sunucu örnekleri arasında paylaşılır. IP tabanlı sınır aynı ağı kullanan kişileri etkileyebilir. Yüksek trafik bekleniyorsa bu uygulama sınırlarına ek olarak Vercel Firewall üzerinde API’ye yönelik bir sınır değerlendirilebilir.

## Uygulama sahibinin kullanım özeti

Uygulamada yönetici hesabı veya yönetici paneli yoktur. Yetkili Supabase proje hesabınla SQL Editor’da yalnızca toplamları görmek için şu sorguyu kullanabilirsin:

```sql
SELECT
  (SELECT count(*) FROM friendverse.quizzes) AS olusturulan_testler,
  (SELECT count(*) FROM friendverse.results) AS tamamlanan_cozumler,
  (SELECT count(*) FROM friendverse.guests) AS misafir_tarayici_kayitlari;
```

Bir misafir kaydı bir tarayıcı yetkisini temsil eder ve eski test sahipleri de bu sayıya dahildir. Tekil kişi, hesap veya site ziyareti sayısı ölçülmez. İleride uygulama içi yönetim gerekirse, gerçek kimlik sağlayıcısı ve sunucuda doğrulanan yönetici rolü kurulmalıdır. Silme için sonraki adım, doğrulanmış test sahibinin kendi testini silebilmesi ve saklama süresi belirlendikten sonra eski, ilişkisiz misafir kayıtlarının temizlenmesidir.

## Testler

`npm ci` ve ardından `npm test` çalıştır. Testler migration’ı yerel PostgreSQL motorunda çalıştırır ve uygulama API’sini üretim hesabına dokunmadan sınar.
