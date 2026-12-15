# Deploy trên creek (bản đang chạy thật)

Ghi chú vận hành của deployment `https://anki.8biz.net` — khác với `DEPLOY.md` (Cách A, VPS
dùng Caddy) ở các điểm dưới đây. Code trong repo này **chính là** bản đang chạy trên creek.

## Khác biệt so với DEPLOY.md (Cách A)

| DEPLOY.md | creek |
|---|---|
| Caddy xin cert, chiếm 80/443 | **Caddy tắt** (`!reset` trong `docker-compose.override.yml`) — 80/443 thuộc Traefik |
| HTTPS do Caddy | HTTPS do Cloudflare edge (`*.8biz.net` proxied) + Traefik `websecure` |
| `/opt/cambridge-anki` | `~/apps/cambridge-anki` |
| body limit 12MB ở Caddy | middleware Traefik `anki-bodylimit` (buffering 12.000.000 bytes) |

## Thành phần

- Container `cambridge-anki` (image `cambridge-anki-app`), Next.js standalone, node:24-alpine, user `nextjs` (non-root).
- Port: `0.0.0.0:3030 -> 3000` (host), đồng thời join network `hermes-webui_default` để Traefik gọi `http://cambridge-anki:3000`.
- Traefik routers `anki` (web) + `anki-https` (websecure, certResolver letsencrypt) trong `dynamic.yml` của Traefik.
- URL: https://anki.8biz.net

## Gửi thẳng vào Anki (add-on `creek-anki-connect`)

