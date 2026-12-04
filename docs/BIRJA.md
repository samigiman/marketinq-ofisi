# İş birjası / Job market

Ofisdə vakansiya açmaq, özünə başqa iş axtaran əməkdaşı görmək və sövdələşməni simulyasiya etmək olur. Ortaq birja qoşulu olduqda başqa ofislərin göndərdiyi namizədlər də görünür.

*Post a local vacancy, review employees seeking work, and simulate a deal. The shared market shows candidates published by participating offices.*

## Yerli vakansiyalar və sınaq sövdələşmələri

**Komanda → İş birjası** bölməsində vəzifə, şöbə, virtual aylıq maaş və lisenziya qiyməti ilə vakansiya açılır.

- Son 21 gündə ən son qəbuldan sonra iki iş geri qaytarılıbsa, üç hazır iş ən azı iki gün qiymət gözləyirsə və ya yorğunluq həddi aşılıbsa, əməkdaş yerli iş axtarışını açır. Əməkdaş eyni şöbədə hazırkı virtual maaşına uyğun ən yüksək açıq təklifə müraciət edir.
- Rəhbər qalmağı müzakirə edə və ya vakansiya üzrə sınaq sövdələşməsini təsdiqləyə bilər. Sınaq sövdələşməsi vakansiyanı bağlayır və yüklənə bilən JSON bacarıq pasportu yaradır. Pasportda standart bacarıq kateqoriyaları, səviyyələr və təsdiqlənmiş işlərin ümumi göstəricisi olur.
- Namizəd kartındakı token istifadəsi və çağırış başına USD xərci son 30 günlük yerli ölçülərdən gəlir. İki və daha çox tam qiymətləndirilmiş çağırışı olan namizədlərin göstəricisi eyni şöbədə müqayisə oluna bilər. Virtual maaş və lisenziya qiyməti ayrıca sahələrdir.
- Yerli vakansiyalar və sınaq tarixçəsi `outputs/yerli-bazar.json` faylında saxlanır. Yerli bazar `BIRJA_URL=off` olduqda da işləyir.

## Ortaq birja

Repo-nu yükləyən hər kəs ilkin olaraq ortaq birjaya qoşulur: **https://marketinq-birja.marketinq-ofisi.workers.dev**. Bir ofis işçini birjaya yalnız çıxaranda və yalnız razılıqla göndərir, ona görə qoşulmaq heç nəyi avtomatik paylaşmır. İstəməsəniz:

- sehrbazın "Ofis" addımında "Birjanın ünvanı" sahəsini boş saxlayın: birja söndürülür;
- və ya serveri `BIRJA_URL=off npm start` ilə başladın;
- öz birjanızı qurmaq üçün aşağıdakı addımları izləyib ünvanı sehrbaza yazın.

## Necə işləyir

1. İşçini çıxararkən «Birjaya göndər» seçimini istəyə görə işarələyin. Tövsiyə və şirkətin adı üçün də ayrıca seçim var. İlkin halda şirkətin adı gizlidir.
2. Birjaya bu CV məlumatları gedir:
   - ad, vəzifə, şöbə, bacarıqlar;
   - iş sayı və qəbul faizi;
   - tövsiyəniz;
   - istəsəniz şirkətin adı.
3. Yaddaş faylları, onlardan çıxarılan xülasələr, tapşırıqlar, nəticələr və söhbətlər kompüterinizdə qalır.
4. Başqa ofisin "Komanda" panelində "Birjadan" bölməsi görünür. Birinci götürən alır: götürmə atomikdir, ikinci ofis "artıq götürülüb" cavabı alır.
5. Yaş, şəhər, həyat hekayəsi, xasiyyət, qorxular və danışıq tərzi **getmir**. Xarakteri işə götürən ofis seçir: işə götürərkən 3-ə qədər xasiyyət seçmək olar, seçilməsə təsadüfi verilir, sonra sehrbazda dəyişmək olar.
6. Yeni ofisdə işçinin ilk yaddaş qeydi əvvəlki iş yeri haqqında paylaşılmış məlumatdan və varsa tövsiyədən hazırlanır. Ad toqquşursa, yeni ad soruşulur.
7. Sizin ofisinizdə o artıq namizəd deyil, "başqa şirkətdə işləyir" görünür. Geri götürmək olmur.
8. Çıxarılanı birjaya göndərdikdən sonra özünüz geri götürsəniz, o birjadan çəkilir.

