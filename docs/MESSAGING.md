# Agentlə birbaşa mesajlaşma

Yerli ofisdə **Mesaj kanalları** bölməsindən rəhbərin şəxsi Telegram və ya WhatsApp söhbətini bir agentə bağlayın. Hər kanalda bir rəhbər hesabı qoşulur. Ofis serveri canlı rejimdə işləyərkən seçdiyiniz agent mesajı oxuyub öz adı ilə cavab verir. `/agents` işçilərin siyahısını göstərir, `/agent ID` isə cari agenti dəyişir.

Agentin cavabı mətn kimi göndərilir. Kanal sənəd paylaşmır və mesajdan alınan tapşırıqla ofisdə əməliyyat başlatmır. Son söhbət hissəsi ofisdə yerli olaraq saxlanır. Agentin ümumi ofis yaddaşı və şirkət sənədləri bu söhbətə əlavə edilmir.

## Telegram

1. Telegram-da **@BotFather** vasitəsilə bot yaradın və tokeni ofisdə Telegram kanalına daxil edin.
2. Kanalı aktiv edin və cavab verəcək agenti seçin. Qoşulma kodunu açın, sonra botun şəxsi söhbətinə `/pair KOD` yazın. Kod 10 dəqiqə qüvvədədir və bir dəfə işləyir.
3. Şəxsi söhbətdə adi mesaj yazın. Ofis botu serverdən sorğu ilə oxuyur. Eyni bot başqa sistemdə işləyirsə, onun webhook-u və ofisin sorğu rejimi eyni vaxtda istifadə edilə bilməz.

[Telegram botunun yaradılması](https://core.telegram.org/bots/tutorial) · [Telegram Bot API](https://core.telegram.org/bots/api#getupdates)

## WhatsApp

1. Meta tətbiqinizdə WhatsApp Business Platform-u qurun. Ofisdə WhatsApp kanalına giriş tokenini, biznes nömrəsinin **Phone Number ID** dəyərini, tətbiqin **App Secret** dəyərini və seçdiyiniz webhook təsdiq tokenini daxil edin. Rəhbərin mesaj yazacağı WhatsApp nömrəsini ölkə kodu ilə göstərin və ya üçüncü addımda qoşulma kodundan istifadə edin.
2. İdarə etdiyiniz açıq HTTPS ünvanında yalnız `/api/messaging/whatsapp/webhook` yolunu yerli ofis serverinə yönləndirin. Meta panelində həmin callback-i və təsdiq tokenini qeyd edin, **messages** sahəsinə abunə olun və WhatsApp Business hesabının tətbiqə qoşulduğunu yoxlayın.
3. WhatsApp nömrənizi qeyd etmisinizsə, həmin nömrədən biznes nömrəsinə mesaj yazın. Profilinizdə nömrə görünmürsə, kanalda qoşulma kodunu açıb biznes nömrəsinə `/pair KOD` yazın. Cavablar son mesajdan sonrakı 24 saat ərzində göndərilə bilər. Müddət bitəndə yenidən biznes nömrəsinə yazın.

[Meta webhook təlimatı](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint) · [WhatsApp mətn mesajı və 24 saatlıq cavab pəncərəsi](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages) · [WhatsApp istifadəçi identifikatorları](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids)

## Kanalı idarə etmək

Yalnız ofisin öz kompüterində kanalın məlumatlarını dəyişmək və seçilmiş agentdən rəhbərə mesaj istəmək olur. Demo rejimində bağlantılar xarici xidmətə sorğu göndərmir. Kanalın sirrləri və məhdud söhbət jurnalı yerli `outputs/mesaj-kanallari.json` faylında saxlanır. Bu faylı paylaşmayın. Serverin API-si tokenləri geri göstərmir.
