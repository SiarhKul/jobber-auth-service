# Как работает авторизация в Jobber

Клиент обращается к API Gateway на порту `4000`. Gateway хранит JWT пользователя в подписанной cookie-сессии и отправляет запросы в auth-сервис на порту `4002`. Auth-сервис проверяет учётные данные, читает и обновляет таблицу `auths` в MySQL, а события для отправки писем публикует в RabbitMQ.

## Компоненты и заголовки

```mermaid
flowchart LR
    Client["Клиент"] -->|"HTTP и cookie session"| Gateway["API Gateway · :4000"]
    Gateway -->|"HTTP · gatewaytoken и, при наличии сессии, Bearer JWT"| Auth["Auth service · :4002"]
    Auth -->|"Sequelize"| DB[("MySQL · auths")]
    Auth -->|"Аватар при регистрации"| Cloud["Cloudinary"]
    Auth -->|"JSON-события"| Rabbit["RabbitMQ"]
    Rabbit -->|"auth-email-queue"| Notification["Notification service"]
    Notification -->|"Шаблон письма и адрес получателя"| SMTP["SMTP"]
```

- **Клиент → Gateway.** Базовый путь `http://localhost:4000/api/gateway/v1/auth`. Для запросов с JSON нужен `Content-Type: application/json`. После регистрации или входа клиент сохраняет cookies `session` и `session.sig` из `Set-Cookie` и отправляет их в `Cookie` при следующих запросах. Для браузерного `fetch` с другого origin используется `credentials: 'include'`. Gateway разрешает запросы с учётными данными для origin из `CLIENT_URL`.
- **Gateway → auth-сервис.** Axios использует базовый URL `AUTH_BASE_URL + /api/v1/auth`. Он добавляет `Accept: application/json`, `Content-Type: application/json` и `gatewaytoken`. Этот заголовок содержит служебный JWT с `id: "auth"`, который Gateway подписывает с `GATEWAY_JWT_TOKEN` при создании Axios-клиента. Auth проверяет его общим middleware `verifyGatewayRequest` на всех маршрутах под `/api/v1/auth`.
- **JWT пользователя.** Auth подписывает payload `{ id, email, username }` с `JWT_TOKEN`. Сервис возвращает JWT в `token` при регистрации, входе и обновлении токена. Gateway кладёт его в `req.session.jwt`. При регистрации и входе до клиента доходят `message` и `user`, а при обновлении токена — также `token`. Cookie настроена на семь дней и требует HTTPS вне режима `development`. Функция `signToken` выпуск JWT с отдельным сроком действия не задаёт.
- **Защищённые операции.** Gateway читает JWT из cookie и передаёт его в `Authorization: Bearer <user-jwt>`. Auth проверяет поступивший Bearer JWT с `JWT_TOKEN` и заполняет `req.currentUser`. Для `currentuser`, `resend-email` и `refresh-token` Gateway также проверяет сессию перед пересылкой. Для `change-password` наличие пользователя проверяет сам auth-сервис.

## Карта HTTP-запросов

В таблице пути Gateway начинаются с `/api/gateway/v1/auth`, а пути auth-сервиса — с `/api/v1/auth`. Healthcheck зарегистрированы в корне. При прямых запросах к любой строке с префиксом `/api/v1/auth` нужен заголовок `gatewaytoken`. Параметры запроса из query string у перечисленных API-маршрутов отсутствуют.

| Операция | Клиент → Gateway | Gateway → auth фактически | Маршрут, зарегистрированный в auth | JWT пользователя | JSON body |
| --- | --- | --- | --- | --- | --- |
| Регистрация | `POST /signup` | `POST /signup` | `POST /signup` | — | `username`, `email`, `password`, `country`, `profilePicture` |
| Вход | `POST /signin` | `POST /signin` | `POST /signin` | — | `username`, `password` |
| Текущий пользователь | `GET /currentuser` | `GET /currentuser` | `GET /currentuser` | Да | — |
| Обновление JWT | `GET /refresh-token/:username` | `GET /refresh-token/:username` | `GET /refresh-token/:username` | Да | — |
| Повторное письмо | `POST /resend-email` | `POST /resend-email` | `POST /resend-email` | Да | `email`, `userId` |
| Подтверждение email | `PUT /verify-email` | `POST /verify-email` | `POST /verify-email` | — | `token` |
| Запрос ссылки сброса | `PUT /forgot-password` | `PUT /forgot-password` | **`POST /forgot-password`** | — | `email` |
| Сброс по ссылке | `PUT /reset-password/:token` | `PUT /reset-password/:token` | **`POST /reset-password/:token`** | — | `password`, `confirmPassword` |
| Смена пароля | `PUT /change-password` | `PUT /change-password` | **`POST /change-password`** | Да | `currentPassword`, `newPassword` |

