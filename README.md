# Cambridge → Anki

Tạo bộ thẻ Anki (có **audio phát âm US** + **nghĩa tiếng Việt**) từ một trang từ điển Cambridge.

## Vì sao cần extension?

Cambridge chặn Cloudflare ở phía server: fetch HTML **và** file mp3 đều trả 403. Dữ liệu chỉ lấy được trong phiên trình duyệt đã vượt Cloudflare → extension đọc trang đang mở, tự fetch trang tiếng Việt và audio cùng origin, rồi gửi về app.

## Yêu cầu

- Node.js 20+ (đang chạy 24)
- Chrome / Edge / Cốc Cốc (bất kỳ trình duyệt Chromium nào)

## Chạy app

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

Kiểm thử:

```bash
cd web
npm test           # parser + apkg (dùng fixture HTML thật)
```

## Cài extension

1. Mở `chrome://extensions`
2. Bật **Developer mode**
3. **Load unpacked** → chọn thư mục `extension/`
4. (tuỳ chọn) Chuột phải icon → **Options** → đổi app URL nếu không dùng `http://localhost:3000`

## Dùng

1. Mở một từ trên `dictionary.cambridge.org`
2. Bấm icon extension → **Capture từ này**
3. Tab app tự mở với dữ liệu vừa lấy
4. Sửa nghĩa Việt / bỏ nghĩa không cần → **Tải .apkg**
5. Mở Anki → File → Import → chọn file

Import lại cùng một từ sẽ **cập nhật thẻ cũ**, không tạo thẻ trùng (GUID ổn định theo `senseId` của Cambridge).

## Audio tự phát

Audio nằm trong field dưới dạng `[sound:...]` nên **Anki tự phát khi mở thẻ**, không cần bấm play. Nếu không nghe thấy, kiểm tra:

- **Anki desktop**: Tools → Preferences → **Audio** → bật *Automatically play audio* (hoặc bỏ tick *Don't play audio automatically*)
- **AnkiDroid**: Settings → Reviewing → **Auto-play media / Automatically play media**
- **AnkiMobile**: Settings → Review → *Auto-play audio*

Trong app có checkbox *"Phát lại audio khi xem đáp án"*: tắt nếu bạn chỉ muốn nghe 1 lần ở mặt trước.

Lưu ý: nếu từ đó không có audio US (một số entry hiếm), thẻ sẽ im lặng — preview có cảnh báo.

## Chạy trên VPS

Xem [DEPLOY.md](./DEPLOY.md) — có sẵn `docker-compose.yml`, `web/Dockerfile`, `Caddyfile` (HTTPS tự động), token bảo vệ và rate limit.

## Cấu trúc

```
web/
  app/                  UI + API route (capture, entry, pack)
  lib/parse/            parser trang EN (modern) + trang VI (legacy)
  lib/merge.ts          ghép nghĩa VI làm xương, EN cấp IPA/audio/CEFR
  lib/notes.ts          Entry → note Anki
  lib/apkg.ts           đóng gói .apkg (schema 11 + media)
  tests/                fixture HTML thật + unit test
extension/              MV3: popup, content script, background upload
```

## Ghi chú

- Chỉ phát âm **US**.
- Trang `english-vietnamese` là từ điển khác với từ điển Anh: số nghĩa ít hơn, không có CEFR. Vì vậy nghĩa lấy từ trang VI (luôn đúng cặp EN–VI), còn IPA/audio/CEFR lấy từ trang EN.
- Nghĩa tiếng Anh không có bản Việt được giữ nhưng **ẩn mặc định** (bật bằng checkbox trước khi tải).
- **Chế độ tối giản (mặc định):** mỗi từ loại chỉ 1 nghĩa chính + 1 ví dụ; định nghĩa tiếng Anh tắt mặc định. Thẻ "home" (3 từ loại) có mặt sau ~116 ký tự thay vì ~1.100.
- Chỉ dùng cho mục đích học cá nhân; không public deck hoặc mở API công khai (ToS của Cambridge).

## Trạng thái

- ✅ P1a: extension capture, parser EN/VI, preview sửa nghĩa, 1 card "Recognition EN→VI", .apkg có audio
- ⬜ P1b: card Listening/Production/Cloze, đo độ phủ trang VI, test AnkiDroid
- ⬜ P2: batch nhiều từ, lịch sử, SQLite
- ⬜ P3: VPS (Caddy + token), đóng gói extension
