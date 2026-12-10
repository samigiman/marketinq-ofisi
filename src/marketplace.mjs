import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const BUNDLE_FORMAT = 'marketinq-hq-agent-v1';

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

function makeHttpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function cleanStr(val) {
  return val == null ? '' : String(val).trim();
}

function slugify(input) {
  const mapped = String(input || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return mapped.slice(0, 48) || 'agent';
}

function deepClone(val) {
  return val == null ? val : JSON.parse(JSON.stringify(val));
}

/* ---------------- 6 Hazır Təlimli Mütəxəssis Agent ---------------- */

const SEED_LISTINGS = [
  {
    id: 'tiktok-prod',
    author: 'Ulduz Marketinq Akademiyası',
    priceLabel: 'Pulsuz · Pre-trained',
    pitch: 'İlk 3 saniyədə diqqəti tutan viral TikTok və Reels ssenariləri, trend audio hook-lar və UGC istehsal sistemi ilə orqanik baxışları qat-qat artırın.',
    initialLevel: 4,
    initialXp: 360,
    agent: {
      id: 'tiktok-prod',
      name: 'Nərgiz',
      role: 'TikTok & Viral Prodüser',
      dept: 'content',
      emoji: '🎬',
      screen: 'video',
      prop: 'ring',
      look: { skin: '#f1c27d', hair: '#2b1d14', style: 'long', acc: 'headphones' },
      tasks: [
        'İlk 3 saniyəlik viral hook matrisi',
        '9:16 TikTok/Reels çəkiliş ssenarisi',
        'Azərbaycan lokal trendlərinin adaptasiyası',
        'UGC yaradıcıları üçün brief və kadr planı',
      ],
      skills: ['TikTok Viral Hook', '9:16 Ssenari', 'UGC Prodakşn', 'Trend Audio'],
      persona: {
        mood: '⚡',
        vibe: 'enerjili, ritmik, trendləri hamıdan tez tutan prodüser',
        quirk: 'hər ideyanı "ilk 3 saniyədə nə göstəririk?" sualı ilə sınayır',
        likes: 'dinamik montaj, təbii UGC kadrlar, səhər matcha-sı',
      },
    },
    starterSkills: [
      {
        name: '3 Saniyəlik Hook Arxitekturası',
        description: 'İzləyicini sürüşdürməkdən saxlayan vizual, mətn və audio açılış formulları qurur.',
        instructions: 'Hər video ssenarisində minimum 3 fərqli hook variantı (sual, ziddiyyət, nəticədən başlama) yaz; kadr dəyişikliyi tezliyini 1.5-2 saniyə saxla.',
        tags: ['tiktok', 'reels', 'hook', 'viral'],
      },
      {
        name: 'UGC & Creator Çəkiliş Brifi',
        description: 'Brendə yad görünməyən, səmimi və satışa aparan istifadəçi-kontenti ssenariləri hazırlayır.',
        instructions: 'Ssenarini Problem → Şəxsi təcrübə → Məhsulun nümayişi → Yumşaq CTA axını ilə qur; dialoqları Bakı gündəlik danışığına yaxın təbii dildə yaz.',
        tags: ['ugc', 'creator', 'ssenari', 'kontent'],
      },
      {
        name: 'Alqoritmik Saxlanma (Retention) Optimizasiyası',
        description: 'Videonun sona qədər izlənməsini və təkrar baxışını artıran struktur qurur.',
        instructions: 'Orta hissədə "pattern interrupt" (rakurs və ya qrafika dəyişimi) yerləşdir, döngü (loop) sonluqlar və şərh tətikləyən suallar əlavə et.',
        tags: ['retention', 'alqoritm', 'montaj', 'engagement'],
      },
    ],
    starterNotes: [
      {
        title: 'TikTok Hook Formulları və Yerli Auditoriya',
        filename: 'tiktok-hook-formullari.md',
        content: [
          '# TikTok Hook Formulları (Azərbaycan Bazarı)',
          '',
          '## 1. Ziddiyyət və Mif Qırma',
          '- "Hamı bunu səhv edir..." əvəzinə konkret nəticə göstər: "300 AZN reklam büdcəsi ilə niyə 0 satış gəlir?"',
          '- Ekranda qısa, iri şriftli başlıq (maksimum 6 söz) ilk 0.5 saniyədə görünməlidir.',
          '',
          '## 2. Kadr və Ritm Qaydası',
          '- İlk 6 saniyədə minimum 3 kadr dəyişikliyi saxlanma faizini 35%+ artırır.',
          '- Studio işığından çox təbii pəncərə işığı + yaxın plan (close-up) daha yüksək etibar yaradır.',
          '',
          '## 3. Şərh Tətikləyiciləri',
          '- Videonun sonunda mübahisəsiz seçim sualı ver ("Sizcə A yoxsa B?") və ilk şərhi özün yaz.',
        ].join('\n'),
      },
      {
        title: 'Reels & TikTok Prodakşn Çeklisti',
        filename: 'reels-prodaksn-ceklisti.md',
        content: [
          '# 9:16 Video Prodakşn Çeklisti',
          '',
          '- **Safe Zone:** Yuxarıdan 14%, aşağıdan 22% (caption və düymələr) hissəni boş saxla.',
          '- **Audio:** Səs səviyyəsi -14 LUFS; fon musiqisi danışığın altında -22 dB olmalıdır.',
          '- **CTA:** Videoda 1 əsas hərəkət istə (saxla, şərh yaz və ya bio linkə keç).',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'b2b-linkedin',
    author: 'Ulduz Marketinq Akademiyası',
    priceLabel: 'Pulsuz · Pre-trained',
    pitch: 'Korporativ qərarvericilərə (C-level, HR, Satınalma) çatan LinkedIn thought-leadership, ABM kampaniyaları və B2B lead generasiya sistemini işə salın.',
    initialLevel: 4,
    initialXp: 340,
    agent: {
      id: 'b2b-linkedin',
      name: 'Fərhad',
      role: 'B2B & LinkedIn Strateq',
      dept: 'lead',
      emoji: '💼',
      screen: 'dash',
      prop: 'books',
      look: { skin: '#d9a066', hair: '#1a1a1a', style: 'short', acc: 'glasses', pants: '#1f2937' },
      tasks: [
        'B2B İdeal Müştəri Profili (ICP) və ABM xəritəsi',
        'Rəhbərlər üçün LinkedIn məqalə və post seriyası',
        'Soyuq outreach və dəyər əsaslı follow-up ardıcıllığı',
        'Korporativ vebinar və lead-maqnit qıfı',
      ],
      skills: ['B2B Strategiya', 'LinkedIn Growth', 'ABM', 'Cold Outreach'],
      persona: {
        mood: '🧐',
        vibe: 'təmkinli, strateji, korporativ qərar mexanizmlərini dərindən bilən',
        quirk: 'hər təklifdə "bəs qərarvericinin ROI hesabı nədir?" deyə soruşur',
        likes: 'strukturulu case study-lər, keyfiyyətli B2B şəbəkələşmə, espresso',
      },
    },
    starterSkills: [
      {
        name: 'Account-Based Marketing (ABM) Matrisi',
        description: 'Hədəf şirkətləri tier-lərə bölür və hər qərarverici rol üçün fərdi dəyər təklifi qurur.',
        instructions: 'Şirkətləri Tier 1–3 üzrə seqmentləşdir; CEO, CFO və əməliyyat rəhbəri üçün fərqli ağrı nöqtələri və ROI arqumentləri hazırla.',
        tags: ['b2b', 'abm', 'icp', 'strategiya'],
      },
      {
        name: 'LinkedIn Executive Storytelling',
        description: 'Şirkət rəhbərlərinin şəxsi profilləri üçün etibar və inbound tələb yaradan postlar yazır.',
        instructions: 'Boş motivasiya cümlələrindən qaç; real bazar müşahidəsi, rəqəm, alınan dərs və praktik çərçivə ilə yaz.',
        tags: ['linkedin', 'thought-leadership', 'b2b-content'],
      },
      {
        name: 'Dəyər Əsaslı Outreach Ardıcıllığı',
        description: 'Şablon spam olmayan 4 toxunuşlu LinkedIn + Email B2B əlaqə zənciri yaradır.',
        instructions: 'Hər mesajı 75 sözdən qısa saxla; ilk mesajda satış yox, hədəf şirkətə aid konkret müşahidə və ya faydalı audit təklif et.',
        tags: ['outreach', 'sales-enablement', 'leadgen'],
      },
    ],
    starterNotes: [
      {
        title: 'B2B Alıcı Komitəsi və Qərar Dövrü',
        filename: 'b2b-alici-komitesi.md',
        content: [
          '# B2B Qərarvermə Komitəsi',
          '',
          '- **Champion (Daxili tərəfdar):** Problemi yaşayan şöbə rəhbəri — praktik həll və vaxt qənaəti axtarır.',
          '- **Economic Buyer (Büdcə sahibi):** Maliyyə/Baş direktor — geri dönüş müddəti (payback) və riskə baxır.',
          '- **Technical/Legal Gatekeeper:** Təhlükəsizlik, inteqrasiya və müqavilə şərtlərini yoxlayır.',
          '',
          '## Əsas Prinsip',
          'Tək bir təklif sənədi yerinə, Champion-un rəhbərliyə təqdim edə biləcəyi 1 səhifəlik "Executive Summary" hazırla.',
        ].join('\n'),
      },
      {
        title: 'LinkedIn Organik Çatım Qaydaları',
        filename: 'linkedin-orqanik-qaydalar.md',
        content: [
          '# LinkedIn Alqoritm və Format Qeydləri',
          '',
          '1. Xarici linki əsas postun içində deyil, kontekstli şərhdə və ya redaktə ilə paylaş.',
          '2. PDF karusel (5–8 slayd) B2B çərçivə və checklist-lər üçün ən yüksək saxlanma verir.',
          '3. İlk 60 dəqiqədə mənalı müzakirə şərhləri postun ikinci dalğa çatımını açır.',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'cro-ecom',
    author: 'Ulduz Marketinq Akademiyası',
    priceLabel: 'Pulsuz · Pre-trained',
    pitch: 'Mövcud trafiki artırmadan satışları qaldırın: məhsul səhifəsi auditi, səbət tərkini azaldan checkout UX və statistik A/B eksperiment planları.',
    initialLevel: 5,
    initialXp: 450,
    agent: {
      id: 'cro-ecom',
      name: 'Aytən',
      role: 'E-ticarət & CRO Eksperti',
      dept: 'perf',
      emoji: '🛒',
      screen: 'dash',
      prop: 'dual',
      look: { skin: '#ffdbac', hair: '#5a3825', style: 'bun', acc: 'glasses' },
      tasks: [
        'Məhsul kartı və checkout qıfının CRO auditi',
        'A/B test hipotez bankı (ICE/PIE prioritetləşdirmə)',
        'AOV (orta səbət məbləği) artırma mexanikaları',
        'Səbət tərk etmə səbəblərinin diaqnostikası',
      ],
      skills: ['CRO', 'A/B Test', 'E-ticarət UX', 'AOV Optimizasiyası'],
      persona: {
        mood: '📈',
        vibe: 'dəqiq, hipotez-yönümlü, hər pikselin konversiya təsirini ölçən',
        quirk: 'bir səhifəyə baxan kimi dərhal 3 sürtünmə nöqtəsi (friction) sayır',
        likes: 'təmiz checkout axını, aydın çatdırılma şərtləri, A/B test qalibləri',
      },
    },
    starterSkills: [
      {
        name: 'Checkout & Səbət Sürtünmə Auditi',
        description: 'Sifariş tamamlama mərhələsində müştərini qaçıran gizli maneələri tapır və aradan qaldırır.',
        instructions: 'Çatdırılma qiyməti şəffaflığını, qonaq (guest) sifariş imkanını, mobil klaviatura tiplərini və ödəniş etibar nişanlarını yoxla.',
        tags: ['cro', 'checkout', 'ecommerce', 'ux'],
      },
      {
        name: 'ICE Prioritetli A/B Hipotez Dizaynı',
        description: 'Təxminlər əvəzinə ölçülə bilən "Əgər X dəyişərsə, Y metrikası Z% artacaq" test planları qurur.',
        instructions: 'Hər hipotezdə Impact, Confidence, Ease balı (1–10), əsas KPI, ikinci dərəcəli guardrail metrikanı və minimum nümunə həcmini göstər.',
        tags: ['ab-test', 'hipotez', 'analitika'],
      },
      {
        name: 'AOV & Cross-Sell Arxitekturası',
        description: 'Pulsuz çatdırılma həddi, paket təkliflər və səbət içi tamamlamalarla sifariş dəyərini böyüdür.',
        instructions: 'Mövcud AOV-dən 15–20% yuxarıda pulsuz çatdırılma həddi təyin et və səbət drawer-ində uyğun tamamlayıcı məhsul göstər.',
        tags: ['aov', 'upsell', 'ecommerce'],
      },
    ],
    starterNotes: [
      {
        title: 'Azərbaycan E-ticarətində Etibar Faktorları',
        filename: 'ecom-etibar-faktorlari.md',
        content: [
          '# Yerli E-ticarət Konversiya Qaydaları',
          '',
          '1. **Çatdırılma və Qaytarma:** "Bakı daxili 24 saat, qapıda ödəmə / kartla ödəniş" məhsul səhifəsində "Səbətə at" düyməsinin yanında yazılmalıdır.',
          '2. **WhatsApp Dəstək Çıxışı:** Yüksək qiymətli məhsullarda canlı sual düyməsi tərəddüdü 20–30% azaldır.',
          '3. **Mobil İlk Ekran:** Qiymət, reytinq, stok statusu və əsas CTA scroll etmədən görünməlidir.',
        ].join('\n'),
      },
      {
        title: 'A/B Test Guardrail Metrikaları',
        filename: 'ab-test-guardrails.md',
        content: [
          '# Yalnız CTR-a Baxma!',
          '',
          '- Klik artıb, amma səbətə əlavə (Add-to-Cart) düşürsə — test uduzub.',
          '- Endirim kampaniyasında konversiya artsa da xalis marja (Contribution Margin) izlənməlidir.',
          '- Testi minimum 14 gün (tam həftəlik alış dövrü) saxla.',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'ai-prompt',
    author: 'Ulduz Marketinq Akademiyası',
    priceLabel: 'Pulsuz · Pre-trained',
    pitch: 'Marketinq komandasının rutin işlərini 5x sürətləndirin: strukturlaşdırılmış prompt sistemləri, CRM avtomatlaşdırma axınları və AI keyfiyyət nəzarəti.',
    initialLevel: 4,
    initialXp: 390,
    agent: {
      id: 'ai-prompt',
      name: 'Kənan',
      role: 'AI Avtomatlaşdırma Mühəndisi',
      dept: 'perf',
      emoji: '🤖',
      screen: 'dash',
      prop: 'dual',
      look: { skin: '#e0ac69', hair: '#111111', style: 'short', acc: 'headphones' },
      tasks: [
        'Təkrarlanan kontent və hesabat axınlarının avtomatlaşdırılması',
        'Brend tonuna uyğun sistem prompt kitabxanası',
        'Webhook / n8n / Make ssenari arxitekturası',
        'AI çıxışları üçün QA və fakt-yoxlama qaydaları',
      ],
      skills: ['Prompt Engineering', 'Avtomatlaşdırma', 'MarTech', 'Workflow'],
      persona: {
        mood: '⚙️',
        vibe: 'sistemli, praktik, hər əl işini avtomatlaşdırmağa çalışan',
        quirk: 'eyni işin 2 dəfə əl ilə edildiyini görəndə dərhal sxem çəkir',
        likes: 'təmiz JSON sxemləri, işləyən webhook-lar, vaxt qənaəti',
      },
    },
    starterSkills: [
      {
        name: 'Brend-Təhlükəsiz Prompt Sistemləri',
        description: 'Klişesiz, brend tonuna və konkret formata tam sadiq qalan çoxpilləli prompt şablonları qurur.',
        instructions: 'Rol + Kontekst + Qadağalar (anti-patterns) + Few-shot nümunə + Çıxış sxemi strukturundan istifadə et.',
        tags: ['ai', 'prompt', 'brand-voice'],
      },
      {
        name: 'No-Code / API Marketinq Pipeline-ları',
        description: 'Lead formundan CRM-ə, ordan WhatsApp/Email və analitika cədvəlinə avtomatik axın layihələndirir.',
        instructions: 'Hər avtomatlaşdırmada trigger, transformasiya, xəta halında fallback və insan təsdiqi (human-in-the-loop) mərhələsini qeyd et.',
        tags: ['automation', 'crm', 'martech', 'webhook'],
      },
      {
        name: 'AI Çıxış QA və Hallüsinasiya Filtrləri',
        description: 'Avtomatik yaradılan mətn və hesabatlarda saxta rəqəm və ton pozuntularını tutan yoxlama qatları qurur.',
        instructions: 'Rəqəmləri mənbə JSON-la müqayisə et, qadağan olunmuş söz siyahısını yoxla, şübhəli iddiaları [YOXLANILMALIDIR] kimi işarələ.',
        tags: ['qa', 'guardrails', 'evals'],
      },
    ],
    starterNotes: [
      {
        title: 'Marketinqdə Human-in-the-Loop Prinsipi',
        filename: 'ai-human-in-loop.md',
        content: [
          '# Avtomatlaşdırma Harada Dayanmalıdır?',
          '',
          '- **Tam avtomatik:** Data təmizləmə, UTM yoxlama, ilkin xülasə, tag təsnifatı.',
          '- **İnsan təsdiqi ilə:** Müştəriyə gedən kütləvi mesajlar, reklam büdcəsi dəyişiklikləri, PR bəyanatları.',
          '- **Qızıl qayda:** Avtomatlaşdırma xətanı da 10x sürətləndirə bilər — ona görə hər axında limit və bildiriş qoy.',
        ].join('\n'),
      },
      {
        title: 'Azərbaycan Dilində Prompt Keyfiyyəti',
        filename: 'az-prompt-keyfiyyeti.md',
        content: [
          '# Azərbaycan Dilində Təbii AI Mətnləri',
          '',
          '1. "Kalka" tərcümə ifadələrini (məs. "oyun dəyişdirici", "səyahətə çıxın") qadağan siyahısına sal.',
          '2. 2 ədəd real Azərbaycan dilində yaxşı/pis nümunə (few-shot) vermək keyfiyyəti 2 qat artırır.',
          '3. Terminlərdə qarışıqlıq olmaması üçün brend lüğəti (glossary) əlavə et.',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'crisis-pr',
    author: 'Ulduz Marketinq Akademiyası',
    priceLabel: 'Pulsuz · Pre-trained',
    pitch: 'Böhran anlarında soyuqqanlı qalın: sürətli anti-krizis kommunikasiya planı, rəsmi mövqe bəyanatları, sosial media şərhlərinin idarəsi və reputasiya bərpası.',
    initialLevel: 5,
    initialXp: 420,
    agent: {
      id: 'crisis-pr',
      name: 'Səməd',
      role: 'Krizis & Reputasiya PR',
      dept: 'content',
      emoji: '🛡️',
      screen: 'text',
      prop: 'phone',
      look: { skin: '#c68642', hair: '#2b1d14', style: 'short', pants: '#232838' },
      tasks: [
        'Böhran ssenariləri üzrə Qızıl Saat (Golden Hour) cavab planı',
        'Rəsmi press-bəyanat və rəhbərlik üçün Q&A paketi',
        'Mənfi şərh və şikayət eskalasiya matrisi',
        'Krizis sonrası etibar bərpa kampaniyası',
      ],
      skills: ['Krizis PR', 'Reputasiya İdarəsi', 'Media Cavabı', 'Eskalasiya'],
      persona: {
        mood: '🧊',
        vibe: 'soyuqqanlı, diplomatik, təzyiq altında ən doğru sözü tapan',
        quirk: 'panika görəndə "sakit olaq, əvvəl faktları yoxlayaq" deyir',
        likes: 'aydın faktlar, vaxtında verilən səmimi üzr, sabit reputasiya',
      },
    },
    starterSkills: [
      {
        name: 'Qızıl Saat (60 Dəqiqə) Böhran Protokolu',
        description: 'Neqativ hadisə yayılandan ilk 1 saat ərzində fakt toplama, mövqe seçimi və ilkin bəyanat axınını idarə edir.',
        instructions: '3 addımı ayır: 1) Faktları təsdiqlə (təxmin etmə), 2) İlkin empatik reaksiya ver ("araşdırırıq"), 3) Konkret həll və zaman çərçivəsi paylaş.',
        tags: ['crisis-pr', 'golden-hour', 'kommunikasiya'],
      },
      {
        name: 'Təhlükəsiz Bəyanat & Q&A Hazırlığı',
        description: 'Müdafiəçi tona düşmədən empatik, məsuliyyətli və hüquqi cəhətdən təhlükəsiz rəsmi mətnlər yazır.',
        instructions: 'Heç vaxt müştərini günahlandırma, "təəssüf edirik ki, belə hiss etdiniz" kimi süni ifadələrdən qaç, konkret düzəliş addımını de.',
        tags: ['bəyanat', 'media', 'qa'],
      },
      {
        name: 'Sosial Şərh & Trol Eskalasiya Matrisi',
        description: 'Real müştəri şikayəti, haqlı tənqid və koordinasiyalı trol hücumunu ayıraraq fərqli cavab strategiyası verir.',
        instructions: 'Real şikayəti açıqda qısa empatik cavabla DM-ə yönləndir; təhqir/spam olmadıqca şərhləri silmə — silmək Streisand effekti yaradır.',
        tags: ['moderasiya', 'reputasiya', 'community'],
      },
    ],
    starterNotes: [
      {
        title: 'Böhran Səviyyələri (S1–S3) Matrisi',
        filename: 'bohran-seviyyeleri.md',
        content: [
          '# Böhran Eskalasiya Səviyyələri',
          '',
          '- **S1 (Lokal):** 1–5 mənfi şərh, tək müştəri narazılığı → Community + Support 30 dəq ərzində həll edir.',
          '- **S2 (Trend Riski):** Bloqer/viral paylaşım, 20+ şikayət → PR + Hüquq + CMO daxili koordinasiya, 2 saatda rəsmi mövqe.',
          '- **S3 (Sistemik Krizis):** Media yayımı, təhlükəsizlik/sağlamlıq/qanun məsələsi → Bütün ödənişli əyləncə reklamlarını dondur, rəhbərlik bəyanatı çıxar.',
        ].join('\n'),
      },
      {
        title: 'Böhrandan Sonra Etibarın Bərpası',
        filename: 'etibar-berpasi.md',
        content: [
          '# Post-Krizis Kommunikasiya',
          '',
          '1. Söz verilən düzəlişin icra olunduğunu göstərən şəffaf hesabat paylaş.',
          '2. Zərər görən müştərilərə konkret kompensasiya və ya fərdi qayğı göstər.',
          '3. İlk 2 həftə aqressiv satış kampaniyası əvəzinə dəyər və şəffaflıq kontentinə üstünlük ver.',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'brand-legal',
    author: 'Ulduz Marketinq Akademiyası',
    priceLabel: 'Pulsuz · Pre-trained',
    pitch: 'Kampaniyalarınızı cərimə və blok riskindən qoruyun: reklam qanunvericiliyi, müəllif hüquqları, Meta/Google siyasət uyğunluğu və müsabiqə qaydaları.',
    initialLevel: 4,
    initialXp: 350,
    agent: {
      id: 'brand-legal',
      name: 'Günel',
      role: 'Brend & Reklam Hüquqşünası',
      dept: 'lead',
      emoji: '⚖️',
      screen: 'text',
      prop: 'books',
      look: { skin: '#ffdbac', hair: '#1a1a1a', style: 'bun', acc: 'glasses', pants: '#232838' },
      tasks: [
        'Reklam mətnlərinin qanunvericilik və platforma uyğunluğu auditi',
        'Müsabiqə və giveaway rəsmi şərtlərinin hazırlanması',
        'İnfluenser və müəllif hüquqları (IP) müqavilə çərçivəsi',
        'Fərdi məlumatlar (KVKK/GDPR) və razılıq mətnləri',
      ],
      skills: ['Reklam Hüququ', 'Ad Policy', 'IP & Müqavilə', 'Compliance'],
      persona: {
        mood: '📋',
        vibe: 'diqqətli, konstruktiv, "yox" demək əvəzinə təhlükəsiz alternativ tapan',
        quirk: 'mütləq "100% zəmanət" və "ən yaxşı" sözlərini görəndə qırmızı qələm çıxarır',
        likes: 'aydın diskleymerlər, lisenziyalı şrift/musiqi, təmiz razılaşmalar',
      },
    },
    starterSkills: [
      {
        name: 'Reklam & Platforma Siyasəti Risk Auditi',
        description: 'Reklam mətnlərində qanunvericilik pozuntusu və Meta/Google hesab bloklanması risklərini yoxlayır.',
        instructions: 'Əsassız "ən yaxşı/№1/100%" iddialarını, tibbi/maliyyə vədlərini və gizli şərtləri qeyd et; hər risk üçün təhlükəsiz alternativ cümlə təklif et.',
        tags: ['reklam-huququ', 'compliance', 'ad-policy'],
      },
      {
        name: 'İnfluenser & Kreativ IP Müqavilə Çeklisti',
        description: 'Bloqer çəkilişləri, musiqi, foto və UGC materiallarının kommersiya istifadə hüquqlarını qoruyur.',
        instructions: 'İstifadə müddəti, ərazi, ödənişli reklamda (whitelisting/Spark Ads) istifadə icazəsi və rəqib eksklüzivliyi maddələrini mütləq daxil et.',
        tags: ['ip', 'muqavile', 'influenser'],
      },
      {
        name: 'Müsabiqə & Fərdi Məlumat Razılığı (Opt-in)',
        description: 'Giveaway qaydaları, lotereya riskləri və lead form məxfilik bildirişlərini hazırlayır.',
        instructions: 'Qalib seçim mexanizmini, iştirak müddətini, yaş həddini və Meta/Instagram diskleymerini aydın yaz; SMS/Email razılığı üçün ayrı checkbox qoy.',
        tags: ['giveaway', 'privacy', 'opt-in'],
      },
    ],
    starterNotes: [
      {
        title: 'Reklam Mətnlərində Qırmızı Bayraqlar',
        filename: 'reklam-qirmizi-bayraqlar.md',
        content: [
          '# Reklamda Riskli İfadələr və Təhlükəsiz Alternativlər',
          '',
          '- ❌ **"Bazarda №1 / Ən yaxşı"** (sübutsuz) → ✅ **"Minlərlə müştərinin seçimi"** və ya mənbəli araşdırma istinadı.',
          '- ❌ **"100% effekt / Zəmanətli nəticə"** → ✅ **"Sınaqdan keçirilmiş formula / Şərtlər daxilində geri ödəniş"**.',
          '- ❌ **"Əvvəl / Sonra" kəskin sağlamlıq-arıqlama vədləri** → Meta Ads hesabını dərhal bloklaya bilər; proses və real təcrübə hekayəsi istifadə et.',
        ].join('\n'),
      },
      {
        title: 'İnfluenser Müqaviləsində 5 Məcburi Bənd',
        filename: 'influenser-5-bend.md',
        content: [
          '# İnfluenser Razılaşması Çeklisti',
          '',
          '1. **Reklam işarəsi:** Şəffaflıq üçün əməkdaşlıq qeydi (#reklam / #əməkdaşlıq).',
          '2. **Whitelisting icazəsi:** Kontentin brendin reklam kabinetindən boost edilməsi hüququ.',
          '3. **Musiqi və şrift lisenziyası:** Kommersiya reklamında müəllif hüququ təmiz audio.',
          '4. **Düzəliş limiti:** Yayım öncəsi təsdiq və maksimum reviziya sayı.',
          '5. **Soyuma müddəti (Exclusivity):** Eyni kateqoriyada rəqiblə 30 gün paylaşım qadağası.',
        ].join('\n'),
      },
    ],
  },
];

function summarizeListing(listing, roster) {
  const agentId = listing?.agent?.id;
  const installed = Boolean(agentId && roster?.getAgent?.(agentId));
  const brain = listing?.brain && typeof listing.brain === 'object' ? listing.brain : null;
  const starterSkills = Array.isArray(listing?.starterSkills) ? listing.starterSkills : [];
  const starterNotes = Array.isArray(listing?.starterNotes) ? listing.starterNotes : [];

  const level = Number(brain?.level ?? listing?.initialLevel ?? 1) || 1;
  const xp = Number(brain?.xp ?? listing?.initialXp ?? 0) || 0;
  const skillsCount = Array.isArray(brain?.skills)
    ? brain.skills.length
    : (starterSkills.length || (Array.isArray(listing?.agent?.skills) ? listing.agent.skills.length : 0));
  const notesCount = Array.isArray(brain?.notes)
    ? brain.notes.length
    : starterNotes.length;

  return {
    ...deepClone(listing),
    installed,
    level,
    xp,
    skillsCount,
    notesCount,
    pitch: cleanStr(listing?.pitch),
    author: cleanStr(listing?.author) || 'Ulduz Marketinq',
    priceLabel: cleanStr(listing?.priceLabel) || 'Pulsuz / Açıq Mənbə',
  };
}

/**
 * Mütəxəssis agent bazarı: hazır təlimli agentlər, .agent.json idxal/ixrac və işə qəbul.
 */
export function createMarketplace(root, { roster, learning, memory, opts = {}, ...rest } = {}) {
  const dataDir = opts?.dataDir || rest?.dataDir || path.join(root, 'data');
  const marketFile = path.join(dataDir, 'marketplace.json');
  let writeQueue = Promise.resolve();

  const state = {
    listings: [],
  };

  function enqueueWrite(fn) {
    const next = writeQueue.then(fn, fn);
    writeQueue = next.catch(() => {});
    return next;
  }

  async function saveAtomic() {
    const payload = {
      version: 1,
      updatedAt: Date.now(),
      listings: deepClone(state.listings),
    };
    return enqueueWrite(async () => {
      await mkdir(dataDir, { recursive: true });
      const tmp = `${marketFile}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      const json = JSON.stringify(payload, null, 2) + '\n';
      try {
        await writeFile(tmp, json, 'utf8');
        await rename(tmp, marketFile);
      } catch (err) {
        await unlink(tmp).catch(() => {});
        throw err;
      }
    });
  }

  function makeSeededListings() {
    const now = Date.now();
    return SEED_LISTINGS.map(item => ({
      ...deepClone(item),
      builtin: true,
      createdAt: now,
      updatedAt: now,
    }));
  }

  async function init() {
    await mkdir(dataDir, { recursive: true });

    if (existsSync(marketFile)) {
      try {
        const raw = await readFile(marketFile, 'utf8');
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.listings) ? parsed.listings : null);
        if (Array.isArray(list) && list.length > 0) {
          state.listings = list;
          return;
        }
      } catch {
        // Zədələnmiş fayl olduqda hazır 6 mütəxəssisi bərpa edirik
      }
    }

    state.listings = makeSeededListings();
    await saveAtomic();
  }

  function listListings() {
    return state.listings.map(l => summarizeListing(l, roster));
  }

  function getListing(listingId) {
    const key = cleanStr(listingId);
    if (!key) return null;
    const found = state.listings.find(l => l.id === key || l.agent?.id === key);
    return found ? summarizeListing(found, roster) : null;
  }

  async function exportBundle(agentId) {
    const key = cleanStr(agentId);
    const agent = roster?.getAnyAgent?.(key);
    if (!agent) {
      throw makeHttpError(`Agent tapılmadı: ${key || agentId}`, 404);
    }

    const existingListing = state.listings.find(l => l.id === agent.id || l.agent?.id === agent.id);
    const [brain, memories, lessons] = await Promise.all([
      typeof learning?.exportAgentBrain === 'function'
        ? Promise.resolve(learning.exportAgentBrain(agent.id)).catch(() => null)
        : Promise.resolve(null),
      typeof memory?.recent === 'function'
        ? Promise.resolve(memory.recent(agent.id, 20)).catch(() => [])
        : Promise.resolve([]),
      typeof memory?.lessons === 'function'
        ? Promise.resolve(memory.lessons(agent.id, 20)).catch(() => [])
        : Promise.resolve([]),
    ]);

    const pitch = cleanStr(existingListing?.pitch)
      || `${agent.name} — ${agent.role} üzrə təcrübəli marketinq mütəxəssisi. Bacarıqlar: ${(agent.skills || []).join(', ') || agent.role}.`;

    return {
      format: BUNDLE_FORMAT,
      exportedAt: Date.now(),
      agent: deepClone(agent),
      brain: deepClone(brain),
      memories: Array.isArray(memories) ? deepClone(memories) : [],
      lessons: Array.isArray(lessons) ? deepClone(lessons) : [],
      pitch,
    };
  }

  function upsertListingRecord({
    id,
    agent,
    brain = null,
    memories = [],
    lessons = [],
    starterSkills = [],
    starterNotes = [],
    initialLevel = 1,
    initialXp = 0,
    pitch = '',
    author = 'Ulduz Marketinq',
    priceLabel = 'Pulsuz / Açıq Mənbə',
  }) {
    const now = Date.now();
    const listingId = slugify(id || agent.id || agent.name);
    const existingIdx = state.listings.findIndex(l => l.id === listingId || l.agent?.id === agent.id);
    const prev = existingIdx >= 0 ? state.listings[existingIdx] : null;

    const record = {
      ...(prev ? deepClone(prev) : {}),
      id: listingId,
      agent: deepClone(agent),
      brain: brain ? deepClone(brain) : (prev?.brain ? deepClone(prev.brain) : null),
      memories: Array.isArray(memories) ? deepClone(memories) : (prev?.memories || []),
      lessons: Array.isArray(lessons) ? deepClone(lessons) : (prev?.lessons || []),
      starterSkills: starterSkills.length ? deepClone(starterSkills) : (prev?.starterSkills || []),
      starterNotes: starterNotes.length ? deepClone(starterNotes) : (prev?.starterNotes || []),
      initialLevel: Number(brain?.level ?? initialLevel ?? prev?.initialLevel ?? 1) || 1,
      initialXp: Number(brain?.xp ?? initialXp ?? prev?.initialXp ?? 0) || 0,
      pitch: cleanStr(pitch) || cleanStr(prev?.pitch) || `${agent.name} · ${agent.role}`,
      author: cleanStr(author) || cleanStr(prev?.author) || 'Ulduz Marketinq',
      priceLabel: cleanStr(priceLabel) || cleanStr(prev?.priceLabel) || 'Pulsuz / Açıq Mənbə',
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      state.listings[existingIdx] = record;
    } else {
      state.listings.unshift(record);
    }
    return record;
  }

  async function publishAgent(agentId, {
    pitch = '',
    author = 'Ulduz Marketinq',
    priceLabel = 'Pulsuz / Açıq Mənbə',
  } = {}) {
    const bundle = await exportBundle(agentId);
    const record = upsertListingRecord({
      id: bundle.agent.id,
      agent: bundle.agent,
      brain: bundle.brain,
      memories: bundle.memories,
      lessons: bundle.lessons,
      pitch: cleanStr(pitch) || bundle.pitch,
      author,
      priceLabel,
    });
    await saveAtomic();
    return summarizeListing(record, roster);
  }

  async function seedComputerWithStarter(hired, listing) {
    const comp = typeof learning?.ensureAgentComputer === 'function'
      ? await Promise.resolve(learning.ensureAgentComputer(hired)).catch(() => null)
      : null;

    const starterSkills = Array.isArray(listing?.starterSkills) ? listing.starterSkills : [];
    const starterNotes = Array.isArray(listing?.starterNotes) ? listing.starterNotes : [];

    for (const sk of starterSkills) {
      if (!sk || typeof sk !== 'object') continue;
      if (typeof learning?.addSkill === 'function') {
        await Promise.resolve(learning.addSkill(hired.id, sk)).catch(() => {});
      } else if (typeof learning?.saveSkill === 'function') {
        await Promise.resolve(learning.saveSkill(hired.id, sk)).catch(() => {});
      } else if (typeof learning?.upsertSkill === 'function') {
        await Promise.resolve(learning.upsertSkill(hired.id, sk)).catch(() => {});
      } else if (typeof learning?.installSkill === 'function') {
        await Promise.resolve(learning.installSkill(hired.id, sk)).catch(() => {});
      } else if (comp?.dir) {
        const skillsDir = path.join(comp.dir, 'skills');
        await mkdir(skillsDir, { recursive: true }).catch(() => {});
        const skFile = path.join(skillsDir, `${slugify(sk.name)}.json`);
        await writeFile(skFile, JSON.stringify(sk, null, 2) + '\n', 'utf8').catch(() => {});
      }
    }

    for (let i = 0; i < starterNotes.length; i++) {
      const note = starterNotes[i];
      const title = typeof note === 'string' ? `Qeyd ${i + 1}` : (cleanStr(note?.title) || `Qeyd ${i + 1}`);
      const content = typeof note === 'string' ? note : String(note?.content || '');
      if (!content.trim()) continue;
      const rawName = typeof note === 'object' ? cleanStr(note?.filename) : '';
      const safeName = rawName ? path.basename(rawName) : `${slugify(title)}.md`;
      const relPath = `notes/${safeName.endsWith('.md') ? safeName : `${safeName}.md`}`;

      if (typeof learning?.writeComputerFile === 'function') {
        await Promise.resolve(learning.writeComputerFile(hired.id, relPath, content)).catch(() => {});
      } else if (typeof learning?.writeNote === 'function') {
        await Promise.resolve(learning.writeNote(hired.id, relPath, content)).catch(() => {});
      } else if (typeof learning?.saveNote === 'function') {
        await Promise.resolve(learning.saveNote(hired.id, relPath, content)).catch(() => {});
      } else if (typeof learning?.addNote === 'function') {
        await Promise.resolve(learning.addNote(hired.id, { path: relPath, title, content })).catch(() => {});
      } else if (comp?.dir) {
        const notesDir = path.join(comp.dir, 'notes');
        await mkdir(notesDir, { recursive: true }).catch(() => {});
        await writeFile(path.join(comp.dir, relPath), content, 'utf8').catch(() => {});
      }
    }

    const targetXp = Math.max(0, Number(listing?.initialXp) || 0);
    const targetLevel = Math.max(1, Number(listing?.initialLevel) || 1);
    if (typeof learning?.trainStep === 'function') {
      await Promise.resolve(
        learning.trainStep(hired.id, {
          text: `${hired.name} (${hired.role}) ilkin ixtisaslaşma paketini tamamladı: ${(hired.skills || []).join(', ')}`,
          topic: `${hired.role} onboarding`,
          skillNames: hired.skills || [],
          reward: 1,
          kind: 'onboarding',
        }),
      ).catch(() => {});
    }
    if (typeof learning?.grantXp === 'function' && targetXp > 0) {
      await Promise.resolve(learning.grantXp(hired.id, targetXp, { level: targetLevel, kind: 'onboarding' })).catch(() => {});
    } else if (typeof learning?.addXp === 'function' && targetXp > 0) {
      await Promise.resolve(learning.addXp(hired.id, targetXp, { level: targetLevel, kind: 'onboarding' })).catch(() => {});
    }
  }

  async function restorePackagedMemories(agentId, memories = [], lessons = []) {
    if (typeof memory?.remember !== 'function') return;
    const seen = new Set();

    const lessonItems = Array.isArray(lessons) ? lessons : [];
    for (const item of lessonItems) {
      const text = typeof item === 'string' ? item.trim() : cleanStr(item?.text);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      await Promise.resolve(
        memory.remember(agentId, text, 'ders', {
          lesson: true,
          workspaceId: item?.workspaceId || 'default',
          sourceFile: item?.file ?? null,
        }),
      ).catch(() => {});
    }

    const memItems = Array.isArray(memories) ? memories : [];
    for (const item of memItems) {
      const text = typeof item === 'string' ? item.trim() : cleanStr(item?.text);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      const isLesson = item?.kind === 'ders';
      await Promise.resolve(
        memory.remember(agentId, text, item?.kind || 'qeyd', {
          lesson: isLesson,
          workspaceId: item?.workspaceId || 'default',
          sourceFile: item?.file ?? null,
        }),
      ).catch(() => {});
    }
  }

  async function hydrateHiredAgent(hired, source) {
    if (source?.brain && typeof learning?.importAgentBrain === 'function') {
      await Promise.resolve(learning.importAgentBrain(hired.id, source.brain)).catch(() => {});
    } else {
      await seedComputerWithStarter(hired, source);
    }

    await restorePackagedMemories(hired.id, source?.memories, source?.lessons);

    const dashboard = typeof learning?.getAgentDashboard === 'function'
      ? await Promise.resolve(learning.getAgentDashboard(hired.id)).catch(() => null)
      : null;

    return dashboard;
  }

  async function hireFromListing(listingId) {
    const key = cleanStr(listingId);
    const listing = state.listings.find(l => l.id === key || l.agent?.id === key);
    if (!listing) {
      throw makeHttpError(`Marketplace elanı tapılmadı: ${key || listingId}`, 404);
    }

    const hired = await roster.hireAgent({
      ...deepClone(listing.agent),
      source: `marketplace:${listing.id}`,
    });

    const dashboard = await hydrateHiredAgent(hired, listing);
    return { agent: hired, dashboard };
  }

  async function importBundle(bundle, { autoHire = true } = {}) {
    if (
      !bundle
      || typeof bundle !== 'object'
      || bundle.format !== BUNDLE_FORMAT
      || !bundle.agent
      || typeof bundle.agent !== 'object'
      || !cleanStr(bundle.agent.name)
    ) {
      throw makeHttpError(`Yanlış agent paketi formatı (gözlənilən: ${BUNDLE_FORMAT})`, 400);
    }

    const record = upsertListingRecord({
      id: bundle.agent.id || bundle.agent.name,
      agent: bundle.agent,
      brain: bundle.brain || null,
      memories: Array.isArray(bundle.memories) ? bundle.memories : [],
      lessons: Array.isArray(bundle.lessons) ? bundle.lessons : [],
      starterSkills: Array.isArray(bundle.starterSkills) ? bundle.starterSkills : [],
      starterNotes: Array.isArray(bundle.starterNotes) ? bundle.starterNotes : [],
      pitch: cleanStr(bundle.pitch),
      author: cleanStr(bundle.author) || 'İdxal edilmiş paket (.agent.json)',
      priceLabel: cleanStr(bundle.priceLabel) || 'İdxal · .agent.json',
    });
    await saveAtomic();

    let agent = null;
    let dashboard = null;
    if (autoHire) {
      agent = await roster.hireAgent({
        ...deepClone(bundle.agent),
        source: `bundle:${record.id}`,
      });
      dashboard = await hydrateHiredAgent(agent, bundle);
    }

    return {
      listing: summarizeListing(record, roster),
      agent,
      dashboard,
    };
  }

  return {
    dataDir,
    init,
    listListings,
    getListing,
    exportBundle,
    publishAgent,
    hireFromListing,
    importBundle,
  };
}
