// Ofisin kitabı: oyunun içində oxunan hekayə və bələdçi. Stil: css/ofis.css (#book).
// Fəsillər sadə HTML-dir; komanda fəsli team.js-dən avtomatik qurulur.

import { DEPTS, TEAM, PIPE, PERSONAS, WORLD } from './team.js';
import { icon, initDialog, openDialog } from './js/util.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const teamChapter = () => Object.entries(DEPTS).map(([k, d]) => `
  <h3>${esc(d.name)}</h3>
  <div class="bk-team">${TEAM.filter(t => t.dept === k).map(t => {
    const p = PERSONAS[t.id] || {};
    return `<div class="bk-person"><div>
      <b>${esc(t.name)}</b>, ${p.age} · ${esc(p.from || '')}<br><small>${esc(t.role)}</small>
      <p>${esc(p.bio || '')}</p><p><i>${esc(p.view || '')}</i></p><p>${esc(p.ties || '')}</p></div></div>`;
  }).join('')}</div>`).join('');

export const CHAPTERS = [
  { id: 'xos', title: 'Xoş gəlmisiniz', html: () => `
    <p class="bk-lead">${esc(WORLD.company)} ${WORLD.profile?.kind ? `kiçik bir şirkətdir (${esc(WORLD.profile.kind.toLowerCase())})` : 'kiçik bir marketinq agentliyidir'}. ${TEAM.length} nəfər burada işləyir, siz isə onun rəhbərisiniz.</p>
    <p>Hər masada oturan adamın öz tarixi var: haradan gəlib, bu işə necə düşüb, evdə onu kim gözləyir, iki ildən sonra harada olmaq istəyir.
    Hərənin iş haqqında öz fikri var. Siz zəif ideya təklif etsəniz, bunu deyəcəklər. Kimin kimlə dost olduğunu, kimin kimlə mübahisə etdiyini söhbətlərdə görəcəksiniz.</p>
    <p>Kameranı istədiyiniz yerə aparın, kiminsə yanına gedin və danışın. Ona tapşırıq verin və ya bütün komandanı bir kampaniyaya qoşun.
    Gördükləri iş və sizinlə söhbətlər yaddaşlarında qalır.</p>
    <p>Kompüterdə kameranı klaviatura ilə gəzdirə bilərsiniz: <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> və ya oxlar sürüşdürür, <kbd>Q</kbd> və <kbd>E</kbd> fırladır, <kbd>Shift</kbd> sürətləndirir.</p>
    <div class="bk-note">Kitabı sağdakı İdarəetmə panelinin Ayarlar bölməsindən və ya <kbd>?</kbd> ilə aça bilərsiniz.</div>` },

  { id: 'agentlik', get title() { return WORLD.profile?.kind ? 'Şirkət' : 'Agentlik'; }, html: () => `
    <p class="bk-lead">${esc(WORLD.place)}.</p>
    ${WORLD.story.map(p => `<p>${esc(p)}</p>`).join('')}` },

  { id: 'komanda', title: 'Komanda', html: () => `
    <p class="bk-lead">${TEAM.length} nəfər, ${Object.keys(DEPTS).length} şöbə.</p>${teamChapter()}` },

  { id: 'gun', title: 'Bir iş günü', html: () => `
    <p class="bk-lead">Ofis Bakı vaxtına uyğundur. İş günləri növbə 09:00–19:00 aralığındadır. Gecə altı əməkdaş yuxarıdakı sakit otaqlarda dincələ bilir. Yerlər dolanda qalan əməkdaşlar ofisdən çıxır.</p>
    <ul>
      <li><b>Masada iş:</b> hər kəs öz işini görür. Adının üstündə nə etdiyi və irəliləyiş xətti görünür.</li>
      <li><b>Həmkara sual:</b> durub başqasının masasına gedir, sual verir, cavab alır.</li>
      <li><b>Fasilə:</b> mətbəx, divan, pəncərə önü.</li>
      <li><b>Müzakirə:</b> aşağıdakı <b>Rəhbər</b> düyməsində <b>Müzakirə</b> seçin. Rəhbər mövzuya uyğun işçiləri görüş masasına çağırır, müzakirəni aparır və yekun təklif yazır.</li>
      <li><b>Kompüter:</b> tapşırıq alan personaj öz kompüterində işləyir. Masasındakı monitorda terminalı görünür.</li>
    </ul>
    <p>Arxa divarda tapşırıq lövhəsi və ən son yüklənmiş KPI hesabatının ekranı var.</p>` },

  { id: 'rehber', title: 'Necə idarə etməli', html: () => `
    <h3>Kamera</h3>
    <ul><li>Soldakı <b>Bina</b> düyməsindən (telefonda <b>Daha çox</b>) binanın çölünü, aşağı ofisi və ikinci mərtəbədəki mətbəx və istirahət sahəsini seçin.</li><li>Sürükləyərək kameranı fırladın. Təkər, iki barmaq və ya aşağıdakı <b>+</b> və <b>−</b> düymələri ilə yaxınlaşıb uzaqlaşın.</li><li>Klaviaturada <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> və ya oxlar kameranı baxdığı istiqamətə görə ofis boyunca sürüşdürür, <kbd>Q</kbd> və <kbd>E</kbd> fırladır, <kbd>+</kbd> və <kbd>−</kbd> yaxınlaşdırır. <kbd>Shift</kbd> basılı olanda daha sürətli gedir.</li><li>Kamera alətlərindəki <b>Ofisdə gəz</b> düyməsini seçin və ya <kbd>V</kbd> basın. Klaviaturada oxlar və ya <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> ilə (<kbd>Q</kbd>/<kbd>E</kbd> dönür), telefonda ekrandakı istiqamət düymələri ilə hərəkət edin. Ətrafa baxmaq üçün ekranı sürüşdürün.</li><li><kbd>F</kbd> və ya kamera alətlərindəki <b>Tam ekran</b> düyməsi ilə tam ekrana keçin (telefonda <b>Daha çox</b> bölməsində).</li></ul>
    <h3>Komanda</h3>
    <p>Aşağıdakı <b>Komanda</b> düyməsi siyahını açır: orada hər kəsin nə etdiyi görünür. <b>Söhbət</b> son danışdığınız işçini açır. İşçini seçəndə sağda paneli açılır. Səhnədə işçinin özünə klikləmək və ya yaxınlaşanda <kbd>Enter</kbd> basmaq da olar.</p>
    <h3>Rəhbər masası</h3>
    <p>Aşağıdakı <b>Rəhbər</b> düyməsi (telefonda <b>Daha çox</b> bölməsində) üç işi bir yerdə verir: <b>İşi böl</b> (rəhbər işi 2–4 nəfərə bölür, sonra birləşdirir), <b>Müzakirə</b> (rəhbər iştirakçıları özü seçir və aparır) və <b>Kampaniya</b>. Altdakı <b>Heyəti idarə et</b> siyahısında kimin nə etdiyi görünür, oradan işçi ilə söhbət açmaq, onun öyrənmə və kompüter bölməsinə keçmək, işə götürmək və ya çıxarmaq olar.</p>
    <h3>Yekun otağı</h3>
    <p><b>Yekun</b> düyməsi bütün böyük işlərin nəticəsini bir yerdə göstərir: komanda işi, müzakirə və kampaniya. Hər kartda kim apardı, kim qatıldı, iş nə vəziyyətdədir və <b>Yekunu aç</b> düyməsi var. Gedən müzakirəni buradan dayandırmaq, yarımçıq komanda işini rəhbərə yenidən böldürmək olar. Ayrı sənədlər və şəkillər qonşu bölmələrdədir.</p>
    <p>Agent bazarı Komanda panelində, iş birjasının yanındadır. Model və API, müştərilər və ofisin öyrənməsi <b>İdarəetmə → Ayarlar</b> bölməsindədir.</p>
    <h3>Personaj paneli</h3>
    <ul>
      <li><b>Söhbət:</b> canlı yazışma.</li>
      <li><b>Tapşırıq:</b> iş vermək, bu gün görülən işlər, hazır nəticələr.</li>
      <li><b>Kompüter:</b> onun faylları və terminalı. Masasındakı monitora klik etsəniz böyük pəncərədə açılır.</li>
      <li><b>Fikirlər:</b> işçinin sualı, oxuduğu mənbələr, şəxsi fikri və növbəti sualı. Paylaşdığı qeydi Ulduzgram-da aça bilərsiniz.</li>
      <li><b>Yaddaş:</b> sizinlə söhbətlərdən və işlərdən yadında qalanlar.</li>
      <li><b>Bacarıqlar:</b> öyrəndikləri, səviyyə, inkişaf və simulyasiya maaşı. <b>Bilik öyrət</b> ilə öz dərsinizi əlavə edin.</li>
    </ul>
    <h3>Söhbətdə göstəriş vermək</h3>
    <p>Söhbətdə adi dillə deyin, işçi bunu edir. Nə baş verdiyi cavabın altında qısa sətirlə görünür.</p>
    <ul>
      <li><b>İşçiyə «bunu hazırla»:</b> özü işə başlayır.</li>
      <li><b>Direktora «X-ə tapşır ki…»:</b> işi ona ötürür, yanına gedib deyir, o da işə başlayır. <b>Gedişata bax</b> onun Tapşırıq bölməsini açır.</li>
      <li><b>«X-dən soruş»:</b> gedib soruşur, cavabı sizə söhbətdə deyir.</li>
      <li><b>«İclas topla»:</b> iclas başlayır, komanda görüş yerinə keçir.</li>
      <li><b>«X-i işdən çıxart» və ya «X-i işə götür»:</b> təsdiq kartı çıxır, son qərar sizindir. <b>Çıxar</b> adi işdən çıxarma pəncərəsini açır.</li>
    </ul>
    <h3>Heyət</h3>
    <ul>
      <li><b>Müsahibə:</b> Komanda siyahısında namizədin yanındakı <b>Müsahibə</b> düyməsi. İşə götürməzdən əvvəl ona 20-yə qədər sual verə bilərsiniz. İşə götürsəniz, bu söhbət yadında qalır.</li>
      <li><b>İstefa:</b> yorğunluğu və narazılığı yığılan işçi ərizə yazır; ərizələr sağdakı Ofis panelində görünür. <b>Saxla</b> bassanız qalır və 3 gün yenidən yazmır. <b>Qəbul et</b> bassanız gedir, sonra onu yenidən işə götürmək olar. Direktor ərizə yazmır.</li>
      <li><b>Qeybət:</b> işçilər bəzən yanlarında olmayan həmkar haqqında danışır. Jurnalda görürsünüz, o isə bundan xəbər tutmur.</li>
    </ul>
    <h3>Öyrənmə və bacarıqlar</h3>
    <ul>
      <li>İşçilər boş vaxtında öz kompüterində internetdə araşdırır və öyrəndiyini qeyd kimi yazır. Qeyd kompüterindəki <code>bacariqlar/</code> qovluğunda qalır, sonrakı işlərində ondan istifadə edir.</li>
      <li>Hər bacarığın 1-dən 5-ə qədər səviyyəsi var. Eyni mövzunu təkrar öyrənmək və o sahədə iş görmək səviyyəni artırır.</li>
      <li>Panelindəki <b>Bacarıqlar</b> bölməsində mövzu yazıb <b>Öyrənsin</b> basa bilərsiniz; boş saxlasanız, peşəsinə uyğun mövzunu özü seçir.</li>
      <li>Gündəlik limit var: ofis bir gündə yalnız bir neçə dəfə öyrənir. Bu, Claude abunəliyi ilə işləyən işçilərdə olur.</li>
    </ul>
    <h3>Klaviatura</h3>
    <dl class="bk-keys">
      <dt><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, oxlar</dt><dd>kameranı sürüşdür (<kbd>Shift</kbd> ilə sürətli)</dd>
      <dt><kbd>Q</kbd> / <kbd>E</kbd></dt><dd>kameranı fırlat</dd>
      <dt><kbd>+</kbd> / <kbd>−</kbd></dt><dd>yaxınlaş / uzaqlaş</dd>
      <dt><kbd>V</kbd></dt><dd>ofisdə gəz (göz səviyyəsində)</dd>
      <dt><kbd>B</kbd></dt><dd>bina və komanda</dd>
      <dt><kbd>M</kbd></dt><dd>idarəetmə, növbə və ayarlar</dd>
      <dt><kbd>J</kbd> və ya <kbd>]</kbd></dt><dd>növbəti işçini seç</dd>
      <dt><kbd>K</kbd> və ya <kbd>[</kbd></dt><dd>əvvəlki işçini seç</dd>
      <dt><kbd>Enter</kbd></dt><dd>yaxındakı işçi ilə danış</dd>
      <dt><kbd>Esc</kbd></dt><dd>pəncərəni, sonra paneli bağla</dd>
      <dt><kbd>?</kbd></dt><dd>bu kitabı aç</dd>
      <dt><kbd>Tab</kbd></dt><dd>düymələr və sahələr arasında keç; pəncərə açıqdırsa fokus onun içində qalır</dd>
    </dl>
    <p class="hint">Yazı sahəsində olanda hərflər və <kbd>?</kbd> yazı kimi qəbul olunur, qısayol və kamera düymələri işləmir.</p>` },

  { id: 'kampaniya', title: 'Kampaniya', html: () => `
    <p class="bk-lead"><b>Kampaniya</b> düyməsi ilə brifi yazın, heyəti yoxlayın və təsdiqləyin. Sonra komanda işi mərhələ-mərhələ təhvil verir.</p>
    <ol class="bk-pipe">${PIPE.map(s => { const t = TEAM.find(x => x.id === s.id); return `<li><b>${esc(t.name)}</b> (${esc(t.role)}): ${esc(s.task)}, nəticə: ${esc(s.out)}</li>`; }).join('')}</ol>
    <p>Gedişat sağ paneldə görünür. Buraxılan mərhələlər yekun sənəddə ayrıca göstərilir və kampaniya yarımçıq işarələnir.</p>` },

  { id: 'perde', title: 'Pərdə arxası', html: () => `
    <p class="bk-lead">Bu hissə oyunçu üçündür, personajlar bundan xəbərsizdir: hər birinin cavabını sizin Claude, ChatGPT və ya Gemini abunəliyiniz yazır.</p>
    <ul>
      <li>Brauzer yalnız animasiya və interfeysi çəkir. Gəzmək, söhbət balonları, görüşlər <b>pulsuzdur</b>: abunəliyə heç bir sorğu getmir.</li>
      <li>Siz danışanda, tapşırıq verəndə və ya kampaniya başladanda kiçik Node server (<code>server.mjs</code>) qoşduğunuz abunəliyin CLI-sini çağırır: Claude (<code>claude -p</code>, tam kompüter), ChatGPT (<code>codex exec</code>) və ya Gemini (<code>gemini -p</code>), son ikisi yalnız mətn rejimində.</li>
      <li>Söhbət sürətli və ucuz modellə (<code>haiku</code>), iş daha güclü modellə (<code>sonnet</code>) gedir.</li>
      <li>Söhbət alətsizdir. Tapşırıqda personaj öz kompüterində (sandbox qovluğunda) fayl yaradır və əmr işlədir: yalnız öz qovluğuna yazır, ev qovluğunuzu və başqalarının qovluğunu görmür. Claude ilə işləyən işçi internetdə axtarış edib saytları oxuya bilir (server <code>WEB=0</code> ilə başladılsa, bu bağlanır).</li>
      <li>Server yalnız <code>127.0.0.1</code>-də dinləyir. İstifadəçi hook-ları, plugin-ləri və MCP serverləri yüklənmir.</li>
    </ul>
    <p>İdarəetmə panelində rejim görünür. <b>Canlı</b> qoşulmuş abunəliklərlə işləyir, <b>Demo</b> nümunə cavablar verir, <b>Simulyasiya</b> server olmadan səhnəni göstərir.</p>
    <p>Hamı eyni abunəlikdədirsə, işçilərin "beyni" eynidir: onları fərqləndirən xarakter, xasiyyət, yaddaş və peşədir. Abunəlikləri qarışdırsanız, düşüncə tərzi də fərqlənir. Claude ilə işləyən işçi tapşırığı addım-addım həll edir (plan qurur, yazır, yoxlayır, düzəldir), ChatGPT və Gemini ilə işləyən bir dəfəyə cavab yazır.</p>` },

  { id: 'ayarlar', title: 'Ayarlar', html: () => `
    <p class="bk-lead">${esc(WORLD.company)} sizin öz abunəliklərinizlə işləyir. Adları, şirkətin hekayəsini və ofisin görünüşünü özünüz seçirsiniz.</p>
    <ul>
      <li><b>Abunəliklər:</b> Claude, ChatGPT (Codex CLI) və Gemini CLI. Ayarlarda hər birinin yanında bir düymə var: <b>Quraşdır</b> proqramı bu kompüterə qoyur, <b>Daxil ol</b> brauzerdə həmin xidmətin öz giriş səhifəsini açır (Gemini üçün macOS-da Terminal pəncərəsi açılır, orada «Sign in with Google» seçilir). Hazır olanda yanında <b>Qoşulub</b> yazılır. Ofis şifrə və ya açar görmür və saxlamır. Əmrləri özünüz işlətmək istəsəniz, «Əl ilə (texniki)» bölməsində var.</li>
      <li><b>Kim harada:</b> Claude ilə işçi tam kompüterdə işləyir (fayl, terminal, internet axtarışı); ChatGPT və Gemini ilə yalnız mətn rejimində. Avtomatik rejimdə hamı siyahıdakı birinci qoşulu abunəlikdə işləyir, qalanları ehtiyatdır: limit dolsa iş növbətiyə keçir. «Bərabər bölgü» seçmək də olar.</li>
      <li><b>Şirkət:</b> sahəniz, nə etdiyiniz, şəhər, ofisin yeri, qısa tarixçə, müştərilər, brend və ton. İşçilər danışanda və iş görəndə buna əsaslanır. Hamısı istəyə görədir: boş qalsa, ofis öz hekayəsi ilə işləyir.</li>
      <li><b>Görünüş:</b> səkkiz hazır interyer (İsti studiya, Ağ minimal, Loft kərpic, Yaşıl ofis, Tünd studiya və s.) bir kliklə divarı, döşəməni, masaları, stulları, bitkiləri, işığı və əsas rəngi qurur; sonra hər birini ayrıca dəyişmək olar. «Bayram bəzəyi» bölməsində Yeni il, Novruz və ya ad günü bəzəyi seçilir; «Təqvimə görə» seçsəniz, ofis bayram vaxtı özü bəzənir. Loqo (PNG, JPEG və ya WebP, ən çox 1 MB) ofisin divarında, adın yanında görünür. Sağdakı önizləmə dəyişdikcə yenilənir.</li>
      <li><b>Xarakter:</b> Komanda addımında hər işçinin «Görünüş və xasiyyət» bölməsi var: dəri, saç rəngi, saç düzümü, aksesuar, geyim rəngi və 3-ə qədər xasiyyət (sakit, zarafatcıl, analitik və s.). Xasiyyət onun danışıq tərzini də dəyişir, həyat hekayəsi isə qalır. «Təsadüfi görünüş» müxtəliflik üçündür.</li>
      <li><b>Real işçilər və iş qovluğu:</b> Komanda addımında sətrə basıb işçinin adını, şəhərini, yaşını və «Haqqında» məlumatını yazırsınız. Adı dəyişdirilən işçinin hazır həyat hekayəsi işlənmir: şəhəri və məlumatı yazmasanız, neytral qalır. Şirkət addımında Google Drive-dan iş qovluğu seçilir: işçilər sənədlərə oradan baxır, hazır işləri də ora göndərir.</li>
      <li><b>Adlar və şöbələr:</b> ofisin adı, sizin adınız (indi işçilər sizə «${esc(WORLD.boss)}» deyir), hər işçinin adı, cinsi, vəzifəsi və şöbəsi. Söhbətlərdə və hekayədə adlar şəkilçisi ilə birlikdə dəyişir.</li>
      <li><b>Yeni işçilər:</b> ofisdəki boş masalar qədər yeni adam əlavə etmək olar: ad, vəzifə, şöbə, qısa tərcümeyi-hal, bacarıqlar, görünüş və xasiyyət. Onlar dərhal işə götürülmür: Komanda siyahısında namizədlər arasında görünürlər, istəsəniz <b>İşə götür</b> basırsınız.</li>
      <li><b>İş birjası:</b> ayrı-ayrı adamların ofisləri arasında ortaq namizəd siyahısı. Ofis ilkin olaraq ortaq birjaya qoşulur; ünvanı Komanda addımındakı «Əlavə ayarlar»da dəyişmək və ya boş saxlayıb söndürmək olar.
        Kimisə işdən çıxaranda hər dəfə soruşulur: birjaya göndərilsinmi, tövsiyəniz nədir, şirkətin adı görünsünmü. Birjaya xarakter yox, <b>bacarıq bazası</b> gedir: ad, vəzifə, bacarıqlar, peşəkar baxışı, gördüyü tapşırıqların sayı, tövsiyəniz və öyrəndiklərinin qısa xülasəsi (şirkət, müştəri və insan adları çıxarılır). Yaşı, həyat hekayəsi və xasiyyəti getmir; yaddaşı, tapşırıqları və söhbətləri ofisdə qalır.
        Başqa ofislərin çıxardığı işçilər Komanda siyahısının sonunda, «Birjadan» bölməsindədir: <b>İşə götür</b> basırsınız, boş masa varsa o ofisə gəlir (adı ofisdəki kiminsə adı ilə eynidirsə, yeni ad soruşulur). Xarakterini siz verirsiniz: seçməsəniz təsadüfi iki xasiyyət alır, sonra Ayarlarda dəyişə bilərsiniz. Sizin göndərdiyiniz işçini başqa ofis götürsə, siyahıda «Başqa şirkətə keçənlər» altında görünür və onu artıq geri götürmək olmur.</li>
      <li><b>Drive-a göndərmək:</b> hazır işi açanda pəncərənin altında <b>Drive-a göndər</b> var: Sənəd (Doc) və ya Cədvəl (Sheet). Cədvəl üçün nəticədə cədvəl olmalıdır. Ofis Google Drive-da yalnız «${esc(WORLD.company)} ofisi» qovluğunda <b>yeni</b> fayl yaradır, mövcud fayllarınızı dəyişmir və silmir. Bu, Claude abunəliyi ilə işləyir.</li>
      <li><b>Şəkil hazırla:</b> işçinin panelində, «Tapşırıq» bölməsində. Nə lazım olduğunu yazırsınız, növü (<b>Vektor dizayn</b> və ya <b>Foto</b>) və formatı (Post 1:1, Story 9:16, Banner 16:9) seçirsiniz. Vektor dizaynı işçi özü çəkir: mətnli poster, banner, elan üçün uyğundur və SVG, PNG kimi yüklənir. Foto real görünüşlü şəkildir: ChatGPT abunəliyi və ya Ayarlardakı şəkil açarı (OpenAI, Gemini) ilə yaradılır, heç biri yoxdursa bu seçim bağlı olur. Hazır şəkillər aşağıdakı <b>İşlər</b> düyməsində, «Şəkillər» bölməsindədir, fayllar isə <code>outputs/sekiller/</code> qovluğunda. Şəkli açıb <b>Drive-a göndər</b> bassanız, o, Google Drive-da «${esc(WORLD.company)} ofisi / Şöbənin adı» qovluğuna düşür.</li>
      <li><b>Telefondan giriş:</b> ilkin halda bağlıdır. Sağdakı Ofis panelinin sonunda <b>Telefondan giriş</b> var. Orada iki ayrı şifrə yaradılır: <b>Ulduzgram şifrəsi</b> ilə yalnız komandanın lentinə baxmaq olur (giriş adı <code>rehber</code>), <b>ofis şifrəsi</b> ilə telefondan ofisə baxmaq, danışmaq, iş vermək və işə götürmək olur. Şifrə bir dəfə göstərilir, ona görə dərhal yadda saxlayın. Sonra <b>Linki aç</b> basın və çıxan ünvanı telefona göndərin: link yalnız bu kompüter və ofis açıq olanda işləyir, ofis yenidən başlayanda yeni link yaranır. Ayarlar, abunəliklər və Drive yalnız ofisin kompüterində qalır. Telefonda «Əsas ekrana əlavə et» seçsəniz, ofis proqram kimi açılır.</li>
      <li><b>Yeniləmə:</b> yeni versiya çıxanda yuxarıda <b>Yeniləmə var</b> görünür. Ona basın: nə dəyişdiyini görəcəksiniz. <b>Yenilə</b> kodu endirir və ofis özü yenidən başlayır (<code>npm start</code> və ya <code>npm run app</code> ilə işə salınıbsa). Ayarlar, yaddaş və fayllar yerində qalır. Əl ilə yeniləmək üçün: <code>git pull</code>, sonra <code>npm ci</code>, sonra serveri yenidən başladın. Avtomatik yoxlamanı <code>UPDATE_CHECK=0</code> söndürür; Ofis panelinin sonundakı <b>Yeniləməni yoxla</b> ilə özünüz də yoxlaya bilərsiniz.</li>
      <li><b>Sonra dəyişmək:</b> sağdakı Ofis panelində <b>Ayarlar</b> düyməsi və ya <code>/setup.html</code> səhifəsi. Seçimlər <code>outputs/ofis.json</code> faylında saxlanır.</li>
    </ul>` },

  { id: 'yaddas', title: 'Yaddaş və Ruflo', html: () => `
    <p class="bk-lead">Personajların xatirələri <b>Ruflo</b>-nun yaddaşında (AgentDB) saxlanır.</p>
    <ul>
      <li>Hər söhbətdən və hər bitən işdən sonra personajın öz bölməsinə (<code>ofis-&lt;ad&gt;</code>) qısa xatirə yazılır.</li>
      <li>Danışanda mövzuya uyğun xatirələr <b>semantik axtarışla</b> tapılır və personaja "yadına düşür".</li>
      <li>Ehtiyat üçün hər xatirə <code>yaddas/&lt;ad&gt;.jsonl</code> faylına da yazılır.</li>
      <li>Yaddaşı silmək ofisi "ilk günə" qaytarır: <code>yaddas/</code> qovluğunu silin.</li>
    </ul>
    <div class="bk-note">Ofis Ruflo-nu yalnız yaddaş üçün işlədir: o, <code>yaddas/</code> qovluğunda, Claude mühit dəyişənləri olmadan işə salınır,
    ona görə başqa layihələrin Ruflo qurulumuna qarışmır.</div>` },

  { id: 'qaydalar', title: 'Hüdudlar', html: () => `
    <ul>
      <li>Dizaynerlər vektor dizayn və foto hazırlayır. Video və musiqi hələ yalnız ssenari və strukturdur: hazır fayl yaradılmır.</li>
      <li>Divardakı ekran Komanda Mərkəzinə yüklənmiş son KPI hesabatını göstərir.</li>
      <li>Personajlar rəqəm uydurmamağa çalışır, data yoxdursa bunu deyirlər. Yenə də nəticələri yoxlayın.</li>
      <li><b>Komanda Mərkəzi:</b> sağ panelin Ayarlar bölməsindən və ya jurnalın <b>Mərkəz</b> düyməsindən açılır. Hazırkı fəaliyyət, bu günkü xərc, son xətalar və hadisələr burada görünür. Canlı rejimdə iş xərci üçün <code>COST_DAILY_USD</code>, Ulduzgram üçün <code>SOCIAL_BUDGET_USD</code> tətbiq olunur.</li>
      <li><b>Ulduzgram şəkilləri:</b> işçi post paylaşanda ofisdən real kadr çəkir: selfi, masası, komanda və ya Mırmır. Kadr bu pəncərədəki 3D ofisdən götürülür, ona görə ofis səhifəsi açıq olanda işləyir; bağlıdırsa post sadə illüstrasiya ilə çıxır.</li>
      <li><b>Öz dünyası: yeni məkanlar.</b> <b>Bina → Tikinti</b> panelində ofisin ətrafındakı boş sahələr görünür. Siz (paneldə və ya söhbətdə: «ofisin yanında kafe tikək») və ya işçinin özü yeni məkan təklif edir: studiya, kafe, podkast studiyası, park, kitabxana və s. Qəbul etsəniz, məsul işçi öz kompüterində real nümunələrə baxır, <code>tikinti/</code> qovluğuna qısa layihə yazır və bina binanın çölündə iskələdən dama qədər ucalır. Ad lövhəsinə basın: hekayəsi, kim tikib, adını dəyişmək və sökmək. İlkin olaraq gündə ən çox 2 tikinti (<code>WORLD_DAILY</code>), eyni anda biri.</li>
      <li><b>Təkliflər:</b> işçilər bəzən özləri sizə qısa təklif yazır, təxminən bir neçə saatdan bir, gündə ən çox 3 dənə, və heç vaxt gündəlik xərc limitinin yarısından çox xərcləmirlər. Ofis panelindəki «Təkliflər» bölməsində <b>Qəbul et</b> o işçiyə iş verir, <b>Saxla</b> təklifi indilik kənara qoyur. Bunu söndürmək üçün server <code>INITIATIVE=0</code> ilə başladılır.</li>
      <li>Canlı kampaniyada hər icra olunan mərhələ abunəliyə ayrıca sorğudur.</li>
      <li><code>company.md</code> faylına şirkət məlumatını yazsanız, bütün komanda onu bilər.</li>
    </ul>
    <p>Layihə açıq mənbəlidir. Töhfə vermək istəyirsinizsə, <code>CONTRIBUTING.md</code> faylına baxın.</p>` },
];

/* ---------------- pəncərə ---------------- */
document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg" id="book" aria-label="Ofisin kitabı"><nav aria-label="Fəsillər"><h2>Ofisin kitabı<small>${esc(WORLD.company)} · ${esc(WORLD.floor)}</small></h2>
  ${CHAPTERS.map(c => `<button type="button" data-ch="${c.id}">${esc(c.title)}</button>`).join('')}</nav><article id="bkBody" tabindex="-1"></article></dialog>`);

