# 3D ofisin material mənbələri

| Resurs | Mənbə və müəllif | Lisenziya | İstifadə |
| --- | --- | --- | --- |
| Travertine 001 | [ambientCG](https://ambientcg.com/a/Travertine001) | [CC0 1.0](https://docs.ambientcg.com/license/) | Əvvəlki daş döşəmə, arxiv materialı |
| European Walnut Veneer 04 | [Poly Haven](https://polyhaven.com/a/european_walnut_veneer_04), Jenelle van Heerden | [CC0 1.0](https://polyhaven.com/license) | Əvvəlki qoz üzlüyü, arxiv materialı |
| Rough Linen | [Poly Haven](https://polyhaven.com/a/rough_linen), Rico Cilliers və colormass | [CC0 1.0](https://polyhaven.com/license) | Divan, stullar və xalçalar |
| Potted Plant 02 | [Poly Haven](https://polyhaven.com/a/potted_plant_02), Rico Cilliers | [CC0 1.0](https://polyhaven.com/license) | İkinci mərtəbənin istirahət guşəsi |

Aşağı ofisin honlanmış betonu, döşəməyə işlənmiş palıd zonaları və mebelin açıq ağac görünüşü `public/js/studio-interior.js` modulunda yaradılır. Divan, stullar və xalçalar üçün brauzer ofis serverindən kətanın rəng, OpenGL normal və kobudluq xəritələrini oxuyur. Xəritələr `public/materials/studio/` qovluğunda WebP formatında saxlanılır. Travertin və qoz xəritələri həmin qovluqda arxivdə saxlanır, cari səhnə onları yükləmir.

Dibçək modeli `public/models/studio/potted-plant-02.glb` faylındadır. Modelin hissələri sadələşdirilib və teksturalar GLB daxilinə yerləşdirilib. Fayl yalnız ikinci mərtəbəyə keçəndə yüklənir.

## Nicatın guşəsi

Nicatın (SEO) səviyyə 2 guşəsi `public/js/nicat-corner.js` içində prosedur həndəsədir: masa, üç monitor, mantar lövhə, rəf, xalça və əşyalar. Teksturalar kətanla çəkilir (ağac, xalça, xəritə, qrafiklər). Ödənişli model yoxdur və Kenney GLB-ləri burada işlədilmir, çünki onlar toon materiala çevrilir və bu guşənin yumşaq işığı ilə toqquşur. Həndəsə və teksturalar layihənin lisenziyasındadır (MIT).

Bütün ofisdə ton xəritəsi AgX-dir, çıxış rəng fəzası sRGB-dir, kölgə isə PCFSoft-dur. SSAO əlavə olunmayıb: vendorda EffectComposer yoxdur və tam ekran keçidi MacBook Air M3-də, eləcə də test brauzerində, bahalıdır.

## Ofis səsləri

| Səs | Mənbə | Lisenziya |
| --- | --- | --- |
| Mırmırın miyovlaması | [George Miquilena, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Maullido_de_gata_hembra_joven.ogg) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Klik, klaviatura, otaq fonu və yuxu nəfəsi | Web Audio ilə yerli sintez, `public/js/office-audio.js` | Layihənin lisenziyası |

Miyovlama mono MP3 formatına çevrilib və ucları yumşaldılıb. Səsləri aşağıdakı kamera alətlərində və ya **İdarəetmə → Ayarlar → Ofis səsi** bölməsində açmaq olar. Agentlərin klaviatura vuruşları və yuxu nəfəsi kameraya yaxınlıqdan asılıdır. Gizli vərəq səslənmir.
