# Marketinq hesablarını qoşmaq

İşçilər demo rəqəminin əvəzinə sizin real hesabınızdan oxuyur. Nicat (SEO) Search Console, Zaur (analitika) GA4, Elvin (CMO) və Kamran (hesab) isə Google Ads görür. Yazmaq bağlıdır: büdcə, dayandırma və sitemap yalnız siz bu səhifədə təsdiq edəndə gedir.

Bu, KPI panelindəki köhnə «Mənbə ayarları» formasından ayrıdır. Orada yapışdırılan token işçilərə getmir. İşçilər bu səhifəni oxuyur.

Açarlar yalnız kompüterinizdə qalır: `outputs/marketing-accounts.json`, fayl rejimi `0600`. Brauzerə və işçinin prosesinə Google açarı qayıtmır. Bu faylı göndərməyin və çata yapışdırmayın.

## 1. Ofisi açın

Ofis işləyəndə brauzerdə ayarlar səhifəsini açın (`http://127.0.0.1:5180/setup.html`). Yuxarıda **Hesablar**. Bu, sehrbazın beşinci addımı deyil: istənilən vaxt açılır.

## 2. Google Cloud-da API-ləri yandırın

1. [Google Cloud Console](https://console.cloud.google.com/) açın və öz Google hesabınızla girin.
2. Yuxarıdan **New project**. Adı, məsələn, `Ofis`.
3. **APIs & Services → Library**. Hər birini tapıb **Enable** edin:
   - Google Search Console API
   - Google Analytics Data API
   - Google Analytics Admin API
   - Reklam qoşacaqsınızsa: Google Ads API

## 3. Search Console və Analytics: servis hesabı

Bu yol masaüstündə ən az ilişir. Reklam kabineti üçün yetmir; onu 4-cü addımda qoşursunuz.

1. **IAM & Admin → Service accounts → Create service account**. Adı `ofis` olsun. Roll vermədən davam edin.
2. Açdığınız hesabın içinə girin → **Keys → Add key → Create new key → JSON**. Fayl endirilir. Onu poçtla göndərməyin.
3. Ofisdə **Hesablar → Açar faylını seç**. Səhifə e-poçtu göstərir. **Köçür**. E-poçt `...@...iam.gserviceaccount.com` şəklindədir.
4. Hər sayt üçün [Search Console](https://search.google.com/search-console) → **Ayarlar → İstifadəçilər və icazələr → İstifadəçi əlavə et**. Həmin e-poçtu yazın, icazə **Tam** olsun. `telehome.az`, `myshops.az`, `samigiman.com` üçün bunu ayrı-ayrı edin. Sayt Sizin Search Console-da artıq təsdiqlənmiş olmalıdır.
5. [Google Analytics](https://analytics.google.com/) → **Admin → Property access management → +**. Həmin e-poçt, rol **Viewer**. Hər GA4 property üçün. Universal Analytics (köhnə UA) işləmir.
6. Ofisdə **Sayt və hesabları göstər**. Saytları və property-ləri işarələyin, **Seçilənləri saxla**.
7. **Yoxla**. Search Console və Analytics `Qoşulub` olmalıdır.

`403` və ya «baxış icazəsi yoxdur» görsəniz, e-poçt həmin sayta əlavə olunmayıb. Səhifədəki ünvanı eyni hərflərlə əlavə edin və bir neçə dəqiqə gözləyib yenidən **Yoxla** basın. «API aktiv deyil» görsəniz, 2-ci addımdakı API-lərdən biri sönülüdür.

## 4. Google Ads: masaüstü OAuth

Adi reklam hesabında servis hesabı işləmir. Burada Google-un öz pəncərəsi ilə girirsiniz.

1. Eyni Cloud layihəsində **APIs & Services → OAuth consent screen**.
   - User type: **External**
   - Tətbiqin adı: `Ofis`. Support e-poçtu: öz Gmail-iniz
   - Publishing status: **Testing**
   - **Test users**: öz Gmail-inizi əlavə edin
2. **Credentials → Create credentials → OAuth client ID**. Application type: **Desktop app**. **Web application yox.**
3. Client ID və Client Secret-i köçürün. Secret-in kənarında boşluq olmasın.
4. Ofisdə **Google girişi** bölməsində hər ikisini yapışdırın. **Google Ads** qutusunu işarələyin. Search Console və Analytics artıq servis hesabı ilədirsə, o iki qutunu söndürə bilərsiniz.
5. **Google-a qoşul**. Brauzer Google-u açır. Pəncərə e-poçt ünvanını da istəyir ki, ofis hansı Gmail-in qoşulduğunu göstərsin və icazə xətasında həmin ünvanı yaza bilsin.
   - «Google hasn’t verified this app» çıxsa: **Advanced → Go to Ofis**. Bu, sizin kompüterinizdəki ofisdir.
   - `redirect_uri_mismatch` çıxsa: client **Web application** yaradılıb. Desktop app yaradın. Web client-i saxlamaq istəyirsinizsə, xəta mətnindəki `http://127.0.0.1:.../api/connections/oauth/callback` ünvanını Authorized redirect URIs siyahısına eyni portla əlavə edin. Ofisdə yazılan ünvanla eyni olmalıdır.
   - Pəncərə bağlanıbsa və ya «icazə yoxdur» deyirsə: consent screen Testing-dirmi və Gmail Test users-dədirmi, yoxlayın.
6. [Google Ads](https://ads.google.com/) → **Alətlər və ayarlar → API Mərkəzi**. Developer tokeni ofisdəki sahəyə yazın və **Tokeni saxla**.
7. **Sayt və hesabları göstər**, müştəri hesabını işarələyin. Hesab MCC-nin (idarəedici hesab) altındadırsa, saxlamadan əvvəl **MCC login customer id** sahəsinə 10 rəqəmi yazın (tire ola bilər, `123-456-7890`). Google Ads-in verdiyi icazə oxuma və yazmanı birlikdə əhatə edir. Ofis kampaniyanı dayandıran və büdcəni dəyişən sorğunu yalnız siz bu səhifədə təsdiq edəndə göndərir.
8. **Yoxla**. Google Ads `Qoşulub` olmalıdır.

Test developer token yalnız Google-un test reklam hesabında işləyir. `telehome` kimi real kabinet üçün Google-dan **Basic access** təsdiqi lazımdır. Təsdiq gələnə qədər doktor «developer token qəbul edilmədi» deyir. Bu, ofisin xətası deyil.

## 5. Kim nə görür

Səhifənin aşağısı:

| İşçi | İlkin icazə |
| --- | --- |
| Nicat (SEO) | Search Console |
| Zaur (analitika) | GA4 |
| Elvin (CMO) | Search Console, GA4, Google Ads |
| Marketoloq | GA4 |
| Kamran (hesab) | GA4, Google Ads |

Qutuları dəyişib **İcazələri saxla**. Boş siyahı o işçinin hesabı görməməsidir.

Nicatdan «telehome.az axtarış sorğuları» soruşanda o, son 28 günün real sətirlərini görür. Zaurdan sessiya və konversiya, Elvin və Kamrandan kampaniya xərci. Hesabı olmayan işçi əvvəlki kimi reklam kabinetinə girmir.

## 6. Yazma

**Yazmağa icazə ver** qutusu sönülü qalmalıdır. Yandırsanız belə işçi özü sitemap göndərmir, kampaniyanı dayandırmır və büdcəni dəyişmir. Eyni səhifədə **Təsdiq gözləyir** çıxır. **Təsdiq et** basılanda kompüter ayrıca pəncərə açır. Orada **İcazə ver** seçilməyincə Google-a yazma sorğusu getmir. Səhifəni skriptlə təqlid etmək bu pəncərəni basmır.

Sitemap üçün Search Console-da servis hesabının icazəsi **Sahib** olmalıdır. OAuth ilə qoşmusunuzsa, əvvəl **İcazələri saxla** ilə yazmanı yandırın, sonra Google-u bir də qoşun: o zaman Search Console-un yazma icazəsi də istənilir.

## 7. Meta və TikTok (istəyə bağlı)

Eyni səhifədə **Meta və TikTok** bölməsi. Yalnız oxumaq.

- Meta: Business Manager-də `ads_read` icazəli token və reklam hesabının nömrəsi (`act_` yazmasanız da olar).
- TikTok: Business API tokeni və Advertiser ID.

İkisi də doktor siyahısındadır. Canlı kabinet bu ofisdə sizin tokeniniz olmadan yoxlanmayıb. Yeni platforma əlavə etmək üçün kodda `PROVIDERS`, `READ_TOOLS` və `readers` xəritəsi var (`marketing-accounts.mjs`).

## 8. Vəziyyəti yoxlamaq

Ofis qovluğunda:

```bash
npm run connections
```

və ya ofis açıq olanda:

```bash
curl -s -X POST 'http://127.0.0.1:5180/api/connections/doctor'
```

Hər sətir üç haldan biridir: `ok`, `not configured`, `error`. `error` olanda səbəb yanındadır. Heç bir sətir `error` deyilsə əmr `0` ilə çıxır.

## Tez-tez çıxan xətalar

| Nə görürsünüz | Nə etmək |
| --- | --- |
| `redirect_uri_mismatch` | Desktop app client yaradın, Web application yox |
| İcazə pəncərəsi bağlandı / `access_denied` | Consent screen Testing olsun, Gmail Test users-də olsun. «Unverified» pəncərəsində Advanced → Go to Ofis |
| Client ID və ya Secret səhvdir | Credentials-dən yenidən köçürün, kənar boşluğu silin |
| API aktiv deyil | Library-dən Search Console, Analytics Data və Analytics Admin API-lərini Enable edin |
| Baxış icazəsi yoxdur | Göstərilən e-poçtu Search Console-a istifadəçi, GA4-ə Viewer kimi əlavə edin |
| Servis hesabı reklamda işləmir | Google Ads üçün 4-cü addımdakı OAuth lazımdır |
| Developer token rədd edildi | Test token yalnız test hesabındadır. Real hesab üçün Basic access |
| Giriş vaxtı bitib | Google pəncərəsi açıq olanda ofisi bağladınızsa, **Google-a qoşul**-u yenidən basın |
