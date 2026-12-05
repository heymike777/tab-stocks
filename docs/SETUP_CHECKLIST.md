# Что подготовить для TabStocks

## Сегодня

- [ ] **CoinGecko Analyst.** Подай заявку от своего имени до **13 декабря 2026 года, 00:59 по Варшаве**. Для заявки понадобятся email, имя, ссылка на профиль Superteam Earn и страна проживания. Когда придёт ключ, сохрани его как серверный секрет `CG_API_KEY`. Доступ для участников действует до 31 декабря и включает REST и WebSocket. [Форма заявки](https://tally.so/r/4arjxO) · [Правила трека](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data)
- [x] **Firebase на Android.** Проект `tabstocks` создан, приложение `app.tabstocks` зарегистрировано. Локальный клиентский файл находится в `app/android/app/google-services.json`. FCM и Crashlytics подключены к сборке. [Проект Firebase](https://console.firebase.google.com/project/tabstocks/settings/general)
- [ ] **Серверная отправка push.** Учётная запись `tabstocks-fcm-sender@tabstocks.iam.gserviceaccount.com` создана с ролью Firebase Cloud Messaging API Admin. При развёртывании backend привяжи её к серверу через Application Default Credentials. Правила оповещений и регистрации устройств будут храниться в SQLite. [Настройка Admin SDK](https://firebase.google.com/docs/admin/setup)
- [ ] **GitHub.** Укажи аккаунт или организацию для публичного репозитория `tab-stocks`. Если создаёшь его вручную, оставь пустым, чтобы загрузить существующий первый коммит. Доступ на запись нужен для кода, GitHub Release и APK. [Создание репозитория](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)
- [ ] **Backend.** Подготовь доступ к существующему VPS либо проект на Railway или Fly.io. Нужны один постоянно работающий сервис, публичный HTTPS/WSS-адрес и постоянный том `/data` для SQLite. Домен провайдера подходит. Проследи, чтобы сервис оставался доступен по 31 декабря включительно. [Тома Railway](https://docs.railway.com/volumes) · [Публичный адрес Railway](https://docs.railway.com/networking/public-networking)

## До выпуска APK

- [ ] **Solana mainnet RPC.** Подготовь серверный `SOLANA_RPC_URL`, например URL проекта Helius. Храни адрес с ключом как секрет. [Helius RPC](https://www.helius.dev/docs/rpc)
- [ ] **Android release signing.** Создай отдельный keystore для TabStocks или поручи его создание при сборке. Сохрани вне репозитория файл, alias и пароли и сделай резервную копию. Последующие версии должны подписываться тем же ключом. [Подпись Android APK](https://developer.android.com/studio/publish/app-signing)
- [ ] **Подача.** Подготовь X-хендлы участников и канал YouTube, Loom или X для публичного видео до 3:00. Организаторам нужны ссылки на репозиторий, APK и демо. Подтверждение заявки на CoinGecko приходит отдельно. [Условия подачи](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data)

## По возможности

- [ ] **Jupiter.** Создай бесплатный серверный ключ `JUPITER_API_KEY` для котировок и свопов. Прототип поддерживает запросы без ключа. [Jupiter Developer Platform](https://developers.jup.ag/)
- [ ] **Sunrise.** Запроси ключ `SUNRISE_API_KEY` у `api@sunrise.xyz` для каталога Backpack Securities. Основной каталог использует CoinGecko. [Инструкция Sunrise по доступу к API](https://x.com/sunrise/status/2123475949048021209)
- [ ] **Pyth Hermes.** Подготовь `PYTH_API_KEY`, если хотим показывать сравнение с ценой базовой акции. Спреды между эмитентами и площадками рассчитываются по CoinGecko. [Pyth Hermes](https://docs.pyth.network/price-feeds/core/how-pyth-works/hermes)
- [ ] **Seeker.** Если устройство доступно, запланируй проверку Seed Vault, Seeker Connect, SGT и push. До этого основной сценарий проверяется на Android-эмуляторе с Fake Wallet. [Правила трека](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data)
- [ ] **Solana dApp Store.** Для бонуса по готовности к публикации подготовь аккаунт издателя, выделенный кошелёк, URL сайта, Terms и Privacy Policy. [Подача в dApp Store](https://docs.solanamobile.com/dapp-store/intro)

Для подключения достаточно передать название проекта Firebase, URL GitHub, публичный адрес хостинга и путь к локальному клиентскому файлу. Ключи API, JSON серверной учётной записи и пароли подписи храни в секретах хостинга или CI. `JWT_SECRET` и `ADMIN_TOKEN` можно сгенерировать непосредственно при настройке backend.
