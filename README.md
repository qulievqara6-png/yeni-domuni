# Hikmətin Bərbəri Domino

Azərbaycan 101 dominosu. Onlayn, 2/3/4 nəfərlik (4 nəfərdə 2-2 para).

## İmkanlar
- **Ana səhifə:** ⚡ tez oyun (rəqib tapılmasa 20 san sonra botlar qoşulur), 🤖 botlarla məşq (asan/orta/usta), 👥 dost masası (PİN, hədəf xal 51/101/151/201, gediş taymeri, açıq/gizli), 🌐 açıq masalar siyahısı, PİN ilə qoşulma, profil (avatar + ad), qələbə statistikası, qaydalar.
- **Bazar (3 rejim):** *Sərbəst* (standart, gedişin olsa da istədiyin vaxt), *Klassik* (yalnız gedişin yoxdursa), *Bağlı* (bazar yoxdur, avtomatik pas). Masa yaradanda seçilir. Bazara toxunanda üzü aşağı daşlar çıxır, götürəcəyin daşı özün seçirsən (2-3 nəfərdə).
- **Animasiyalar və səs effektləri:** daşların ortadan əllərə uçaraq paylanması, daşın əldən lövhəyə uçması, bazardan daş çəkmə, son gedişin parıltısı, konfeti, taymer; hamısı üçün sintez olunmuş səslər (söndürmək olar).
- **Daş kimin qoyduğu bəlli olur:** hər oyunçunun öz rəngi var, daşın kənarı həmin rəngdədir.
- **Səsli danışıq:** danışanın paneli yanıb-sönür.
- **Reaksiyalar** (😂👏🔥…) və yazılı çat.
- Oyun gedərkən çıxan oyunçunun yerinə bot qoşulur, oyun dayanmır.

## Yeniliklər
- **Yeni ana səhifə** (tünd yaşıl fon) və ayrı pəncərələr: Oyna, Masalar, Mağaza, Dostlar, Profil, Qaydalar, Ayarlar. Alt menyudan keçid olur.
- **Ayarlar:** dil (az/en/ru/tr), səs, ad dəyişmə, şifrə dəyişmə, hesabdan çıxış, hesabı silmə.
- **Standart daş rəngi:** Qədim sümük. Mağazada yeni daşlar, masa görünüşləri, avatarlar və pulsuz bonus var; oyun bitəndə manat qazanılır.
- **Daşı kimin qoyduğu:** hər daşın qırağında oyunçunun rəngli nöqtəsi və kənarı, lövhənin altında rəng izahı var.
- **Ədalətli paylama** (`game.js`, `dealFair`): kriptoqrafik qarışdırma; həddindən artıq qoşalı və ya xalları çox qeyri-bərabər əllər təkrar paylanır.

## Qaydalar
- 28 daş, hər kəsə 7 daş. 2 və 3 nəfərdə qalanlar bazardadır.
- Bazar rejimindən asılı olaraq: sərbəstdə hər vaxt, klassikdə gedişi olmayan bazardan götürür; bazar boşdursa (və ya bağlıdırsa) keçir. Götürülən daş seçilir.
- Raund bitir: biri bütün daşlarını qoyanda (domino) və ya heç kim oynaya bilməyəndə (balıq).
- Qalib raundda rəqiblərin əlində qalan daşların xalını alır.
- **Ağ qoşa (0-0) əldə tək qalanda 10 xal sayılır.**
- **Hədəf xala (standart 101) ilk çatan qalib olur.**
- **Yeni oyunun ilk əli qoşa ilə başlayır** (1|1, o yoxdursa növbəti ən kiçik qoşa). Sonrakı əllərdə başlayan istənilən daşla başlaya bilər. 101-dən sonra yeni oyun başlayanda ilk əl yenə qoşa ilə olur.
- Balıqda ən az xalı olan qalib olur. Bərabərlikdə xal yazılmır.

Qayda sabitləri `game.js`-in yuxarısındadır (`TARGET`, `WHITE_DOUBLE_ALONE`).

## İşə salmaq
```
node server.js        # http://localhost:3000
```
Heç bir paket quraşdırmaq lazım deyil (Node 20+).

## Sayta yükləmək (pulsuz, 5 dəqiqə)
1. Bu qovluğu GitHub-da yeni repoya yüklə.
2. render.com-da qeydiyyatdan keç → **New → Blueprint** → repoNu seç (`render.yaml` hər şeyi özü quracaq).
3. Bir neçə dəqiqədən sonra `https://hikmetin-berberi-domino.onrender.com` kimi link verəcək. Onu dostlara göndər.
Pulsuz planda 15 dəqiqə boş qalanda sayt yatır, ilk açılış ~30 san çəkir.

## Telefondan oynamaq üçün
Səsli danışıq üçün sayt **https://** ilə açılmalıdır (brauzer başqa cür mikrofona icazə vermir).
Serveri Render, Railway, Fly.io kimi bir yerə yüklə (Start command: `node server.js`), onlar https verir.

