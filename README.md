# DilKontrol

Catch missing JSON translations and broken placeholders before release.
Runs offline in a browser or with Node.js 20+. Works with any language pair.

[Türkçe kullanım](#türkçe-kullanım) · [Examples](examples) · [Tests](test)

## Try it in your browser

Download and extract the repository. Open `index.html` in a modern browser.
Keep `compare.js`, `browser.js` and `browser.css` beside it. No server or
installation is required. The interface is in Turkish.

1. Click **Örneği yükle** to see four sample issues, or use **Dosya seç** to
   choose one source under **Kaynak** and one or more targets under **Çeviri**.
   You can also paste a pair of JSON texts.
2. Click **Karşılaştır** to check all selected files. Invalid targets get their
   own errors. An invalid source stops the check.
3. Switch targets in the dropdown, or click a key path in a batch report
   to focus that file's editor. For an invalid file, use **Çeviriyi düzenle**.
   You can also focus a link with Tab and press Enter. The report stays
   available until you edit the text. After editing, compare again.
   Edits stay in memory until you replace the selection, clear it or close the page.
4. Click **Çeviriyi indir** under the translation editor to download just the
   displayed translation. This works without a source or a comparison. For
   example, `tr.json` becomes `tr-edited.json`. In a batch, the selection number
   is included, as in `tr-2-edited.json`. Pasted text uses `ceviri-edited.json`.
   The copy preserves the editor's formatting. Invalid JSON and unsupported
   values block the download. Run a comparison to check keys and placeholders.
5. Click **Raporu indir** to save the report as `dilkontrol.json`. A batch report includes file names,
   key paths and placeholder names. Review these before sharing.

Click **Kopyala** beside a finding to copy it as JSON. The snippet includes
the code, key path, file name when available, batch position and any mismatched
placeholders. It excludes translation values. Review these details before
sharing. If clipboard access fails, use Ctrl+C or ⌘C on the selected text.

Use **Bulgu türü** to focus on one kind of finding in a single file or a batch.
For example, select **Eksik anahtar** for missing keys. Files with input errors
stay visible. Choose **Tüm türler** to return to all types and restore the
**Yalnızca sorunlu dosyalar** checkbox, which hides clean files.
Filters affect only the display. The summary and downloaded JSON remain complete.
Rechecking edits keeps your filters. Selecting new translation files resets them.

In a batch, a dot (•) marks each translation with pending edits. DilKontrol
asks before clearing, replacing or loading a sample over these edits. Cancel
to keep all drafts and the current report. Starting a translation download
clears only that file's marker. Downloading a report clears none. Check that
your downloads finish before leaving. Browsers may skip the close or reload
warning, especially on mobile. There is no autosave.

For an intentional extra key, click **İzin ver** beside the finding.
In a batch, **Tümünde izin ver** allows the same path in every selected target.
Click a path above the results to revoke the exception. The browser keeps
exceptions across text edits and resets them when you select new files, load
the sample or clear the page. Reports with active exceptions include their
JSON Pointer paths in the top-level `allowExtra` array.

## Try the CLI

Download the repository, open a terminal in its root and run these commands.
The second comparison intentionally fails.

```sh
node cli.js examples/en.json examples/tr.json
node cli.js examples/en.json examples/tr-broken.json
```

The example changes the variable name in `{{count}} items` to `{{adet}}`.
The application still supplies `count`, so the translated string may lose the number.

```text
placeholder "/cart/items" expected ["{{count}}"], got ["{{adet}}"]
blank "/cart/pay"
missing "/menu"
extra "/old"
Issues: 4
```

## Check several translations at once

Put the source first, then list each target. The CLI reads the source once and
reports each target in order. If one translation is unreadable or invalid,
the remaining files still get checked. An invalid source stops the run.

```sh
node cli.js examples/en.json examples/tr.json examples/fr.json
node cli.js --json examples/en.json examples/tr-broken.json examples/fr.json
```

## Allow extra keys for a locale

The Turkish example adds a tax label and a currency name. The first command
reports both as extra. The second accepts those two paths and exits with 0.

```sh
node cli.js examples/en.json examples/tr-local.json
node cli.js --allow-extra /cart/tax --allow-extra /currency examples/en.json examples/tr-local.json
```

Repeat `--allow-extra` for each exact JSON Pointer. Use `~1` for a slash inside
a key and `~0` for a tilde. The list applies to every target in the run.
An extra object is reported once at its root, so allowing that path covers its
subtree. All values still undergo validation. Only `extra` findings are affected.

## Türkçe kullanım

**Tarayıcıda** proje arşivini çıkarıp `index.html` dosyasını aç.
`compare.js`, `browser.js` ve `browser.css` aynı klasörde kalmalı.
**Örneği yükle** düğmesiyle aracı deneyebilirsin. Kendi dosyaların için
**Kaynak** alanından bir JSON dosyası, **Çeviri** alanından bir veya daha fazla
dosya seç. İki metni doğrudan yapıştırabilirsin. **Karşılaştır** düğmesi tüm
seçili dosyaları kontrol eder. Bir çeviri bozuksa diğerlerinin sonuçlarını
yine görebilirsin. Kaynak geçersizse işlem durur.

Açılır listeden çeviriler arasında geçiş yapıp metinleri düzenleyebilirsin.
Toplu raporda bir anahtar yoluna tıklayarak ilgili çeviriyi düzenleme
alanında açabilirsin. Geçersiz dosyalarda **Çeviriyi düzenle** bağlantısını
kullan. Klavyeyle geçiş için Tab ile bağlantıya gelip Enter tuşuna bas.
Dosyalar arasında geçiş yaparken rapor korunur. Metni değiştirdiğinde
karşılaştırmayı yeniden çalıştır.

**Çeviriyi indir** yalnızca ekranda görünen çevirinin son hâlini ayrı bir
JSON dosyasına kaydeder. Özgün dosya değişmez. Örneğin `tr.json` dosyası
`tr-edited.json` olarak indirilir. Toplu seçimde dosyanın sıra numarası da
eklenir (`tr-2-edited.json`). Yapıştırılan metin için `ceviri-edited.json`
adı kullanılır. Geçersiz JSON veya desteklenmeyen değerler indirmeyi engeller.
Kaynak seçmeden de indirebilirsin. Anahtar ve değişken hatalarını görmek
için düzenlemeden sonra karşılaştırmayı tekrarla.

**Raporu indir** sonuçları `dilkontrol.json` dosyasına kaydeder.
Toplu raporda dosya adları, anahtar yolları ve değişken adları bulunur.

Bir bulgunun yanındaki **Kopyala** düğmesi hata kodunu, anahtar yolunu ve
varsa dosya adını, toplu seçim sırasını ve uyuşmayan değişkenleri JSON olarak
kopyalar. Çeviri değerleri eklenmez. Paylaşmadan önce bilgileri gözden geçir.
Pano erişimi engellenirse seçili metni Ctrl+C veya ⌘C ile kopyalayabilirsin.

Tek dosyada veya toplu raporda **Bulgu türü** listesinden örneğin **Eksik anahtar**
seçerek yalnızca bu bulgulara bakabilirsin. Kontrol edilemeyen dosyalar görünür
kalır. **Tüm türler** seçildiğinde, sorunsuz dosyaları gizleyen **Yalnızca sorunlu
dosyalar** kutusu önceki ayarıyla yeniden etkinleşir.
Özet ve indirilen JSON raporu tüm sonuçları kapsar. Düzenlemeleri yeniden kontrol
ettiğinde filtreler korunur. Yeni çeviri dosyaları seçtiğinde filtreler sıfırlanır.

Toplu seçimde • işareti, henüz indirmediğin değişiklikleri gösterir.
Metinleri temizlerken, yeni çeviri seçerken veya örneği yüklerken
DilKontrol bu değişiklikler için onay ister. İptal edersen tüm taslaklar
ve mevcut rapor korunur. Çeviriyi indirmeye başladığında yalnızca o dosyanın
işareti kalkar. Raporu indirmek işaretleri kaldırmaz. Otomatik kayıt yoktur.
Tarayıcı, özellikle mobilde, sekmeyi kapatırken veya yenilerken uyarı
göstermeyebilir. Ayrılmadan önce indirmelerin tamamlandığını kontrol et.

Çeviriye bilerek eklediğin bir anahtar için **İzin ver** düğmesine bas.
Birden fazla dosya seçtiğinde **Tümünde izin ver** aynı yolu tüm çevirilerde
kabul eder. İzni kaldırmak için sonuçların üstündeki yola tıkla. Örnekte
`/old` yoluna izin verdiğinde diğer üç uyarı görünmeye devam eder.

Metni düzenlediğinde izinler korunur. Yeni dosya seçtiğinde, örneği
yüklediğinde veya **Temizle** düğmesine bastığında liste sıfırlanır.
Etkin izinler varsa indirdiğin JSON raporunun `allowExtra` alanında yer alır.

**Komut satırında** tek seferde birden fazla çeviriyi kontrol edebilirsin.
Kaynak dosyayı ilk sıraya, kontrol edilecek çevirileri peşine yaz.
Program her dosya için ayrı sonuç verir. Okunamayan bir çeviri dosyasını
bildirip sıradakine geçer. Kaynak dosya geçersizse işlem durur.
Dosyalar bilgisayarında kalır. Program dosyaları değiştirmez.

```sh
node cli.js examples/en.json examples/tr.json
node cli.js examples/en.json examples/tr.json examples/fr.json
node cli.js --json examples/en.json examples/tr-broken.json
```

| Kod | Anlamı |
| --- | --- |
| `missing` | Çeviride bir anahtar eksik. |
| `extra` | Çeviride kaynakta bulunmayan bir anahtar var. |
| `blank` | Kaynaktaki metnin çevirisi boş. |
| `type` | Bir dosyada metin olan değer diğerinde nesne. |
| `placeholder` | Değişkenin adı, parantez biçimi veya tekrar sayısı farklı. |

Örneğin `{{count}} items` için `{{count}} ürün` geçerlidir.
Çıkış kodu 0 ise sorun bulunmadı, 1 ise çeviride fark var, 2 ise komutu veya dosyaları kontrol et.
Program çevirinin anlamını değerlendirmez.

Çeviriye özgü ek anahtarlar için `--allow-extra` seçeneğini her yol için tekrarla.
Örneğin KDV etiketi ve para birimi için şu komutu kullanabilirsin.

```sh
node cli.js --allow-extra /cart/tax --allow-extra /currency examples/en.json examples/tr-local.json
```

İzinler komuttaki tüm çevirilere uygulanır ve yalnızca `extra` uyarılarını
kaldırır. Ek bir nesnenin yoluna izin verirsen altındaki tüm anahtarlar da
kapsama girer. Geçersiz değerler yine hata verir.

## Automation and scope

Use `node cli.js --json source.json target.json` in a build. Exit codes are
**0** for a match, **1** for findings, and **2** for usage or input errors.
The highest exit code across all files wins. Paths use JSON Pointer escaping.
A missing subtree generates one finding at its root.

With `--json`, a single target returns an `issues` array or an `error` string
inside an object. Multiple targets return a `results` array with one object per
target containing `file` and either `issues` or `error`. Usage and source errors
always return a single top-level `error`.

For Node.js, call `const { compare } = require('./compare.js')` and pass two parsed
objects to `compare(source, target)`. It returns an array and throws on invalid input.
To allow extra keys, use `compare(source, target, { allowExtra: ['/cart/tax'] })`.
For repeated comparisons, `createChecker(source, options)` accepts the same options
and returns a function that checks one target at a time.

- UTF-8 JSON objects may contain strings and nested objects. Arrays, nulls and other leaf types are rejected. Duplicate keys follow JSON.parse rules, with the last value winning.
- Simple tokens such as `{name}`, `{{ user.id }}` and `{0}` may move. Names are case-sensitive. Counts and brace style must match.
- This is a structural check. ICU plurals, escaping rules, format expressions and printf strings are outside its scope. Complex messages may give misleading results.

## Contributing

Run `node --test` from the repository root. When reporting a bug, include two
small, anonymized JSON snippets, your Node version and the expected result.
For a fix, include a regression test. Issues in Turkish or English are welcome.

### Roadmap

- Let translators search finding paths within the selected type.

MIT licensed. Initial implementation and tests were developed with Codex assistance.
