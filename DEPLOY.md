# DEPLOY VPS

Mục tiêu: app chạy sau HTTPS thật (vd `https://anki.tenmien.com`) để extension có thể gửi dữ liệu về.

## 0. Chuẩn bị

- VPS 1 vCPU / 1 GB RAM là đủ (app chỉ parse HTML, không chạy browser).
- Một domain (hoặc subdomain) trỏ **A record** về IP VPS. Caddy sẽ tự xin chứng chỉ HTTPS.
- Mở port **80** và **443**.

## 1. Cách A — Docker (khuyến nghị)

```bash
# trên VPS
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
git clone <repo> ~/anki && cd ~/anki

cp .env.example .env
nano .env        # điền DOMAIN, EMAIL, CAPTURE_TOKEN
```

Sinh token:

```bash
openssl rand -hex 24
```

Chạy:

```bash
docker compose up -d --build
docker compose logs -f caddy     # xem Caddy xin cert
curl https://YOUR_DOMAIN/api/health
```

Kết quả mong đợi: `{"ok":true,...}`.

Cập nhật về sau:

```bash
git pull && docker compose up -d --build
```

## 2. Cách B — không Docker (systemd + Caddy)

```bash
# Node 24
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs

cd ~/anki/web
npm ci
npm run build
sudo mkdir -p /opt/cambridge-anki
sudo cp -r .next/standalone/* /opt/cambridge-anki/
sudo cp -r .next/static /opt/cambridge-anki/.next/static
```

`/etc/systemd/system/cambridge-anki.service`:

```ini
[Unit]
Description=Cambridge to Anki
After=network.target

[Service]
WorkingDirectory=/opt/cambridge-anki
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=HOSTNAME=127.0.0.1
Environment=CAPTURE_TOKEN=THAY_BANG_TOKEN
ExecStart=/usr/bin/node server.js
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

```bash
sudo chown -R www-data:www-data /opt/cambridge-anki
sudo systemctl enable --now cambridge-anki
```

Caddy (`/etc/caddy/Caddyfile`):

```
{
    email you@example.com
}

anki.tenmien.com {
    encode zstd gzip
    request_body {
        max_size 12MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

```bash
sudo systemctl reload caddy
```

## 3. Cấu hình extension

1. `chrome://extensions` → Developer mode → Load unpacked → chọn `extension/`
2. Chuột phải icon → **Options**
3. **Địa chỉ app**: `https://anki.tenmien.com`
4. **Capture token**: dán `CAPTURE_TOKEN` trong `.env`
5. **Lưu** → Chrome sẽ hỏi quyền truy cập domain → **Allow**

Bước 5 rất quan trọng: extension chỉ gọi được domain mà nó được cấp quyền (khai báo qua `optional_host_permissions`).

## 4. Kiểm tra nhanh

| Việc | Cách thử | Kết quả đúng |
|---|---|---|
| App sống | `curl https://domain/api/health` | `{"ok":true}` |
| Bảo vệ token | `curl -X POST https://domain/api/capture -d '{}'` | `401 unauthorized` |
| HTTPS | mở domain trên trình duyệt | ổ khoá xanh |
| Capture | mở 1 từ Cambridge → extension → Capture | tab app mở, có nghĩa VI + audio |

## 5. Giới hạn & bảo mật

- `/api/capture`: yêu cầu `x-capture-token` ở production, **12 request/phút/IP**, body ≤ 12MB (Caddy chặn sớm hơn).
- Bộ nhớ đệm entry: tối đa **40 entry**, TTL **30 phút**; không lưu HTML thô.
- **Chưa có database**: restart container là mất lịch sử entry (file .apkg đã tải vẫn còn). P2 sẽ thêm SQLite trên volume.
- Không dùng chung link app cho người khác nếu không muốn họ dùng token của bạn; đổi token = sửa `.env` + Options của extension.

## 6. Lỗi thường gặp

| Lỗi | Nguyên nhân | Sửa |
|---|---|---|
| `401 unauthorized` | token sai/thiếu | so lại `.env` với Options |
| `503 server chưa cấu hình CAPTURE_TOKEN` | chạy production mà thiếu token | thêm biến môi trường |
| `429` | bấm capture quá nhanh | đợi 1 phút |
| `413` | body > giới hạn | tăng `max_size` trong Caddyfile |
| Extension báo "Không gọi được ..." | chưa cấp quyền domain / sai URL | lưu lại Options và bấm Allow |
| Caddy không xin được cert | DNS chưa trỏ về IP / port 80 bị chặn | kiểm tra `dig`, firewall |
| Anki import báo lỗi | hiếm: file hỏng khi tải | tải lại, kiểm tra kích thước > 0 |