## Google / Apple ilə giriş
Render-də **Environment** bölməsinə yaz (sayt ünvanı https olmalıdır):
- `GOOGLE_CLIENT_ID`: console.cloud.google.com → Credentials → OAuth client ID (Web). "Authorized JavaScript origins"-ə sayt ünvanını əlavə et. Pulsuzdur.
- `APPLE_CLIENT_ID`: developer.apple.com → Services ID → Sign in with Apple. Domen: sayt, Return URL: `https://SAYT/`. Apple Developer üzvlüyü ödənişlidir (ildə 99$).

## Səs hər şəbəkədə işləsin (TURN)
Bəzi mobil şəbəkələrdə birbaşa bağlantı alınmır. TURN xidmətindən (məs. Metered, Cloudflare) məlumat götürüb `TURN_URLS` (vergüllə), `TURN_USER`, `TURN_PASS` yaz.

## Hesablar itməsin (vacib)
Render-in pulsuz planında server yenidən başlayanda diskdəki fayllar silinir. upstash.com-da pulsuz Redis bazası aç, `UPSTASH_REDIS_REST_URL` və `UPSTASH_REDIS_REST_TOKEN` dəyərlərini Render-də Environment bölməsinə yaz.

## Testlər
```
node test.js    # qaydalar: minlərlə oyun simulyasiyası
node itest.js   # server: masa, çat, səs siqnalı, yenidən qoşulma, botlar, tez oyun, açıq masalar, tam oyun
```

## Fayllar
- `game.js` oyun qaydaları və ədalətli paylama
- `catalog.js` mağaza kataloqu və pul kisəsi məntiqi
- `i18n.js` dillər
- `home.js`, `shop.js`, `social-ui.js` ana səhifə pəncərələri
- `bot.js` bot oyunçu (asan/orta/usta)
- `server.js` masalar, PİN, çat, səs siqnalı
- `index.html` telefon ekranı (oyun və səs)

## Yeni (v2)
- **Xülasə kartı:** oyun/raund sonunda 📸 düyməsi, ən güclü gediş, bloklanan an, ümumi statistika; şəkil kimi paylaşılır.
- **Həftəlik reytinq, qələbə seriyası, Günün Masası:** Dostlar səhifəsində.
- **Sürətli reaksiyalar:** emoji + mətn stikerləri (⏳ Tez ol, 🎉 Təbrik, ✋ Gözlə…).
- **Klana dəvət:** ad ilə dəvət göndərilir, dəvət olunan Dostlar səhifəsində qəbul/rədd edir.
- **E-poçt təsdiqi:** qeydiyyatda e-poçta 6 rəqəmli kod gedir. Render Environment: `RESEND_API_KEY` (resend.com, pulsuz), `MAIL_FROM`. Yerli test üçün `MAIL_DEV=1` (kod konsola yazılır).

## Yeni (v3)
- **13 xal qaydası:** masa açanda seçilir (standart sönülü). Komandanın ilk qələbəsində xal 13-dən azdırsa yazılmır, yadda qalır və növbəti qələbədə üstünə gəlinir.
- **Revanş:** oyun bitəndə hamı 🔁 basanda yeni oyun başlayır.
- **Klan reytinqi, gündəlik tapşırıqlar (manat mükafatı), nişanlar:** Dostlar səhifəsində.
- **Parol bərpası:** giriş ekranında "Parolu unutdum" (e-poçta kod).

## Yeni (v4)
- **Mağazada Səslər və Çırpma tabları:** səs paketləri (`standart` pulsuz, `taxta`, `mermer`, `retro`) və son daşı çırpma effektləri (`klasik` pulsuz, `alov`, `ildirim`). Hər kartda ▶ önizləmə düyməsi var. Seçim qonaqda telefonun yaddaşında, hesabda serverdə saxlanır (`catalog.js` eyni məntiqi hər iki yerdə işlədir). Səslər `index.html`-dəki sintezatorla yaranır, xarici fayl yoxdur.
- **Söyüş filtri** (`profanity.js`, az/tr/ru/en): çat və mesajlarda söyüş ulduzlanır (`***`), hərf-hərf yazılışla yayınma halında mesaj rədd edilir; istifadəçi adı, klan adı və oyunçu adında söyüş qəbul olunmur. Siyahını `profanity.js`-də `EXACT_RAW` / `PREFIX_RAW` massivlərində dəyişmək olar.
- Yeni test: `node ptest.js` (katalog + filtr).

