# Prompt để agent (Hermes) dựng server

Copy nguyên khối dưới đây, thay `<...>` rồi giao cho agent vận hành VPS.

---

## BẢN ĐẦY ĐỦ

```text
Bạn là agent vận hành VPS (Ubuntu). Nhiệm vụ: deploy ứng dụng "Cambridge → Anki" lên VPS
với HTTPS thật, rồi báo lại thông tin để cấu hình Chrome extension.

THÔNG TIN
- Repo: https://github.com/lekmedev/cambridge-anki  (public)
- Domain: <DOMAIN>            (vd anki.tenmien.com)
- IP VPS: <VPS_IP>
- Email cho Let's Encrypt: <EMAIL>
- Thư mục cài: /opt/cambridge-anki

ĐỌC TRƯỚC KHI LÀM
- DEPLOY.md trong repo (2 cách: Docker khuyến nghị, systemd dự phòng)
- HANDOFF.md mục 6.6 (bảo mật production: CAPTURE_TOKEN, rate limit, size limit)

RÀNG BUỘC BẮT BUỘC
1. KHÔNG sửa code ứng dụng. Nếu build lỗi → dừng và báo lỗi kèm log, không tự refactor.
2. KHÔNG commit/push bất cứ thứ gì vào repo. Chỉ clone và chạy.
3. KHÔNG scrape Cambridge, KHÔNG chạy browser/Playwright trên server. Ứng dụng chỉ parse
   dữ liệu do extension gửi lên (Cambridge chặn Cloudflare ở phía server).
4. KHÔNG mở port 3000 ra internet. Chỉ 80/443. App chỉ nghe trong network nội bộ Docker.
5. KHÔNG đặt ALLOW_NO_TOKEN. Production bắt buộc có CAPTURE_TOKEN.
6. Nếu máy đã có nginx/Caddy/Apache hoặc port 80/443 đang bị chiếm: DỪNG, báo hiện trạng
   và đề xuất phương án (thêm site vào reverse proxy sẵn có), không ghi đè cấu hình cũ.
7. Không bao giờ in toàn bộ .env ra log dài; khi cần báo token thì chỉ in đúng dòng token.

BƯỚC 1 — KIỂM TRA TIỀN ĐỀ (nếu fail thì dừng và báo, không tự sửa DNS)
- cat /etc/os-release, free -h, df -h /, nproc
- command -v docker || echo "no docker"
- ss -lntp | grep -E ':80|:443' (phải trống)
- dig +short <DOMAIN> (phải trả về <VPS_IP>)
- command -v git curl openssl

BƯỚC 2 — CÀI DOCKER (nếu thiếu)
- apt update && apt install -y docker.io docker-compose-v2 git curl
- systemctl enable --now docker
- docker --version && docker compose version

BƯỚC 3 — LẤY CODE
- git clone https://github.com/lekmedev/cambridge-anki /opt/cambridge-anki
- cd /opt/cambridge-anki

BƯỚC 4 — CẤU HÌNH
- cp .env.example .env
- Ghi vào .env: DOMAIN=<DOMAIN>, EMAIL=<EMAIL>, CAPTURE_TOKEN=$(openssl rand -hex 24)
- chmod 600 .env
- Kiểm tra: .env có đúng 3 biến, không có giá trị rỗng (trừ khi user cho phép)

BƯỚC 5 — CHẠY
- docker compose up -d --build
- docker compose ps  (cả app và caddy phải Up/healthy; app healthy nhờ /api/health)
- docker compose logs --tail=100 caddy  (chờ tới khi log có "certificate obtained successfully")
- Nếu Caddy báo lỗi ACME: kiểm tra DNS + port 80, thử lại sau 60s, tối đa 3 lần rồi báo.

BƯỚC 6 — KIỂM CHỨNG (bắt buộc, dán output thật vào báo cáo)
a) curl -sS -o /dev/null -w "%{http_code}" https://<DOMAIN>/api/health      → 200
b) curl -sS https://<DOMAIN>/api/health                                     → {"ok":true,...}
c) curl -sS -o /dev/null -w "%{http_code}" https://<DOMAIN>/                  → 200
d) curl -sS -o /dev/null -w "%{http_code}" -X POST https://<DOMAIN>/api/capture -H "content-type: application/json" -d '{}'  → 401
e) curl -sS -o /dev/null -w "%{http_code}" https://<DOMAIN>/api/capture -H "x-capture-token: <TOKEN>" -H "content-type: application/json" -d '{}' → 400 (thiếu htmlEn, KHÔNG phải 401)
f) echo | openssl s_client -servername <DOMAIN> -connect <DOMAIN>:443 2>/dev/null | openssl x509 -noout -issuer -dates
g) docker compose ps + docker stats --no-stream (RAM app < 200MB khi rảnh)

BƯỚC 7 — GIA CỐ
- ufw status; nếu ufw active: ufw allow 22,80,443/tcp và KHÔNG mở 3000
- Kiểm tra log không lộ token: docker compose logs | grep -c "CAPTURE_TOKEN"
- Xác nhận restart policy: docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' <app_container> → unless-stopped
- Ghi chú lệnh cập nhật về sau: cd /opt/cambridge-anki && git pull && docker compose up -d --build

BƯỚC 8 — BÁO CÁO (đúng format này)
1. Trạng thái: THÀNH CÔNG / THẤT BẠI (kèm lý do)
2. URL app: https://<DOMAIN>
3. CAPTURE_TOKEN: <in đúng 1 dòng token, nhắc user dán vào extension Options và không chia sẻ>
4. Output 4 lệnh kiểm chứng ở BƯỚC 6 (a,b,c,d)
5. Thông tin chứng chỉ: issuer + ngày hết hạn
6. docker compose ps (dán nguyên)
7. Tài nguyên: RAM/disk còn trống
8. Việc user cần làm: mở chrome://extensions → Load unpacked → chọn thư mục extension/
   → Options → App URL = https://<DOMAIN>, Token = ở mục 3 → Lưu → Allow
9. Rủi ro còn lại / việc chưa làm (ví dụ: chưa có database, restart là mất lịch sử entry)

NẾU DOCKER KHÔNG DÙNG ĐƯỢC: làm theo DEPLOY.md mục "Cách B — không Docker" (Node 24 +
systemd + Caddy trên host), giữ nguyên các ràng buộc và bước kiểm chứng ở trên.
```

---

## BẢN NGẮN (khi đã tin agent)

```text
Deploy https://github.com/lekmedev/cambridge-anki lên VPS này với domain <DOMAIN>, dùng
Docker theo DEPLOY.md. Tạo .env với CAPTURE_TOKEN=$(openssl rand -hex 24), chmod 600.
Không mở port 3000, không sửa code, không scrape Cambridge. Kiểm chứng: /api/health=200,
/ =200, POST /api/capture không token=401, có token=400. Báo lại URL, token, output kiểm
chứng, docker compose ps, hạn chứng chỉ, và hướng dẫn cấu hình extension (Options: App URL
+ token → Save → Allow).
```

---

## Sau khi agent xong, bạn kiểm tra 3 thứ

1. Mở `https://<DOMAIN>` trên điện thoại (mạng 4G) → thấy trang, ổ khoá xanh.
2. Extension Options: URL + token → Save → Chrome hỏi quyền → **Allow**.
3. Mở 1 từ Cambridge → Capture → tab app mở, có audio + nghĩa Việt → tải .apkg → import Anki.

Nếu bước 3 lỗi 401 → token lệch. Nếu "Không gọi được …" → chưa Allow quyền domain.