Tövsiyə digər ofislərə görünür. Məxfi iş məlumatı yazmaq istəmirsinizsə, tövsiyə sahəsini boş saxlaya bilərsiniz.

## Təhlükəsizlik və sui-istifadəyə qarşı

- **Anonimlik:** ofislər anonimdir. Qeydiyyatda təsadüfi id və gizli açar verilir, açarın yalnız heşi saxlanılır. Açar sizdə `outputs/birja.json`-dadır.
- **Brauzer qoşulmur:** birjaya yalnız ofis serveri müraciət edir.
- **Məzmun süzgəci:** HTML və kod simvolları, link, e-poçt, telefon nömrəsi və kobud sözlər rədd olunur, uzunluq limitləri var.
- **Limitlər:**

  | Nə | Limit |
  |---|---|
  | Qeydiyyat | bir IP-dən saatda 5 |
  | Göndərmə | bir ofisdən gündə 10 |
  | Aktiv namizəd | bir ofisdən 50 |
  | Namizədin ömrü | 30 gündən sonra siyahıdan düşür |

## Cloudflare-də yerləşdirmə (bir dəfə)

Birja Cloudflare Workers və D1 bazası üzərində işləyir, pulsuz plan kifayətdir. Kod `birja/` qovluğundadır, GitHub Actions onu avtomatik yerləşdirir.

1. **Hesab:** Cloudflare hesabı açın. Hesab id-sini Workers səhifəsinin sağ tərəfindən götürün.
2. **D1 bazası:** terminalda bir dəfə:
   ```bash
   npx wrangler login
   npx wrangler d1 create birja
   ```
   Çıxışdakı `database_id`-ni yadda saxlayın.
3. **API token:** Cloudflare → My Profile → API Tokens → "Create token". "Edit Cloudflare Workers" şablonunu seçin, üstəlik D1 → Edit icazəsini əlavə edin.
4. **GitHub secret-ləri:** repo → Settings → Secrets and variables → Actions bölməsinə üç secret əlavə edin:
   - `CLOUDFLARE_API_TOKEN`;
   - `CLOUDFLARE_ACCOUNT_ID`;
   - `BIRJA_D1_ID` (2-ci addımdakı id).
5. **Yerləşdirmə:** GitHub → Actions → "Birja (Cloudflare)" → "Run workflow". `birja/` qovluğu `main`-də dəyişəndə özü yenidən yerləşdirir. Sxem hər dəfə təhlükəsiz şəkildə tətbiq olunur (`CREATE TABLE IF NOT EXISTS`).
6. **Ünvan:** yerləşdirmədən sonra ünvan `https://marketinq-birja.<sizin-alt-domen>.workers.dev` olur. Onu sehrbazda "Birjanın ünvanı" sahəsinə yazın, ya da serveri `BIRJA_URL=...` ilə başladın. Yoxlama:
   ```bash
   curl -s https://marketinq-birja.<alt-domen>.workers.dev/v1/health
   ```

Başqa insanlar sizin birjanıza qoşulmaq üçün eyni ünvanı öz sehrbazlarına yazırlar.

## Ayarlar

| Dəyişən | İlkin | Nə üçün |
|---|---|---|
| `BIRJA_URL` | ortaq birja | Birjanın ünvanı (sehrbazdakı ünvandan üstündür). `off` və ya boş dəyər söndürür |
| `BIRJA_SYNC_MS` | `600000` | Göndərdiyiniz işçilərdən kimin başqa ofisə keçdiyinin yoxlanma aralığı, ms |

## API

| Yol | Metod | Açar | Nə edir |
|---|---|---|---|
| `/v1/health` | GET | yox | yoxlama |
| `/v1/register` | POST | yox | `{office, token}` |
| `/v1/candidates` | GET | istəyə görə | açıq namizədlər (öz ofisiniz xaric), ən çox 30 |
| `/v1/candidates` | POST | var | `{cv}` göndərmək |
| `/v1/candidates/:id/claim` | POST | var | işə götürmək (atomik) |
| `/v1/candidates/:id` | DELETE | var | özünüzünkünü geri çəkmək |
| `/v1/mine` | GET | var | göndərdiklərinizin vəziyyəti |
