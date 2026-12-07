# İnterfeys auditi

Tarix: 2026-12-07. Mock rejim (`MOCK=1`), Azərbaycan dili. Masaüstü 1440×900, telefon 390×844.

İstifadəçi ofisin sahibidir: 3D otağa baxır, işçiyə iş verir, hesab və kampaniyanı yoxlayır. Əsas hərəkət ekrandan asılıdır. Ofisdə otaq görünməlidir. Ayar və əməliyyatda bir bölmənin bir aydın düyməsi olmalıdır.

Əvvəlki keçid token və isti kağız palitrası gətirmişdi. Üstünə ikinci qat əlavə olunmuşdu: şüşə (blur), bir neçə radius, düymənin hündürlüyü və qalınlığı hər faylda ayrı. Nəticə səliqəli deyil, «AI şablonu» da deyil. Problem təkrarlanan düymə və səhnənin üstünü örtən lövhələrdir.

## Tapıntılar

| # | P | Harada | Nə görünür | Düzəliş |
| --- | --- | --- | --- | --- |
| 1 | P1 | Ofis, masaüstü | «Bina» və «İdarəetmə» ekranın ortasında, pilləkənin və otağın üstündə üzür | Düymələr yuxarı sağa köçdü. Ortada yalnız otaq qalır |
| 2 | P1 | Ofis panelləri, dok, yuxarı zolaq | Blur, 9–19px radius, daxili parıltı. `ofis.css` «blur yoxdur» deyir, `workspace.css` blur qaytarır | Bərk kağız fon, 8px radius, bir kölgə (yalnız üzən panel və dok) |
| 3 | P1 | Düymələr | İkinci dərəcəli, əsas və təhlükəli eyni konturlu düzbucaqlı kimi görünür. «Axtar» yaşıl konturlu, «Ayarlar» dolu yaşıl, «Yeni kampaniya» da dolu yaşıl. «İşə götür» və «Müsahibə» eyni çəkidədir | Bir sistem: primary / secondary / ghost / danger. Ölçü 40px. Hover, fokus, söndürülmüş, `aria-busy` fırlanan halqa |
| 4 | P1 | Hesablar | Uzun abzas, «Yoxla» tək, vəziyyət sətirləri düyməyə bənzəyir, forma addımsızdır. Telefonda başlıq düymələri addımların üstünə çıxır | Dörd kart: vəziyyət, servis hesabı, Google girişi, saytlar. Hər kartda bir əsas düymə. Status sözlə və rənglə |
| 5 | P1 | Əməliyyat, boş siyahı | Kampaniya olmayanda «Nəticə tapılmadı» yazılıb. Bu, axtarışın boş qalmasıdır, siyahının boş olması deyil | Ayrı mətn: kampaniya, tapşırıq, arxiv və axtarış |
| 6 | P2 | İdarəetmə paneli | «İndi yoxla», «Ofis ayarlarını aç» və «İdarəetmə panelini aç» eyni enli konturlu düymədir | Yoxlama və ayarlar primary, panelə keçid secondary |
| 7 | P2 | Söhbət | Təklif düymələri həb, göndər düyməsi kvadrat. Telefonda tab və təklif sözün ortasından kəsilir | Təkliflər 8px radiuslu ikinci dərəcəli düymə. Tablar 3 sütun, söz kəsilmir |
| 8 | P2 | Yazı | `ADDIM`, `OFİSİNİZ`, şöbə adları böyük hərflə və seyrək. Bir neçə ölçüdə `font-weight: 650` | Adi cümlə forması, qalınlıq 600 |
| 9 | P2 | Əməliyyat, telefon | Naviqasiya 35px və 12px şrift. Düymə hədəfi 40px-dən kiçikdir | 44px hündürlük, 14px şrift |
| 10 | P2 | Giriş və oflayn | Öz düymə CSS-i, `--font` tokeni yoxdur, radius 10–12px | Eyni `.btn.primary` və tokenlər |
| 11 | P2 | Fokus | Yaşıl düymənin üstündə yaşıl kontur az seçilir | Fokus konturu mürəkkəb rəngindədir, 2px, ofset 2px |
| 12 | P3 | Söndürülmüş düymə | Yalnız şəffaflıq. Üstünə gələndə fon yenə dəyişir | Şəffaflıq yox, solğun fon, kursor `not-allowed`, hover yox |
| 13 | P3 | Ulduzgram boş vəziyyət | Mətn ortada, çərçivəsiz | Sola düzülmüş, xəttli qutu |

## Qalan, dəyişməyən

- 3D otağın özü, personaj və işıq.
- Sehrbazın addım məzmunu və abunəlik axını. Düymə və başlıq səliqələndi, addımların məntiqi eyni qaldı.
- Canlı Google girişi bu auditdə açılmadı: mock-da açar yoxdur. Kartlar və düymələr boş vəziyyətdə yoxlanıldı.
- Kitab (`book.js`) mətni. Bu, UI xromu deyil.
- Tam klaviatura turu və avtomatik kontrast skaneri yox. Tokenlər əvvəldən AA hədəfi ilə yazılıb (`--ink-3` ən azı 4.8:1). Fokus indi mürəkkəb rəngindədir ki, yaşıl düymədə itməsin.

## Sistem

`public/css/tokens.css` rəng, boşluq, radius, şrift, kölgə. `public/css/ui.css` düymə, sahə, seçim, çip, tab, kart. Səhifələr öz düzülüşünü saxlayır, düyməni yenidən boyamır.
