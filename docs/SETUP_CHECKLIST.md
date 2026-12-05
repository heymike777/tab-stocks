# Что подготовить для TabStocks

## Сегодня

- [ ] **CoinGecko Analyst.** Подай заявку от своего имени до **13 декабря 2026 года, 00:59 по Варшаве**. Для заявки понадобятся email, имя, ссылка на профиль Superteam Earn и страна проживания. Когда придёт ключ, сохрани его как `COINGECKO_API_KEY` в Production Vercel и установи `COINGECKO_PLAN=analyst`. Доступ для участников действует до 31 декабря и включает REST и WebSocket. Серверный API использует REST. [Форма заявки](https://tally.so/r/4arjxO) · [Правила трека](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data)
- [x] **Firebase на Android.** Проект `tabstocks` создан, приложение `app.tabstocks` зарегистрировано. Локальный клиентский файл находится в `app/android/app/google-services.json`. FCM и Crashlytics подключены к сборке. [Проект Firebase](https://console.firebase.google.com/project/tabstocks/settings/general)
- [x] **Доступ backend к Firebase.** Production Vercel получает право читать и обновлять Firestore и отправлять FCM через Workload Identity Federation. Регистрации устройств и оповещения хранятся в Firestore. Сквозная проверка оповещения потребует регистрации устройства через API. [Настройка OIDC](https://vercel.com/docs/oidc/gcp)
- [x] **GitHub.** Для разработки используется приватный репозиторий [heymike777/tab-stocks](https://github.com/heymike777/tab-stocks). Видимость для подачи решается отдельно.
- [x] **Backend.** Vercel Pro, проект [tabstocks-api](https://vercel.com/danger-valley/tabstocks-api). Поддомен `api.tabstocks.app` подключён через Cloudflare. Firestore Standard размещён во Франкфурте.

## До выпуска APK

- [ ] **Solana mainnet RPC.** Подготовь серверный `SOLANA_RPC_URL`, например URL проекта Helius. Храни адрес с ключом как секрет. [Helius RPC](https://www.helius.dev/docs/rpc)
- [ ] **Android release signing.** Создай отдельный keystore для TabStocks или поручи его создание при сборке. Сохрани вне репозитория файл, alias и пароли и сделай резервную копию. Последующие версии должны подписываться тем же ключом. [Подпись Android APK](https://developer.android.com/studio/publish/app-signing)
- [ ] **Подача.** Подготовь X-хендлы участников и канал YouTube, Loom или X для публичного видео до 3:00. Организаторам нужны ссылки на репозиторий, APK и демо. Подтверждение заявки на CoinGecko приходит отдельно. [Условия подачи](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data)

## По возможности

- [ ] **Jupiter.** Создай бесплатный серверный ключ и добавь его в Vercel Production как секрет `JUPITER_API_KEY`. После деплоя backend использует лимиты этого ключа. Сейчас доступен режим Jupiter без ключа. [Jupiter Developer Platform](https://developers.jup.ag/) · [Переменные Vercel](https://vercel.com/danger-valley/tabstocks-api/settings/environment-variables)
- [ ] **Sunrise.** Запроси ключ `SUNRISE_API_KEY` у `api@sunrise.xyz` для каталога Backpack Securities. Основной каталог использует CoinGecko. [Инструкция Sunrise по доступу к API](https://x.com/sunrise/status/2123475949048021209)
- [ ] **Pyth Hermes.** Подготовь `PYTH_API_KEY`, если хотим показывать сравнение с ценой базовой акции. Спреды между эмитентами и площадками рассчитываются по CoinGecko. [Pyth Hermes](https://docs.pyth.network/price-feeds/core/how-pyth-works/hermes)
- [ ] **Seeker.** Опубликуй Digital Asset Links для сертификата релизного APK и проверь Seeker Connect, подпись, своп и push на физическом устройстве. Эмулятор подходит для проверки режима просмотра. [Проверка идентификатора Android-приложения](https://solana-mobile.github.io/mobile-wallet-adapter/spec/spec.html#dapp-identity-verification)
- [ ] **Solana dApp Store.** Для бонуса по готовности к публикации подготовь аккаунт издателя, выделенный кошелёк, URL сайта, Terms и Privacy Policy. [Подача в dApp Store](https://docs.solanamobile.com/dapp-store/intro)

Храни ключи API в секретах Vercel, а пароли подписи в секретах CI или локальном защищённом хранилище. Для Production настроены независимые `SESSION_SECRET` и `CRON_SECRET`.