## Yeni (v5 · Mərhələ 1: Oyun seçimi, ayrı klan, ortaq manat, canlı status)
- **Oyun seçimi:** girişdən (və ya qonaq girişindən) sonra ana menyudan əvvəl **🎲 Domino / 🃏 UNO** kartları açılır (`localStorage.dx_game`). Yuxarı paneldəki **🎲 ↔ 🃏** düyməsi çıxış etmədən oyunu dəyişir; ana səhifə, açıq masalar, mağaza tabları və klan seçilmiş oyuna görə yenilənir. (UNO mühərriki 2-ci mərhələdədir; hələlik UNO masası açılmır, server “UNO tezliklə” cavabı verir.)
- **Ortaq manat:** `wallet.money` iki oyunda tək balansdır. Mağaza: Domino → `tiles/tables/avatars/sounds/slams`; UNO → `cardbacks/unotables/avatars/unosounds/unofx`.
- **Oyuna görə ayrı klan:** `u.clans = { domino, uno }`, `u.cinv = { domino: [], uno: [] }`, klan açarı `game:#ad`, hər klanda `game`. `/api` sorğusu `game` göndərir. Dostlar və şəxsi mesajlar ortaqdır.
- **Avtomatik miqrasiya:** köhnə `u.clan`, `u.cinv` (massiv) və `db.clans['#ad']` açılışda Domino klanına köçürülür (`social.js: migUser/migrateAll`); klan üzvləri, mesajlar, wallet itmir.
- **Canlı status:** `server.js: liveStatus(uid)` → `offline | online | lobby | ingame` (`pin`, `game` ilə). Dostlar siyahısında `Onlayn`, `Lobbidə · #PİN`, `Dominoda`, `UNO-da`, `Oflayn`.
- **Masaya çağır:** lobbidə **“Dostları masaya çağır”** düyməsi; WebSocket `{ t: 'room-invite', toUid }` → qarşı tərəfə `{ t: 'invite', from, pin, game }`. 15 saniyəlik kart: Qəbul et (cari otaqdan çıxır, oyunu dəyişir, PİN-ə qoşulur) / Rədd et. Server yalnız dostlara dəvət göndərir, eyni dosta 4 san-dən tez təkrar dəvət buraxılmır.
- Test: `node utest.js` (`npm test`-ə daxildir).

## Yeni (v6 · Bazar)
- Sərbəst / klassik / bağlı bazar rejimləri, daşı özün seçmək.
- Paylanma animasiyası.
- Yeni reaksiya və sürətli çat ifadələri ("Pas!", "Çevir, arxasına bax", "Bazara get" və s.); rəqib pas keçəndə qabarcıq.

## Yeni (v7 · UNO)
UNO oyunu əlavə olundu. Domino kodlarına (`game.js`, `bot.js`, domino ekranı) toxunulmayıb: UNO ayrı fayllardadır, serverə və ekrana yalnız əlavə budaqlar kimi qoşulur.

- **Qaydalar (Mattel rəsmi qaydaları):** 108 kart (4 rəng × [0, 1-9 ×2, Skip ×2, Reverse ×2, +2 ×2] + 4 Wild + 4 Wild +4), hər kəsə 7 kart. Rəngə/rəqəmə/simvola görə atılır; atacaq yoxdursa 1 kart çəkilir (atıla bilirsə atmaq olar, yoxsa növbə keçir). Wild +4 yalnız əlində cari rəngdən kart yoxdursa atılır. 2 nəfərdə Reverse = Skip. Başlanğıc kart Wild +4 olarsa dəstə qayıdır; Wild olarsa birinci oyunçu rəng seçir; Skip/Reverse/+2 başlanğıcda tətbiq olunur. Dəst bitəndə atılanlar qarışdırılır.
- **UNO! demək:** sondan əvvəlki kartı atmazdan əvvəl **UNO!** düyməsi. Deməyən, növbəti oyunçu başlamamış **Tut!** ilə tutulur və 2 kart çəkir. Gec demək (tutulmamış qalsan) də olur.
- **Xal:** raundu bitirən rəqiblərin əlindəki xalı alır (rəqəm = üzündəki, Skip/Reverse/+2 = 20, Wild = 50). Hədəf **200** (standart) və ya **500**. Son kart +2/+4 olsa, növbəti oyunçu kartları çəkir, sonra xal hesablanır.
- **Əlavə təkliflər:** ev qaydası **Stack** (+2 üstünə +2, +4 üstünə +4, masa açanda seçilir), rəng korları üçün kartlarda rəng işarələri (▲ ◆ ● ■), əlin rəngə/dəyərə görə avtomatik sıralanması, qanunsuz Wild +4-ün server tərəfindən bloklanması, qaydalar pəncərəsi (`?`), UNO-ya aid reaksiya və sürətli çat ifadələri, botlar (asan/orta/usta: usta rəqibin az kartına və rəngsizliyinə baxır, UNO-nu unutmur), vaxt bitəndə avtomatik gediş, oyun gedərkən çıxan yerinə bot, revanş. UNO mağaza elementləri (kart arxası, masa, səs, “UNO!” effekti) oyunda işləyir.
- **Fayllar:** `uno.js` (mühərrik), `unobot.js` (bot), `uno-ui.js` (ekran), `unotest.js` (test). `server.js`-də `uplay/udraw/upass/ucolor/uuno/ucatch` mesajları, `i18n.js`-də `uXxx` mətnləri (az/en/ru/tr).
- **Test:** `node unotest.js` (minlərlə oyun simulyasiyası, qaydalar, server üzərindən tam oyun). `npm test` hamısını işlədir.
