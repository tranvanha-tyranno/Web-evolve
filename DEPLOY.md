# Hướng dẫn triển khai Evolve lên VPS (Docker + Nginx)

## 1. Yêu cầu hệ thống
- VPS Linux (Ubuntu 22.04/24.04 khuyến nghị), tối thiểu 1 vCPU / 1 GB RAM.
- Đã cài đặt **Docker** và **Docker Compose v2** (`docker compose version`).
- Mở cổng `80` (và `443` nếu dùng HTTPS).

## 2. Chuẩn bị biến môi trường
```bash
cp .env.example .env
```
Chỉnh sửa `.env` nếu cần:
- `HTTP_PORT=80` (hoặc cổng khác nếu đứng sau proxy ngoài).
- `ADMIN_ACCESS_CODE=nguyentanbao` (chỉ dùng để tạo mã quản trị viên **lần đầu** khi CSDL trống).
- `COOKIE_SECURE=auto` (đặt `true` khi đã bật HTTPS).
- `SESSION_TTL_HOURS=168` (7 ngày).

## 3. Khởi chạy hệ thống
```bash
docker compose up -d --build
```
Kiểm tra trạng thái:
```bash
docker compose ps
curl http://localhost/api/health
```
Kết quả mong đợi: `{"ok":true,"db":"ok"}`.

## 4. Đăng nhập lần đầu
1. Mở trình duyệt truy cập `http://<IP-hoặc-domain>`.
2. Nhập mã truy cập quản trị viên (mã 1): `nguyentanbao`.
3. Vào mục **Quản trị** ở thanh bên trái để:
   - Xem thống kê hồ sơ, số ghi chú, dung lượng CSDL, phiên đang hoạt động.
   - Tạo thêm mã truy cập cho chuyên viên (`physio`) hoặc quản trị viên khác (`admin`).
   - Đổi mã (`Đổi mã`), khóa/mở hoặc xóa mã truy cập.
   - Xóa 2 hồ sơ mẫu (`EV-DEMO`, `EV-DEMO-FOOTBALL`) khi bắt đầu dùng hồ sơ thật.
   - Xem nhật ký bảo mật và đăng xuất các thiết bị khác.

> Khuyến nghị: sau khi đăng nhập thành công trên production, hãy đổi mã quản trị viên sang mã mạnh hơn trong mục **Quản trị → Đổi mã** nếu tên miền public trên internet.

## 5. Bật HTTPS với Let's Encrypt (Certbot)
Khi đã trỏ tên miền (ví dụ `evolve.yourdomain.com`) về IP VPS:
1. Cài Certbot trên host và cấp chứng chỉ:
   ```bash
   sudo certbot certonly --webroot -w /var/www/certbot -d evolve.yourdomain.com
   ```
2. Sao chép [deploy/nginx/default-ssl.conf](deploy/nginx/default-ssl.conf), thay `example.com` bằng tên miền thật.
3. Gắn cổng `443:443`, thư mục `/etc/letsencrypt:ro` và `/var/www/certbot:ro` vào service `web` trong `docker-compose.yml`.
4. Đặt `COOKIE_SECURE=true` trong `.env` và chạy `docker compose up -d --build`.

> Khi bắt đầu triển khai HSTS trên production, nên thử `max-age=300` trước, sau khi xác nhận HTTPS ổn định mới tăng lên `max-age=31536000; includeSubDomains`.

## 6. Sao lưu định kỳ (Cron)
Cấp quyền chạy cho script backup:
```bash
chmod +x deploy/backup.sh
./deploy/backup.sh
```
Thêm vào `crontab -e` để tự động sao lưu lúc 02:00 mỗi ngày (tự xóa bản cũ hơn 30 ngày):
```cron
0 2 * * * cd /path/to/Web-evolve && /bin/sh deploy/backup.sh >> /var/log/evolve-backup.log 2>&1
```
Bạn cũng có thể xuất/nhập bản sao JSON trực tiếp trong mục **Sao lưu** trên giao diện web (chỉ quản trị viên mới có quyền khôi phục lên máy chủ).

## 7. Đặt lại mã quản trị viên khẩn cấp (CLI)
Nếu lỡ quên mã quản trị viên, chạy trực tiếp trên VPS:
```bash
docker compose exec api node server/cli.js reset-admin-code "MAT_KHAU_MOI_MANH"
```
Lệnh này cập nhật lại mã `code_admin_1` và đăng xuất toàn bộ phiên cũ.

## 8. Nâng cấp phiên bản mới
```bash
git pull
docker compose up -d --build
```
Dữ liệu SQLite nằm trong named volume `evolve_data`, không bị mất khi build lại container.
