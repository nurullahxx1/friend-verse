# Arkadaşlık Evreni

Arkadaşlık temalı web uygulamasının ilk sürümü. Giriş ekranı, isteğe bağlı görünen adla misafir akışı ve üç mini oyun önizlemesi içerir.

## Yerelde çalıştırma

Bu klasörde aşağıdaki komutu çalıştırıp `http://localhost:4173` adresini aç.

```sh
python -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Uygulama, bir derleme adımı ya da paket kurulumu gerektirmeyen HTML, CSS ve JavaScript modüllerinden oluşur.

## Düzenleme

- `dist/config.js` uygulama adını ve sayfa dilini tanımlar. Giriş metinleri HTML şablonunda, pencere ve ana ekran metinleri ilgili bileşenlerde bulunur.
- `dist/style.css` paleti, ortak ölçüleri ve giriş ekranını tanımlar.
- `dist/dialogs.js` giriş yöntemi bildirimlerini ve misafir formunu yönetir. `dist/app.js` tercihleri görünüm değişikliklerine bağlar.
- `dist/dashboard.js` misafir karşılamasını ve “Yakında” kartlarını oluşturur.

Görünen ad yalnızca açık sayfada kullanılır. Çıkış yapmak veya sayfayı yenilemek misafir görünümünü sıfırlar. Google, e-posta ve telefon düğmeleri yöntemlerin yakında açılacağını bildiren pencereler gösterir.