`GET http://localhost:4000/gateway-health` и `GET http://localhost:4002/auth-health` отвечают `200` с текстом. Оба запроса без тела, токенов и параметров. Gateway отвечает на свой healthcheck самостоятельно.

**Расхождение методов.** В текущих исходниках Gateway передаёт `PUT` для `forgot-password`, `reset-password` и `change-password`. В auth-сервисе зарегистрированы только соответствующие `POST`, поэтому пересланный `PUT` не попадает в контроллер. Прямые проверки этих трёх маршрутов используют `POST`. Для работы через Gateway нужно согласовать методы на участке Gateway → auth.

## Шесть маршрутов authRoutes

В подразделах показан успешный сценарий каждого маршрута из [authRoutes](src/routes/auth.ts). Для всех внутренних вызовов нужен `gatewaytoken`. Для `change-password` также нужен `Authorization: Bearer <user-jwt>`. Диаграммы операций с паролем показывают прямые вызовы auth-сервиса с `POST`. Текущие вызовы через Gateway указаны в [карте HTTP-запросов](#карта-http-запросов).

### `POST /signup` — Регистрация

```mermaid
sequenceDiagram
    participant C as Клиент
    participant G as Gateway
    participant A as Auth service
    participant I as Cloudinary
    participant D as MySQL
    participant Q as RabbitMQ
    C->>G: POST /api/gateway/v1/auth/signup
    G->>A: POST /api/v1/auth/signup с тем же JSON
    A->>D: Проверить уникальность username и email
    A->>I: Загрузить profilePicture
    I-->>A: public_id и secure_url
    A->>D: Сохранить пользователя, bcrypt-хеш и токен подтверждения
    A->>Q: Событие buyer и письмо verifyEmail
    A-->>G: 201 с message, user, token
    G-->>C: 201 с message, user и Set-Cookie
```

```json
{
  "username": "demoUser",
  "email": "demo.user@example.com",
  "password": "<password>",
  "country": "Poland",
  "profilePicture": "data:image/png;base64,<base64>"
}
```

Все пять полей обязательны. `username`, `password` и `country` имеют длину 4–12 символов. `email` должен пройти проверку формата. `profilePicture` — data URI изображения с Base64.

Auth проверяет уникальность имени и email, нормализует их и загружает изображение в Cloudinary. В MySQL сохраняются хеш пароля bcrypt, URL изображения и его Cloudinary ID, токен подтверждения и `emailVerified: 0`. Auth публикует событие для buyer-сервиса и событие для письма. Успех — `201` на обоих участках. Auth возвращает `{ message, user, token }`, Gateway — `{ message, user }` и `Set-Cookie`. Повторяющийся email или username, невалидное тело или ошибка загрузки дают `400` в auth.

### `POST /signin` — Вход

```mermaid
sequenceDiagram
    participant C as Клиент
    participant G as Gateway
    participant A as Auth service
    participant D as MySQL
    C->>G: POST /api/gateway/v1/auth/signin
    G->>A: POST /api/v1/auth/signin с username и password
    A->>D: Найти пользователя по имени или email
    D-->>A: Запись пользователя с bcrypt-хешем
    A->>A: Сверить пароль и подписать JWT
    A-->>G: 200 с message, user, token
    G-->>C: 200 с message, user и Set-Cookie
```

```json
{
  "username": "demo.user@example.com",
  "password": "<password>"
}
```

Поле `username` принимает имя пользователя длиной 4–12 символов или email целиком. Auth выбирает поле поиска по формату значения, затем сравнивает пароль с bcrypt-хешем. При успехе оба участка отвечают `200`. В этом ответе `user` содержит `id`, `username` и `email`. Gateway обновляет cookie. Неверные учётные данные дают `400` в auth. Текущий код входа проверяет учётные данные без условия по `emailVerified`.

### `POST /verify-email` — Подтверждение по ссылке

```mermaid
sequenceDiagram
    participant C as Клиент
    participant G as Gateway
    participant A as Auth service
    participant D as MySQL
    C->>C: Взять v_token из ссылки в письме
    C->>G: PUT /api/gateway/v1/auth/verify-email с token в JSON
    G->>A: POST /api/v1/auth/verify-email с тем же token
    A->>D: Найти запись по emailVerificationToken
    A->>D: Установить emailVerified = 1 и очистить токен
    A-->>G: 200 с message и обновлённым user
    G-->>C: 200 с message и user
```

```json
{
  "token": "<email-verification-token>"
}
```

Ссылка из письма ведёт на `${CLIENT_URL}/confirm_email?v_token=<email-verification-token>`. Клиент берёт значение `v_token` и передаёт его как `token` в JSON. Auth использует токен один раз. Он устанавливает `emailVerified: 1` и `emailVerificationToken: null` при совпадении ID и актуального токена. Успех — `200` с `{ message, user }`. Пустой, неизвестный или уже использованный токен даёт `400`.

### `POST /forgot-password` — Запрос ссылки сброса

```mermaid
sequenceDiagram
    participant C as Внутренний клиент
    participant A as Auth service
    participant D as MySQL
    participant Q as RabbitMQ
    C->>A: POST /api/v1/auth/forgot-password с email в JSON
    A->>D: Найти запись по email
    A->>D: Сохранить токен сброса и срок действия
    A->>Q: forgotPassword с receiverEmail, username и resetLink
    A-->>C: 200 с message
```

```json
{
  "email": "demo.user@example.com"
}
```

Auth валидирует email, ищет пользователя и создаёт токен из 20 случайных байтов в hex. В MySQL записываются `passwordResetToken` и `passwordResetExpires` на час вперёд. Событие `forgotPassword` содержит ссылку `${CLIENT_URL}/reset_password?token=<password-reset-token>`. Успех — `200` с `{ message }`. Невалидный email или отсутствие записи дают `400`.

### `POST /reset-password/:token` — Сброс по ссылке

```mermaid
sequenceDiagram
    participant C as Внутренний клиент
    participant A as Auth service
    participant D as MySQL
    participant Q as RabbitMQ
    C->>A: POST /api/v1/auth/reset-password/:token с password и confirmPassword
    A->>D: Найти запись по токену и проверить срок действия
    A->>A: Вычислить новый bcrypt-хеш
    A->>D: Обновить пароль при актуальном токене и очистить токен
    A->>Q: resetPasswordSuccess с receiverEmail и username
    A-->>C: 200 с message
```

```json
{
  "password": "<new-password>",
  "confirmPassword": "<new-password>"
}
```

Клиент берёт query-параметр `token` из ссылки в письме и подставляет его в **путь API** `/reset-password/:token`. Пароли в JSON должны совпадать, длина `password` — 4–12 символов. Auth обновляет пароль только для записи с актуальным токеном и сроком в будущем. При успехе сохраняет новый bcrypt-хеш, очищает `passwordResetToken`, обновляет `passwordResetExpires` и публикует `resetPasswordSuccess`. Ответ `200` содержит `{ message }`. Истёкший или использованный токен и ошибки тела дают `400`.

### `POST /change-password` — Смена с текущим паролем

```mermaid
sequenceDiagram
    participant C as Внутренний клиент
    participant A as Auth service
    participant D as MySQL
    participant Q as RabbitMQ
    C->>A: POST /api/v1/auth/change-password с текущим и новым паролями
    Note over C,A: gatewaytoken и Authorization Bearer с JWT пользователя
    A->>D: Найти пользователя по ID из JWT
    D-->>A: Запись пользователя с bcrypt-хешем
    A->>A: Сверить currentPassword и вычислить хеш newPassword
    A->>D: Обновить пароль при совпадении старого хеша и очистить токен сброса
    A->>Q: resetPasswordSuccess с receiverEmail и username
    A-->>C: 200 с message
```

```json
{
  "currentPassword": "<current-password>",
  "newPassword": "<new-password>"
}
```

Нужен JWT пользователя. Оба поля обязательны и имеют длину 4–12 символов. Auth берёт ID из JWT, сверяет `currentPassword` с сохранённым хешем, обновляет хеш и очищает токен сброса. Запись обновляется только при совпадении хеша, с которым сверили пароль. Публикуется событие `resetPasswordSuccess`. Успех — `200` с `{ message }`. Неверный пароль даёт `400`, отсутствие пользователя в контексте запроса — `401`.

## Маршруты текущего пользователя

`currentUserRoutes()` регистрирует три маршрута, которые используют сессию из входа или регистрации.

### Текущий пользователь и обновление JWT

- `GET /currentuser` передаётся без body и параметров. Auth читает запись по `req.currentUser.id`. Ответ `200` содержит `{ message, user }`. Если записи по ID нет, `user` равен `null`.
- `GET /refresh-token/:username` передаётся без body. В `:username` подставляется имя пользователя из ответа входа. Auth находит запись по имени и проверяет совпадение её ID с ID из текущего JWT. Ответ `200` содержит `{ message, user, token }`, а Gateway заменяет JWT в cookie. Отдельный refresh token этот маршрут не использует. При отсутствии подходящей учётной записи или совпадающего ID auth отвечает `401`.

### Повторная отправка письма

```json
{
  "email": "demo.user@example.com",
  "userId": 123
}
```

`userId` берётся из `user.id` и может быть числом или строкой с тем же ID. Auth сравнивает его с ID из JWT, а email — с email этой учётной записи после приведения к нижнему регистру. Если значения расходятся, auth отвечает `400`. При успехе создаётся новый токен из 20 случайных байтов в hex, `emailVerified` становится `0` и публикуется событие `verifyEmail`. Auth возвращает `201`, Gateway — `200`. В ответе `user` берётся из записи, загруженной до обновления.

## События RabbitMQ

Все перечисленные события публикуются как JSON в exchange типа `direct`.

| Когда | Exchange | Routing key | Поля JSON |
| --- | --- | --- | --- |
| После создания записи при регистрации | `jobber-buyer-update` | `user-buyer` | `username`, `email`, `profilePicture`, `country`, `createdAt`, `type: "auth"` |
| Регистрация или повторная отправка письма | `jobber-email-notification` | `auth-email` | `receiverEmail`, `verifyLink`, `template: "verifyEmail"` |
| Запрос ссылки сброса | `jobber-email-notification` | `auth-email` | `receiverEmail`, `username`, `resetLink`, `template: "forgotPassword"` |
| Успешный сброс или смена пароля | `jobber-email-notification` | `auth-email` | `receiverEmail`, `username`, `template: "resetPasswordSuccess"` |

Notification service привязывает durable-очередь `auth-email-queue` к `jobber-email-notification` по ключу `auth-email`. Consumer берёт адрес, шаблон и параметры из JSON и передаёт их почтовому транспорту. Письмо отправляется отдельным процессом. HTTP-ответ auth-сервиса не подтверждает доставку. Ошибки публикации auth-продюсер пишет в лог.

## Где смотреть код

- Gateway. [Маршруты](../jobber-gateway-service/src/routes.ts), [сессия и пересылка JWT](../jobber-gateway-service/src/server.ts), [вызовы auth-сервиса](../jobber-gateway-service/src/services/api/auth.service.ts).
- Auth. [Маршруты](src/routes.ts), [контроллеры](src/controllers/), [схемы входных данных](src/schemas/), [запросы к MySQL](src/services/auth.service.ts), [модель auths](src/models/auth.schema.ts).
- Уведомления. [Публикация событий](src/queues/auth.producer.ts), [consumer](../jobber-notification-server/src/queues/email.consumer.ts), [почтовый транспорт](../jobber-notification-server/src/helper.ts).
- Запросы для ручного запуска через Gateway. [apiCalls/auth.http](../../apiCalls/auth.http).