const root = document.getElementById('book'), body = document.getElementById('bkBody');
function show(id) {
  const i = Math.max(0, CHAPTERS.findIndex(c => c.id === id)), c = CHAPTERS[i];
  root.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.ch === c.id));
  const prev = CHAPTERS[i - 1], next = CHAPTERS[i + 1];
  body.innerHTML = `<button class="bk-x iconbtn" id="bkX" type="button" data-close aria-label="Bağla">${icon('x')}</button><h1>${esc(c.title)}</h1>${c.html()}
    <div class="bk-foot"><span>${prev ? `<button class="btn" type="button" data-go="${prev.id}">${icon('arrowl', 16)}${esc(prev.title)}</button>` : ''}</span>
    <span>${next ? `<button class="btn" type="button" data-go="${next.id}">${esc(next.title)}${icon('arrowr', 16)}</button>` : '<button class="btn primary" type="button" data-close>Ofisə qayıt</button>'}</span></div>`;
  body.scrollTop = 0;
  body.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => show(b.dataset.go)));
}
root.querySelectorAll('nav button').forEach(b => (b.onclick = () => show(b.dataset.ch)));
initDialog(root);

export function openBook(id = 'xos', opener = document.activeElement) { show(id); openDialog(root, opener); try { localStorage.setItem('ofis-book-seen', '1'); } catch {} }
export function closeBook() { root.close(); }
export const bookSeen = () => { try { return localStorage.getItem('ofis-book-seen') === '1'; } catch { return true; } };
