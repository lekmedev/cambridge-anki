# HANDOFF — Cambridge → Anki

File này để session/người tiếp theo tiếp tục công việc mà không cần đọc lại toàn bộ hội thoại.
Cập nhật lần cuối: 2026-12-15.

> **Cập nhật 2026-12-15 — đọc trước khi làm gì thêm:** repo này giờ có thêm luồng
> dán link Cambridge trên web (không cần extension) và gửi thẳng thẻ vào Anki desktop
> headless. Xem `docs/CREEK.md` (deployment đang chạy: Traefik/Cloudflare, `/api/fetch`,
> `/api/deck`, `/api/anki`) và `AGENTS.md`. Phần dưới đây mô tả kiến trúc P1a/P1b gốc,
> vẫn đúng cho đường extension + `.apkg`.
>
> - `POST /api/fetch {url}` — server fetch trang Cambridge EN + VI, dựng entry (rate limit 6/phút/IP).
> - `GET|POST|DELETE /api/deck` — bộ thẻ gom trong RAM.
> - `POST /api/pack` nhận thêm `ids[]`/`entries[]` — xuất `.apkg` nhiều từ.
> - `GET|POST /api/anki` — đẩy thẻ + audio thẳng vào collection Anki qua add-on
>   `creek-anki-connect` (repo https://github.com/lekmedev/anki-desktop, cổng 8765, AnkiConnect v6);
>   add-on đó tự sync AnkiWeb sau mỗi lần thêm thẻ. Env: `ANKICONNECT_URL` (để trống = tắt nút).
> - Sửa field/template/CSS của thẻ phải sửa cả `web/lib/apkg.ts` và payload trong
>   `web/app/api/anki/route.ts`.
>
> **Cập nhật 2026-12-15 (UI) — đã merge PR #1, #2:** giao diện `/` đã đổi sang phong cách
> Quizlet "Thư viện của bạn" (nền tối, sidebar, pill tabs, banner dán link, danh sách bộ thẻ
> dạng row), chữ đã rút gọn và mobile đã giãn thoáng. Chi tiết file sửa, hành vi UI và việc
> còn tồn: xem §12.

---

## 1. TL;DR

Web app nhận dữ liệu từ một trang từ điển Cambridge (do **Chrome extension** lấy hộ) và xuất file `.apkg` để import vào Anki, kèm **audio phát âm US** và **nghĩa tiếng Việt**.

- Backend: Next.js 16 (App Router, TS), chạy localhost hoặc VPS (Docker + Caddy).
- Frontend capture: Chrome extension MV3 (đọc DOM + fetch trang VI + fetch mp3 cùng origin).
- Đóng gói: tự viết builder `.apkg` (schema 11) bằng `node:sqlite` + `jszip`, không dùng thư viện ngoài.
- Trạng thái: **P1a hoàn tất và đã test e2e**; P1b/P2/P3 chưa làm.

Lệnh nhanh:

```bash
cd web && npm install
npm run dev            # http://localhost:3000
npm test               # 5 test (parser + apkg)
npm run build          # build production (output standalone)
```

---

## 2. Ràng buộc kỹ thuật QUAN TRỌNG NHẤT (đừng thiết kế lại)

Đã đo thực tế, không phải phỏng đoán:

| Thử | Kết quả |
|---|---|
| `fetch` HTML trang EN/VI từ server | **403 Cloudflare** ("Just a moment...") |
| `fetch` file mp3 `/media/english/us_pron/...mp3` (có/không Referer, có/không `/vi/`) | **403** |
| Nội dung trong HTML tĩnh (khi đã có HTML) | đủ 100% dữ liệu |

⇒ **Không được** quay lại hướng "server tự fetch link". HTML **và** audio chỉ lấy được trong phiên trình duyệt đã vượt Cloudflare. Đó là lý do extension tồn tại, và tại sao content script chạy trên origin `dictionary.cambridge.org` có thể `fetch` được cả trang VI lẫn mp3 (same-origin + cookie `cf_clearance`).

Nếu sau này muốn "dán link là xong" thì phải dùng browser thật (Playwright + Chrome + profile persistent) hoặc FlareSolverr — **chưa test, chưa làm**.

---

## 3. Hai dataset khác nhau (lý do có kiến trúc "VI-first")

| | `/dictionary/english/home` | `/dictionary/english-vietnamese/home` |
|---|---|---|
| HTML | hiện đại: `.entry-body__el`, `.pos-header` | kiểu cũ: `.di.english-vietnamese`, `.di-body .pos-body` |
| Số nghĩa | 29 (gộp 3 từ điển: CALD `ID_`, `CACD_`, `CBED_`) | 10 |
| POS | 8 block, **lặp** (noun, adverb, adjective ×2) | 3 |
| Sense id | `ID_00015471_01`… | `PS000158xx` — **không liên quan** |
| CEFR | có (`.epp-xref`) | **không có** |
| Nghĩa Việt | ❌ | ✅ `.trans.dtrans` trong từng `.def-block` |

**Đã đo thử ghép tự động 2 dataset bằng độ giống định nghĩa (Jaccard): điểm 0.18–0.5 và ghép SAI** (vd "nhà hộ sinh" → "a place where people stay while working"). Vì vậy:

> **Nghĩa = sense của trang VI** (định nghĩa EN + VI nằm cùng 1 def-block ⇒ luôn đúng cặp).
> **Trang EN chỉ cấp**: headword, IPA US, audio US, CEFR, và danh sách sense EN *không có bản Việt* (ẩn mặc định).

Đừng "cải tiến" bằng cách ghép sense bằng similarity — đã chứng minh sai.

---

## 4. Luồng dữ liệu

```
[Chrome extension]
 popup.js  ──"CAPTURE"──►  content.js (chạy trên trang Cambridge)
                             ├─ htmlEn = document.documentElement.outerHTML
                             ├─ fetch /dictionary/english-vietnamese/<word>  (same-origin)
                             ├─ fetch các mp3 /media/.../us_pron/*.mp3        (same-origin)
                             └─ trả { url, urlVi, htmlEn, htmlVi, audios[{path,b64}] }
                                    │ chrome.runtime.sendMessage "UPLOAD"
                                    ▼
                          background.js ──POST /api/capture──► [Next.js]
                                                                 ├─ parse/en.ts
                                                                 ├─ parse/vi.ts
                                                                 ├─ merge.ts → Entry
                                                                 ├─ store.ts (RAM, TTL 30', max 40)
                                                                 └─ trả { id }
                          chrome.tabs.create("‹appUrl›/?e=<id>")
                                    ▼
 app/page.tsx  ──GET /api/entry/:id──► preview (sửa nghĩa VI, tick sense)
               ──POST /api/pack──────► build .apkg (client tải file)
```

Chú ý: **đóng gói .apkg chạy ở server** (`/api/pack`), trả binary cho client tải.

---

## 5. Bản đồ file

```
web/
  next.config.ts            output: "standalone" (bắt buộc cho Docker)
  app/
    page.tsx                UI chính (client component): tabs Tạo thẻ / Bộ thẻ / Cài đặt + topbar/sidebar/banner/sticky bar
    layout.tsx              metadata + viewport (themeColor #0a092d, colorScheme dark)
    api/capture/route.ts    nhận payload extension; token + rate limit + size guard
    api/entry/[id]/route.ts trả Entry đã parse theo id trong RAM
    api/pack/route.ts       Entry + options → .apkg (binary)
    api/health/route.ts     healthcheck cho Docker
    globals.css             style toàn bộ UI Quizlet-style (không Tailwind); @font-face Lexend; breakpoints 1023/760/600/420/360
  public/fonts/             lexend-{vietnamese,latin-ext,latin}.woff2 — font tự host, không gọi Google lúc chạy
  lib/
    types.ts                Entry / WordGroup / Sense / CapturedAudio
    parse/text.ts           clean(), normalizeAudioPath(), slug(), hash8(), similarity()
    parse/en.ts             parser trang EN hiện đại
    parse/vi.ts             parser trang EN–VI kiểu cũ
    parse/merge.ts          VI làm xương + EN bổ sung + cảnh báo
    notes.ts                Entry → note Anki + template + CSS thẻ
    apkg.ts                 builder .apkg schema 11 (node:sqlite + jszip)
    store.ts                file store id → Entry (entries/<id>.json + deck.json, không TTL)
    ratelimit.ts            12 request/phút/IP
  tests/
    parse.test.ts           4 test parser/merge/pack (skip nếu thiếu fixture)
    apkg.test.ts            1 test đóng gói + đọc lại bằng sqlite
    fixtures/README.md      hướng dẫn tạo fixture (HTML Cambridge không commit)
  scripts/
    entry.ts                in Entry tóm tắt từ 2 file HTML
    e2e.ts                  test end-to-end qua HTTP (capture → entry → pack)
    card-preview.ts         in nội dung thẻ để so sánh minimal/full
    tpl-check.ts            kiểm tra template có/không audio mặt sau
extension/
  manifest.json             MV3; host_permissions cambridge + localhost; optional_host_permissions */*
  content.js                capture() + normPath/usAudioPaths/toBase64/fetchHtml
  background.js             upload() + mở tab app
  popup.html/js             nút Capture + trạng thái
  options.html/js           appUrl + token + xin quyền domain (chrome.permissions.request)
Dockerfile (web/, copy thêm public/ vào runtime để có font), docker-compose.yml, Caddyfile, .env.example, DEPLOY.md
PLAN.md                     plan v4 + trạng thái
README.md                   hướng dẫn dùng
```

---

## 6. Chi tiết cần biết khi sửa code

### 6.1 Parser EN (`lib/parse/en.ts`)
- Block: `.entry-body__el`; POS: `.dpos-h .pos.dpos`; headword: `.dpos-h .hw`
- US pron: `.dpron-i` có class `us` → `.dipa` và `source[type="audio/mpeg"]`
- Định nghĩa: `.def.ddef_d`; ví dụ: `.def-body .eg.deg`; CEFR: `.epp-xref`
- Phrase (at home, take home): `.phrase-block` → `.phrase-title`
- **Cảnh báo**: POS bị lặp do gộp nhiều từ điển ⇒ merge phải dedupe theo `senseId`/definition.

### 6.2 Parser VI (`lib/parse/vi.ts`)
- Container: `.entry-body .di.english-vietnamese`
- Header/POS: `.di-body` → `prevAll(".dpos-h")` (không phải `.pos-header`)
- Headword: ưu tiên `.dpos-h .dhw`; **không** dùng `$("h1.hw").text()` trực tiếp — h1 chứa text ẩn dạng "Translation of home – English–Vietnamese dictionary".
- Nghĩa VI: `.def-body .trans.dtrans`; định nghĩa EN: `.def.ddef_d`; ví dụ: `.eg.deg`

### 6.3 Chuẩn hoá audio (`parse/text.ts`)
Trang tải bằng locale vi có path `/vi/media/...`. Luôn bỏ tiền tố locale:
```
/^\/[a-z]{2}(-[a-z]{2})?\/media\// → "/media/"
```
Chỉ nhận audio US: `/\/us_pron\//`. UK bị bỏ (yêu cầu của chủ dự án).

### 6.4 Note Anki (`lib/notes.ts`)
Fields (10): `Word, IpaUs, AudioUs, Pos, Cefr, DefEn, DefVi, Examples, Synonyms, SourceUrl`

- **Mặc định tối giản** (yêu cầu chủ dự án: "flashcard phải nhanh, Cambridge lặp nhiều nghĩa"):
  - preview tick sẵn **1 nghĩa chính/từ loại**
  - `DefVi` là **1 dòng** nối bằng `·`, không phải `<ol>`
  - `DefEn` **rỗng** mặc định (chỉ điền khi `includeDefinitionEn`)
  - **1 ví dụ**, ưu tiên câu chứa headword, cắt 140 ký tự
  - sense EN thừa chỉ xuất khi `includeExtraEn`
- Audio: `[sound:cam_us_<slug>_<hash8(path)>.mp3]` — **hash theo path nên nhiều từ loại dùng chung 1 file**, không nhân bản media.
- Audio tự phát (Anki autoplay). Có option `audioOnBack` → nếu false thì `modelDef()` cắt `{{AudioUs}}` khỏi `afmt`.
- GUID = `cam-<senseId PS…>` ⇒ import lại **update, không nhân đôi**. Đừng đổi sang hash của definition.

### 6.5 Builder .apkg (`lib/apkg.ts`)
Tự viết, **không dùng genanki/anki-apkg-export**:
- `node:sqlite` `DatabaseSync(":memory:")` + `.serialize()` → bytes `collection.anki2`
- Schema **11**; `col.ver=11`, `col.crt/mod` = **giây**, `col.scm` = **ms**
- Bảng: col, notes, cards, revlog, graves + index
- `notes.sfld` = field 1 đã strip HTML; `csum` = 8 hex đầu SHA1 → int
- `models[MODEL_ID]` = 1700000000001, `decks[DECK_ID]` = 1700000000002 (cố định để import lại cập nhật đúng model/deck)
- `req` được tính từ field xuất hiện trong `qfmt`
- zip: `collection.anki2` + file media đặt tên số `0,1,2…` + file `media` = JSON `{"0":"tên.mp3"}`

### 6.6 Bảo mật / production
- `CAPTURE_TOKEN`: bắt buộc khi `NODE_ENV=production` (nếu thiếu và không có `ALLOW_NO_TOKEN=1` → 503; sai token → 401)
- Rate limit 12 req/phút/IP (đọc `x-forwarded-for`)
- Body ≤ 12MB; `audios` cắt còn 12 file
- Store bền trên đĩa: `DATA_DIR` (mặc định `/app/data`, volume `cambridge-anki_app_data`) — `entries/<id>.json` + `deck.json`, không TTL

### 6.7 Extension
- `manifest.json`: `host_permissions` = cambridge + localhost; `optional_host_permissions` = `http://*/*`, `https://*/*`
- Options phải gọi `chrome.permissions.request({origins: [origin + "/*"]})` trước khi lưu → nhờ vậy dùng được domain VPS bất kỳ mà không sửa manifest
- Content script **chỉ** inject ở `https://dictionary.cambridge.org/dictionary/*`; nếu cài extension sau khi đã mở trang thì phải reload trang
- Upload đi qua background (service worker) để không vướng CORS

---

## 7. Kết quả test hiện tại (dùng làm baseline)

```
npm test → 5/5 pass
  ✔ parse EN page            (home, 8 block, IPA hoʊm, audio /media/english/us_pron/...)
  ✔ parse VI page            (3 POS, 5+3+2 nghĩa, nghĩa đầu "nhà; chỗ ở")
  ✔ merge VI spine           (3 group, noun CEFR A1, extras>0, 0 warning)
  ✔ buildPack                (3 note, GUID cam-PS00015899, 1 media dùng chung)
  ✔ buildApkg                (zip: collection.anki2 + media + 0; col.ver=11)

e2e qua HTTP (prod standalone, có token):
  capture 200 → id, 3 groups, warnings=[]
  entry   200
  pack    200 → .apkg ~3.6KB, 2 media, 3 note, 10 field/note
  health  200 | capture không token 401 | token sai 401
```

Thẻ `home` mặc định: 3 thẻ (noun/adjective/adverb), mặt sau ~116 ký tự.

---

## 8. Việc còn lại (theo thứ tự ưu tiên)

**P1b**
1. Thêm card template: Listening (mặt trước chỉ audio + badge POS), Production (VI→EN), Cloze (ví dụ có `{{c1::word}}`).
2. Đo **độ phủ trang VI** trên ~20 từ thật (từ chuyên ngành như `resilience` có thể không có trang VI) → quyết định UI khi thiếu.
3. Test import thật trên Anki desktop + AnkiDroid (xác nhận audio phát, font, không nhân đôi khi import 2 lần).

**P2**
4. SQLite (`node:sqlite`) trên volume: lịch sử entry + packs + bản sửa nghĩa VI.
5. Batch: nhiều URL → 1 .apkg.
6. Cache audio theo path (hiện mỗi lần capture đều tải lại mp3).

**P3**
7. Đóng gói extension (zip / Chrome Web Store).
8. (Tuỳ chọn) auto-extract bằng Playwright + Chrome profile persistent — chỉ làm nếu chấp nhận rủi ro.

---

## 9. Môi trường & lệnh (Windows)

- Node **24.20**, npm **11.19**. PowerShell chặn `npm.ps1`/`npx.ps1` ⇒ dùng `cmd /c npm.cmd …`, `cmd /c npx.cmd …`
- TS script chạy bằng `tsx` (`npx.cmd tsx scripts/e2e.ts`); test bằng `node --import tsx --test tests/*.test.ts`
- Repo **không có** `gh` CLI; git chưa cấu hình identity ở máy này (nếu commit phải set `user.name`/`user.email`)
- Docker **chưa cài** trên máy dev ⇒ đã test Docker-layout bằng cách chạy `node .next/standalone/server.js` trực tiếp

---

## 10. Không được làm

- ❌ Commit file HTML của Cambridge (`web/tests/fixtures/*.html` đã bị ignore) — bản quyền.
- ❌ Public deck / mở API công khai — ToS Cambridge; chỉ dùng học cá nhân.
- ❌ Quay lại hướng scrape phía server (đã chứng minh 403).
- ❌ Đổi GUID sang hash định nghĩa (sẽ nhân đôi thẻ khi import lại).
- ❌ Đổi `MODEL_ID`/`DECK_ID` (sẽ tạo model/deck mới thay vì cập nhật).

---

## 11. Troubleshooting nhanh

| Hiện tượng | Nguyên nhân thường gặp |
|---|---|
| Extension "Không gọi được …" | app chưa chạy / chưa cấp quyền domain trong Options |
| 401 | token trong Options ≠ `CAPTURE_TOKEN` |
| 429 | bấm capture > 12 lần/phút |
| Thẻ im lặng | từ không có audio US (xem warning trong preview); hoặc Anki tắt autoplay |
| Preview không mở | id hết hạn 30 phút hoặc server vừa restart (store RAM) |
| Nghĩa VI sai/thiếu | trang `english-vietnamese` không có từ đó → nhập tay trong preview |
| Test parser skip | thiếu fixture HTML (xem `web/tests/fixtures/README.md`) |

---

## 12. Giao diện web — Quizlet-style (2026-12-15)

Đã merge vào `main` (641dd0b): PR #1 (redesign, 76db60d) + PR #2 (rút gọn chữ b22b3b8, giãn thoáng mobile b40a8bc).

### Cấu trúc UI (`web/app/page.tsx`)
- Một client component `Home`; logic cũ giữ nguyên (entry/selected/token/deck/anki/handlers), thêm state UI:
  `tab` (`create` | `deck` | `settings`), `search`, `drawerOpen` (drawer mobile), `collapsed` (thu sidebar desktop),
  `searchOpen` (overlay search mobile), refs `urlInputRef`, `tokenInputRef`, `searchInputRef`.
- **Topbar** (fixed 64px desktop / sticky 56px mobile): menu, brand, search lọc bộ thẻ (mobile mở overlay bằng icon kính lúp),
  nút vàng CTA (chưa có token → "Nhập mã truy cập"; có token + có deck → "Tải .apkg (n)"), nút `+` (về tab Tạo thẻ + focus ô link),
  avatar mở Cài đặt.
- **Sidebar** (240px desktop, drawer mobile): nav Tạo thẻ / Bộ thẻ (badge số từ) / Cài đặt; danh sách từ trong bộ thẻ
  (bấm → tab Bộ thẻ + lọc theo từ); trạng thái token + Anki desktop.
- **Main**: h1 "Thư viện của bạn", pill tabs, banner dán link Cambridge (submit = `fetchFromUrl`, tự chuyển tab Tạo thẻ),
  flash message, rồi panel theo tab:
  - `create`: empty/loading/error/ready; ready = word head + badges + warnings + panel "Chọn nghĩa"
    (GroupEditor/SenseRow giữ logic cũ) + sticky bar (Tuỳ chọn / Thêm vào bộ / Gửi vào Anki / Tải .apkg).
  - `deck`: list row kiểu Quizlet (icon, headword, "n nhóm từ loại · n audio", nút xoá), nút Tải .apkg / Gửi vào Anki / Xoá hết,
    empty + empty-search.
  - `settings`: Mã truy cập (input + meter 48 ký tự + trạng thái) + Tuỳ chọn thẻ (deckName, 3 checkbox, note audio).
    **Đã chuyển từ block cũ sang tab này**; nút "Tuỳ chọn" ở sticky bar mở nhanh.
- Icons: SVG tự vẽ trong `Icon` (union `IconName`), không dùng emoji/unicode làm icon.
- Luồng token giữ nguyên: `?k=` tự lưu localStorage `ankiToken` + cookie `anki_token`; `?e=<id>` tải entry;
  401 → `setShowToken(true)` + `setTab("settings")`.

### CSS & font (`web/app/globals.css`)
- Tokens Quizlet: `--bg #0a092d`, `--surface #2e3856`, `--blue #4255ff`, `--yellow #ffcd1f`, `--ink #f6f7fb`,
  `--ink-2 #d9dde8`, `--muted #a3acc9`, `--nav-active #282e3e`; radius 16 card / 999 pill;
  font **Lexend** 500–800 (self-host 3 subset ở `web/public/fonts`, @font-face đầu file).
- Breakpoints: `≤1023px` (topbar sticky 56px + search overlay, sidebar drawer, main padding-top 0, sticky bar 1 hàng cuộn ngang,
  settings 1 cột), `≤760px` (ẩn page-sub + hint banner, banner 1 hàng input+nút, ẩn icon/label banner, panel gọn),
  `≤600px` (ẩn nút vàng topbar), `≤420px` (nút Tuỳ chọn icon-only), `≤360px` (brand/icon nhỏ hơn).
- Input mobile để `font-size: 16px` (tránh iOS auto-zoom). Contrast các cặp chính đạt WCAG AA (≥ 4.5:1).
- `web/Dockerfile`: thêm `COPY --from=builder --chown=nextjs:nodejs /app/public ./public` — thiếu dòng này font sẽ 404 trong Docker.

### Kiểm chứng đã làm
- `npx.cmd tsc --noEmit`, `npm.cmd test` (5/5), `npm.cmd run build` pass.
- Chạy bản standalone thật (`node .next/standalone/server.js`) + Chrome CDP ở 390×844, 360×800 và desktop 1440×900:
  không tràn ngang, không cắt nút, search overlay OK, drawer OK; `impeccable detect --json --changed` → `[]`.
- Local test: `PORT=3000 HOSTNAME=0.0.0.0 CAPTURE_TOKEN=<48hex> node .next/standalone/server.js`;
  seed entry bằng `POST /api/capture` với fixture `web/tests/fixtures/home-{en,vi}.html`
  (vì `POST /api/fetch` bị Cloudflare 403 từ IP local).

### Việc còn lại / lưu ý
- Deploy live (creek): `cd ~/apps/cambridge-anki && git pull --rebase origin main && docker compose up -d --build`
  (nhớ build lại để có `public/fonts`), sau đó hard-refresh để nhận CSS/font mới.
- `/api/pack` hiện **chưa kiểm tra token** (`tokenOk`) — nên thêm nếu muốn chặn tải .apkg khi không có mã
  (các API khác đã chặn: fetch, capture, deck, anki).
- Token thật: `.env` trên creek (`CAPTURE_TOKEN`); UI tab Cài đặt hiển thị lại mã đã lưu; `?k=<token>` tự lưu.
- Nếu đổi copy/nhãn: sửa trực tiếp trong `web/app/page.tsx` (đã rút gọn ở PR #2 — giữ ngắn, tránh thêm lại hint dài).

---

## 13. Format thẻ Anki mới — theo ghi chú Claude (2026-12-15)

Nguồn format: 3 ghi chú trên p.8biz.net — `/raw/front`, `/raw/back`, `/raw/styling` (Claude xử lý).
Đã áp dụng vào `web/lib/notes.ts` (`CSS`, `TEMPLATES`, `modelDef`) — nguồn duy nhất cho cả 2 đường xuất:
`.apkg` (`app/api/pack/route.ts`) và AnkiConnect (`app/api/anki/route.ts`).

- **Fields**: giữ nguyên 10 field cũ (`Word, IpaUs, AudioUs, Pos, Cefr, DefEn, DefVi, Examples, Synonyms, SourceUrl`);
  template mới chỉ dùng 9 field (không dùng `Synonyms`). `MODEL_ID`/`DECK_ID` không đổi.
- **Front** (`qfmt`): `.word` + `.pronunciation` (IPA, audio, badge POS, badge CEFR).
- **Back** (`afmt`): phần đầu giống front + `{{#DefVi}}` → `.vi`, `{{#Examples}}` → `.eg`,
  `{{#DefEn}}` → `.en`, `{{#SourceUrl}}` → `.hint`.
- **CSS**: theme variables trong `.card` (light `#f5f7fb`/`#263244`, badge indigo `#e0e7ff`/`#4338ca`),
  dark mode qua `.nightMode.card, .nightMode .card, .night_mode.card, .night_mode .card` (`#171c26`…),
  `.replay-button` màu `--icon`, `.eg` có border-left, `.hint` có border-top.
  Có thêm 1 rule nhỏ `.card a { color: var(--badge-fg); }` để link "Cambridge" đọc được ở dark mode
  (CSS gốc của Claude không style link).
- **audioOnBack=false**: `modelDef` bỏ dòng `{{#AudioUs}}…{{/AudioUs}}` khỏi `afmt` (front vẫn có audio)
  bằng regex `stripAudio`.
- **Test**: `web/tests/model.test.ts` (2 test: format + audioOnBack); `npm test` = 7 test.
- **Lưu ý collection đã có note type "Cambridge Word"**: add-on `creek-anki-connect` chỉ có `createModel`,
  nếu model đã tồn tại thì bị bỏ qua (`already exists`) → collection hiện có **không tự nhận CSS/template mới**
  qua đường "Gửi vào Anki". File `.apkg` xuất mới dùng format mới ngay (import vào Anki sẽ cập nhật note type).
  Muốn AnkiConnect tự cập nhật model cũ thì cần thêm action kiểu `updateModel` vào add-on repo
  `lekmedev/anki-desktop` rồi gọi từ `web/app/api/anki/route.ts`.
