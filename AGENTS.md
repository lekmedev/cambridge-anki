# AGENTS.md

Trước khi sửa code, đọc **HANDOFF.md** (trạng thái, quyết định kiến trúc, các ràng buộc đã kiểm chứng)
và **docs/CREEK.md** (bản đang chạy thật: Traefik/Cloudflare, luồng dán link, gửi thẳng vào Anki).

Điểm bắt buộc nhớ:

- Cambridge chặn Cloudflare ở **nhiều** IP server (403 cả HTML **và** mp3) ⇒ mặc định dữ liệu lấy qua Chrome extension (`extension/`). Trên creek, `POST /api/fetch` (fetch HTML công khai như browser thường, **không** Playwright) hiện chạy được; nếu bị chặn thì trả 502 và đường dự phòng là extension. Đừng thêm scrape bằng browser headless.
- Nghĩa lấy từ trang `english-vietnamese` (VI-first); trang EN chỉ cấp IPA US/audio/CEFR. Không ghép sense bằng similarity.
- Thẻ phải tối giản: 1 nghĩa chính/từ loại, 1 ví dụ, định nghĩa EN tắt mặc định.
- GUID note = `cam-<senseId>`; `MODEL_ID`/`DECK_ID` cố định trong `web/lib/apkg.ts`.
- Không commit `web/tests/fixtures/*.html` (bản quyền), `.env`, `docker-compose.override.yml`.
- Windows: dùng `cmd /c npm.cmd …` / `cmd /c npx.cmd …` (PowerShell chặn .ps1).
- UI: `web/app/page.tsx` + `web/app/globals.css` (Quizlet-style, font Lexend tự host ở `web/public/fonts`; `web/Dockerfile` phải copy `public/`). Chi tiết + việc còn tồn: HANDOFF.md §12.

## Luồng "gửi thẳng vào Anki"

`app/api/anki/route.ts` nói chuyện HTTP với add-on `creek-anki-connect` (repo
https://github.com/lekmedev/anki-desktop, cổng 8765) — action `createDeck`, `createModel`,
`storeMediaFile`, `addNotes`, `sync`. Dedupe phía app dùng query
`deck:"X" note:"Y" "<field đầu>" "tag:pos::*"` để không nuốt thẻ cùng từ khác từ loại.
Add-on tự sync AnkiWeb sau mỗi lần thêm thẻ nếu có credential trong `.env` của anki-desktop.

Thay đổi hành vi thẻ (field, template, CSS) phải sửa **cả hai** nơi: `web/lib/apkg.ts` (đường
.apkg) và payload của `app/api/anki/route.ts` (đường AnkiConnect) — nếu không hai đường sẽ ra
thẻ khác nhau.
