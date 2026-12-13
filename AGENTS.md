# AGENTS.md

Trước khi sửa code, đọc **HANDOFF.md** (trạng thái, quyết định kiến trúc, các ràng buộc đã kiểm chứng).

Điểm bắt buộc nhớ:

- Cambridge chặn Cloudflare ở server (403 cả HTML **và** mp3) ⇒ dữ liệu chỉ lấy qua Chrome extension (`extension/`). Đừng thêm scrape phía server.
- Nghĩa lấy từ trang `english-vietnamese` (VI-first); trang EN chỉ cấp IPA US/audio/CEFR. Không ghép sense bằng similarity.
- Thẻ phải tối giản: 1 nghĩa chính/từ loại, 1 ví dụ, định nghĩa EN tắt mặc định.
- GUID note = `cam-<senseId>`; `MODEL_ID`/`DECK_ID` cố định trong `web/lib/apkg.ts`.
- Không commit `web/tests/fixtures/*.html` (bản quyền).
- Windows: dùng `cmd /c npm.cmd …` / `cmd /c npx.cmd …` (PowerShell chặn .ps1).
