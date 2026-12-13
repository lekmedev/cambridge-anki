# Fixtures

Thư mục này **không commit** file HTML của Cambridge (bản quyền).

Để chạy test parser:

1. Mở `https://dictionary.cambridge.org/dictionary/english/home`
2. Ctrl+S → **Webpage, HTML only** → lưu thành `home-en.html`
3. Mở `https://dictionary.cambridge.org/dictionary/english-vietnamese/home`
4. Lưu thành `home-vi.html`
5. Đặt cả 2 file vào thư mục này rồi chạy `npm test`

Không có fixture thì các test parser sẽ **skip** chứ không fail.
