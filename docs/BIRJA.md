# İş birjası / Job market

Bu oyunu oynayan ofislər arasında ortaq namizəd siyahısı. Bir ofisdən çıxarılan işçini (Rəhbər razı olsa) başqa ofis işə götürə bilir.

*A shared candidate list between offices: a person fired in one office can be hired by another, if the boss agrees.*

## Ortaq birja

Repo-nu yükləyən hər kəs ilkin olaraq ortaq birjaya qoşulur: **https://marketinq-birja.marketinq-ofisi.workers.dev**. Bir ofis işçini birjaya yalnız çıxaranda və yalnız razılıqla göndərir, ona görə qoşulmaq heç nəyi avtomatik paylaşmır. İstəməsəniz:

- sehrbazın "Ofis" addımında "Birjanın ünvanı" sahəsini boş saxlayın: birja söndürülür;
- və ya serveri `BIRJA_URL=off npm start` ilə başladın;
- öz birjanızı qurmaq üçün aşağıdakı addımları izləyib ünvanı sehrbaza yazın.

## Necə işləyir

1. İşçini çıxaranda dialoq soruşur: "Birjaya göndər?" (hər dəfə soruşulur). Tövsiyə yazmaq və şirkətin adını göstərməmək olar.
2. Birjaya işçinin **xarakteri yox, bacarıq bazası** gedir:
   - ad, vəzifə, şöbə, bacarıqlar;
   - peşəkar baxışı (bir cümlə, məs. "SEO-da səbir lazımdır");
   - iş sayı və qəbul faizi;
   - tövsiyəniz;
   - istəsəniz şirkətin adı;
   - işçinin öyrəndiklərinin qısa xülasəsi. Xülasəni ucuz model yazır, sonra şirkət, Rəhbər, müştəri və həmkar adları, link, e-poçt və telefon avtomatik silinir.
3. Yaddaş faylları, tapşırıqlar, nəticələr və söhbətlər **getmir**, onlar sizin kompüterinizdə qalır.
4. Başqa ofisin "Komanda" panelində "Birjadan" bölməsi görünür. Birinci götürən alır: götürmə atomikdir, ikinci ofis "artıq götürülüb" cavabı alır.
5. Yaş, şəhər, həyat hekayəsi, xasiyyət, qorxular və danışıq tərzi **getmir**. Xarakteri işə götürən ofis seçir: işə götürərkən 3-ə qədər xasiyyət seçmək olar, seçilməsə təsadüfi verilir, sonra sehrbazda dəyişmək olar.
6. Yeni ofisdə işçinin yaddaşı belə başlayır: "Əvvəl X şirkətində işləyirdim, oradan çıxarıldım", öyrəndikləri və tövsiyə. Ad toqquşursa, yeni ad soruşulur.
7. Sizin ofisinizdə o artıq namizəd deyil, "başqa şirkətdə işləyir" görünür. Geri götürmək olmur.
8. Çıxarılanı birjaya göndərdikdən sonra özünüz geri götürsəniz, o birjadan çəkilir.

Qeyd: xülasədə ad silmə tam təminat deyil. Model başqa sözlə də şirkətə aid detal yaza bilər. Narahatsınızsa, birjaya göndərməyin və ya tövsiyə sahəsini boş saxlayın.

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
