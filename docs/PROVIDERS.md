# Abunəliklər (provayderlər) / Subscriptions

Ofisin işçiləri sizin öz abunəliyinizlə işləyir. Server heç bir açar, şifrə və ya token saxlamır: hər xidmətə giriş onun öz CLI-si ilə olur və CLI girişi öz yerində saxlayır.

*The staff run on your own subscriptions. The server never stores keys, passwords or tokens: you sign in with each vendor's own CLI.*

| Provayder | Abunəlik | Quraşdırma | Giriş | İşçi nə edə bilir |
|---|---|---|---|---|
| Claude | Claude Pro / Max (və ya API açarı) | `npm install -g @anthropic-ai/claude-code` | `claude auth login` | **Tam kompüter:** fayl, terminal, internet axtarışı, Drive/Canva arxivi (sandbox daxilində) |
| ChatGPT | ChatGPT Plus / Pro (Codex CLI ilə) | `npm install -g @openai/codex` | `codex login` | **Mətn rejimi:** söhbət və tapşırıq mətn kimi |
| Gemini | Google hesabı / Google AI Pro (Gemini CLI ilə) | `npm install -g @google/gemini-cli` | terminalda bir dəfə `gemini`, sonra "Sign in with Google" | **Mətn rejimi** |

Quraşdırma sehrbazı (`http://localhost:5180/setup.html`, ilk açılışda özü açılır) hər provayderin vəziyyətini göstərir: quraşdırılıb, girişli, limiti dolub. Əmrləri oradan kopyalayıb terminalda işlədin, sonra "Yenidən yoxla" düyməsini basın.

## Bölgü və ehtiyat keçid

- **Avtomatik (ilkin, "üstünlük sırası"):** hamı siyahıdakı birinci girişli abunəlikdə işləyir (ilkin sıra Claude, ChatGPT, Gemini), qalanları ehtiyatdır. Sehrbazda "Bərabər bölgü" seçilsə, işdə olan işçilər qoşulu abunəliklər arasında bərabər bölünür. İşçinin provayderini sehrbazın "Komanda" addımında əl ilə də seçə bilərsiniz.
- **Ehtiyat:** provayderin limiti dolsa (`usage limit`, `quota`, `429`, `RESOURCE_EXHAUSTED`), həmin provayder 15 dəqiqəlik kənara qoyulur və iş növbəti girişli provayderdə davam edir. Giriş itsə (`not logged in`, `401`, Gemini-də çıxış kodu `41`), 5 dəqiqəlik kənara qoyulur və status yenilənir.
- Claude-dakı işçinin limiti dolsa, işi başqa provayderdə **mətn rejimində** davam edir. Bu barədə kompüterinin jurnalına qeyd yazılır.
- `AI_PROVIDERS=claude,codex`: yalnız siyahıdakı provayderlərə icazə (ilkin hamısı). Sehrbazda provayderi söndürmək də olar.

## Niyə Claude-dan başqaları yalnız mətn rejimində?

Claude Code-un sandbox-u işçini öz qovluğu ilə məhdudlaşdırır: ev qovluğunu, layihəni, açarları və qonşu işçilərin qovluqlarını oxumağa bağlayır. Codex-in `read-only` sandbox-u yazmağı bağlayır, amma **oxumağı yox**: ev qovluğunu görə bilər. Gemini CLI-nin sandbox-u ilkin olaraq söndürülüb və Docker/Podman tələb edir. Ona görə bu provayderlərə alət verilmir:

- **ChatGPT (Codex):** `codex exec --json --ephemeral --skip-git-repo-check --ignore-user-config --ignore-rules -s read-only -C <boş qovluq> -c project_doc_max_bytes=0`. Stdin bağlıdır. Model əmr işlətməyə, fayl dəyişməyə, internetə və ya MCP alətinə müraciət etməyə cəhd etsə, proses dərhal dayandırılır və cavab qəbul olunmur.
- **Gemini:** `gemini -p … -o stream-json --skip-trust --approval-mode default -e none --allowed-mcp-server-names none`. Ayrıca sistem ayarları faylı (`GEMINI_CLI_SYSTEM_SETTINGS_PATH`) daxili alətləri (`tools.core: []`), MCP-ni, uzantıları, skill-ləri, hook-ları, kontekst fayllarını (GEMINI.md), telemetriyanı və avtomatik yeniləməni söndürür. Sizin `~/.gemini` ayarlarınız və OAuth girişiniz yerində qalır. Personaj mətni `GEMINI_SYSTEM_MD` faylı ilə verilir və Gemini-nin öz əsas təlimatını əvəz edir; fayl çağırışdan sonra silinir. `NO_BROWSER=true`: giriş yoxdursa CLI gözləmir, `41` kodu ilə çıxır.
- Hər iki halda iş qovluğu boşdur, tapşırığın nəticəsini server özü fayla yazır.

