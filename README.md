# StarKid

Абонементы Даниила на уроки: английский и казахский. Пара к StarMed.

- Приложение: один `index.html` (вкладки «Английский / Казахский» со свайпом, на каждой — учёт занятий как в Trax). Светлая тема.
- Сайт: https://geniusyes.github.io/StarKid/
- APK: https://github.com/GeniusYes/StarKid/releases/download/apk-main/StarKid.apk
- Сервер: `apps-script/Code.gs` (Apps Script «StarKid сервер» на аккаунте Евгения). Данные в скрытом хранилище скрипта, копии раз в сутки в папку «StarKid» на Диске.
- Вход: Google. Пускает владельца и почты из свойства скрипта `MEMBERS`.
- Обновления без переустановки: `publish-web-update.yml` → `updates/version.json`; после обновления окно «Что нового» (`RELEASE_NOTES` в index.html).
- Подпись APK: `signing/starkid.jks.enc`, пароль — секрет `STARKID_KEY_PASS`.