Nút **"Gửi vào Anki"** (1 từ) và **"Gửi cả bộ vào Anki"** đẩy thẻ trực tiếp vào collection
Anki desktop chạy headless trong container `anki-desktop` (repo riêng:
https://github.com/lekmedev/anki-desktop), không cần tải/import `.apkg` và không phụ thuộc PC
của user.

- Server: `POST /api/anki` (token như các API khác) — `createDeck` → `createModel`
  ("Cambridge Word", 10 field + CSS/template của app) → `storeMediaFile` (audio base64) →
  `addNotes` với `allowDuplicate:false, duplicateScope:"deck"` (import lại cùng từ = bỏ qua).
  `GET /api/anki` trả `{configured, reachable, version}` để UI biết có bật nút hay không.
- Env: `ANKICONNECT_URL=http://anki-desktop:8765` (container cùng network
  `hermes-webui_default`), `ANKICONNECT_KEY` để trống. Để trống URL = tắt nút.
- Dedupe phía app đã tính cả tag `pos::*`: cùng một từ có nhiều từ loại (`dash` noun+verb)
  là 2 thẻ, không bị nuốt thẻ thứ hai.
- Collection trong container là **riêng**. Muốn thẻ lên điện thoại: điền
  `ANKIWEB_USER`/`ANKIWEB_PASS` trong `.env` của `anki-desktop` → add-on tự sync AnkiWeb
  sau mỗi lần thêm thẻ (chi tiết + 3 cái bẫy của AnkiWeb sync: xem README repo `anki-desktop`).
- Đã test thật: `resilience` → 1 note + 1 audio (`cam_us_resilience_*.mp3`), gửi lại →
  `added:0, duplicates:1`; `dash` → 2 thẻ; sync AnkiWeb `required: 0`, media `ok`.

## Env (`.env`, mode 600, **không commit**)

- `CAPTURE_TOKEN` — bắt buộc ở production. Nhận qua header `x-capture-token` (extension/API)
  hoặc cookie `anki_token` (web UI, hạn 1 năm, set khi bấm Lưu hoặc mở `?k=<token>`).
  So sánh sau khi trim + lowercase; client lọc bỏ mọi ký tự không phải hex trước khi gửi.
  401 trả `{error, got, need}` để UI hiện đúng "gửi N ký tự, cần 48".
- `DOMAIN` / `EMAIL` — chỉ Caddy dùng, giữ cho compose không fail `${DOMAIN:?}`; không có hiệu lực.

`next.config.ts` đặt `Cache-Control: no-store` cho `/` và `/api/*` — Next mặc định gửi
`s-maxage=31536000`, Cloudflare có thể cache HTML cả năm và trả bundle cũ.

## Những gì đã thêm so với upstream

1. `app/api/fetch/route.ts` (mới) — `POST {url}` + `x-capture-token`. Nhận link Cambridge
   (`/dictionary/<dataset>/<word>`, kể cả link `/vi/...`), tự fetch trang EN + trang VI
   `english-vietnamese`, tải tối đa 8 audio US (≤400 KB/file), dựng entry, trả `{id}`.
   Rate limit 6/phút/IP. Chỉ chấp nhận host `*.cambridge.org`.
2. `app/api/deck/route.ts` (mới) — bộ thẻ đang gom trong RAM: `GET` list, `POST {id}` thêm,
   `DELETE ?id=` bỏ một từ, `DELETE ?all=1` xoá hết.
3. `app/api/pack/route.ts` — nhận thêm `ids[]` và `entries[]` (giữ nguyên `entry` cũ),
   ghép nhiều từ vào một `.apkg`, dedupe media theo tên.
4. `app/api/anki/route.ts` (mới) — client gửi thẻ sang add-on `creek-anki-connect`.
5. `lib/store.ts` — thêm `addToDeck/removeFromDeck/clearDeck/deckIds/deckEntries`.
6. `app/page.tsx` — ô dán link luôn hiển thị + nút "Lấy dữ liệu"; nút "＋ Thêm vào bộ";
   panel "Bộ thẻ (N từ)" + "Tải .apkg cho cả bộ"; nút "Gửi vào Anki"; ô "Mã truy cập" khi
   thiếu/sai token. Từ không có bản Việt → tự bật "Thêm nghĩa tiếng Anh" và hiện cảnh báo.
7. `app/globals.css` — `.queue`, `.chip`, sticky bar responsive cho mobile.

## Vận hành

```bash
cd ~/apps/cambridge-anki && git pull --rebase origin main && docker compose up -d --build
```

Đổi token: sửa `.env` → `docker compose up -d --force-recreate app` → nhập lại mã trong UI
(hoặc mở `?k=<token mới>`) và cập nhật Options của extension nếu đang dùng.

## Kiểm chứng

```bash
T=$(grep CAPTURE_TOKEN ~/apps/cambridge-anki/.env | cut -d= -f2)
curl -s https://anki.8biz.net/api/health
curl -s https://anki.8biz.net/api/anki          # {"configured":true,"reachable":true,"version":6,...}
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://anki.8biz.net/api/fetch -H 'content-type: application/json' -d '{}'   # 401
curl -s -X POST https://anki.8biz.net/api/fetch -H "x-capture-token: $T" -H 'content-type: application/json' \
  -d '{"url":"https://dictionary.cambridge.org/dictionary/english/home"}'          # {"id":...}
curl -s -X POST https://anki.8biz.net/api/pack -H "x-capture-token: $T" -H 'content-type: application/json' \
  -d '{"ids":["<id1>","<id2>"]}' -o deck.apkg && unzip -l deck.apkg
```

## Rủi ro đã biết

- **Chưa có DB**: entry + bộ thẻ lưu RAM, tối đa 40 entry / TTL 30 phút; restart container là mất
  (file `.apkg` đã tải vẫn còn). P2 upstream sẽ thêm SQLite.
- **Server-side fetch Cambridge** chạy được từ IP server (trang EN ~523 KB, VI ~263 KB, audio
  mp3 đều 200). Nhưng đây là Cloudflare + ToS của Cambridge: nếu IP bị chặn thì `/api/fetch`
  trả 502 kèm lý do, và đường dự phòng vẫn là extension (chạy trong phiên browser).
  Không chạy Playwright/browser trên server để vượt chặn.
- Rate limit 12 req/phút/IP (`/api/capture`), 6 req/phút/IP (`/api/fetch`), dựa trên
  `x-forwarded-for` do Traefik set.
- Test `tests/apkg.test.ts` fail sẵn từ upstream khi chạy trong container (`unable to open
  database file` do nó tự cắt `/` đầu pathname) — không liên quan thay đổi; `tsc --noEmit` sạch.