Bilinən: Gemini başsız rejimdə də söhbəti `~/.gemini/tmp/` altında saxlayır, bunu söndürən ayar tapılmadı.

## Personajlar və dürüstlük

Bütün provayderlərə oyun açıq şəkildə **interaktiv hekayə** kimi təqdim olunur: oyunçu agentliyin rəhbəridir və personajların uydurma olduğunu bilir, model personajı səsləndirir. Bu çərçivə ilə gündəlik söhbətdə işçilər personajda qalır (məsələn, "robotsan?" zarafatına "robot olsaydım, səhər qəhvəsiz də işləyərdim" cavabı).

Modellərin öz dürüstlük qaydası var: oyunçu oyundan çıxıb **ciddi şəkildə** "düzünü de, süni intellektsən?" soruşsa, bəzi modellər (məsələn, Claude Sonnet) bunu təsdiq edir. Bu, modelin qaydasıdır və layihə onu aldatmağa çalışmır.

## Xərc

Claude (API açarı ilə) çağırışının qiymətini qaytarır və gündəlik limit (`COST_DAILY_USD`) ona tətbiq olunur. Abunəlik çağırışlarının (ChatGPT, Gemini, Claude Pro/Max) qiyməti yoxdur: Komanda Mərkəzində "qiymət məlumatı gəlməyib" kimi sayılır, tokenlər yenə qeyd olunur, limitə təsir etmir. Abunəliyin öz limiti dolanda ehtiyat keçid işləyir.

## Ad, cins, vəzifə

Sehrbazın "Ofis" və "Komanda" addımlarında ofisin adını, sizə necə müraciət olunacağını (ilkin "Rəhbər") və hər işçinin adını, cinsini və vəzifəsini dəyişə bilərsiniz. Köhnə ad işçilərin həyat hekayələrində və ofisin tarixçəsində Azərbaycan dilinin ahəng qanununa uyğun şəkilçi ilə əvəz olunur ("Muradla" → "Kamalla", "Elvinə" → "Turala"). Ayarlar `outputs/ofis.json`-da saxlanır. Əvvəlki xatirələrdəki köhnə adlar dəyişmir: işçi keçmiş söhbətləri köhnə adla xatırlaya bilər.

## Google Drive-a yeni fayl

Nəticə pəncərəsindəki "Drive-a göndər" düyməsi nəticəni Google Drive-da **yeni** sənəd (Doc) və ya cədvəl (Sheet, nəticədəki ilk markdown cədvəlindən) kimi yaradır. Fayl "<Şirkət> ofisi" qovluğuna düşür; qovluq yoxdursa yaradılır. Bu addımda Claude-a yalnız iki alət verilir: qovluq axtarmaq və yeni fayl yaratmaq. Mövcud faylları dəyişmək, silmək, köçürmək və paylaşmaq alətləri gizlədilir. Drive-ı oxumaq tapşırıqdakı "Ortaq arxiv" seçimi ilə olur (yalnız oxuma). Hər ikisi yalnız Claude abunəliyi ilə və Claude-da Google Drive connector-u qoşulubsa işləyir.

## Bir düymə ilə qoşulma

Sehrbazın "Abunəliklər" addımında "Quraşdır" düyməsi `npm install -g <paket>` işlədir, "Daxil ol" isə CLI-nin öz girişini başladır (Claude və ChatGPT brauzeri özləri açır; brauzer açılmasa link göstərilir; Gemini üçün macOS-da Terminal pəncərəsi açılır). Əmrlər sabitdir, yalnız bu kompüterdən çağırılır; server şifrə və ya token görmür. npm qlobal qovluğa yazmağa icazə vermirsə, sehrbaz terminal əmrini göstərir.
