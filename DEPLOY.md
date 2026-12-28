# Hướng dẫn triển khai Evolve lên VPS (Zero-Build)

Dự án đã được **build sẵn thư mục `dist/`** và cấu hình chạy bằng image chính thức (`node:24-alpine`, `nginx:1.27-alpine`). Trên VPS **không cần** `npm install`, `npm run build` hay `docker build`.

Cổng mặc định: **`18473`** (tránh trùng với các dịch vụ đang chạy trên cổng `80`, `443`, `3000`, `8080`, ...).

## Cách 1: Chạy bằng Docker Compose (khuyến nghị)

```bash
git clone https://github.com/tranvanha-tyranno/Web-evolve.git
cd Web-evolve
cp .env.example .env
docker compose up -d
```

Kiểm tra trạng thái:
```bash
docker compose ps
curl http://localhost:18473/api/health
```
Kết quả mong đợi: `{"ok":true,"db":"ok"}`.

Truy cập ứng dụng tại:
```
http://<IP-VPS>:18473
```
Nếu muốn dùng tên miền + HTTPS qua Nginx/Caddy có sẵn trên VPS, chỉ cần reverse proxy về `http://127.0.0.1:18473` (nhớ giữ header `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`) và đặt `COOKIE_SECURE=true` trong `.env`.

### Cập nhật phiên bản mới
```bash
git pull
docker compose restart
```
Dữ liệu SQLite nằm trong named volume `evolve_data`, không bị mất khi cập nhật hay khởi động lại container.

## Cách 2: Chạy trực tiếp bằng Node 24 (không cần Docker)
Không cần `npm install` (backend dùng built-in `node:http` & `node:sqlite`):
```bash
git clone https://github.com/tranvanha-tyranno/Web-evolve.git
cd Web-evolve
cp .env.example .env
node server/index.js
```
Mặc định server lắng nghe tại `http://0.0.0.0:18473` (có thể đổi qua biến `PORT`).

## Đăng nhập lần đầu
1. Mở ứng dụng trên trình duyệt.
2. Nhập mã truy cập quản trị viên (mã 1): `nguyentanbao`.
3. Vào mục **Quản trị** ở thanh bên trái để:
   - Xem thống kê hồ sơ, số ghi chú, dung lượng CSDL, phiên đang hoạt động.
   - Tạo thêm mã truy cập cho chuyên viên (`physio`) hoặc quản trị viên khác (`admin`).
   - Đổi mã (`Đổi mã`), khóa/mở hoặc xóa mã truy cập.
   - Xóa 2 hồ sơ mẫu (`EV-DEMO`, `EV-DEMO-FOOTBALL`) khi bắt đầu dùng hồ sơ thật.
   - Xem nhật ký bảo mật và đăng xuất các thiết bị khác.

> Khuyến nghị: sau khi đăng nhập thành công trên production, hãy đổi mã quản trị viên sang mã mạnh hơn trong mục **Quản trị → Đổi mã** nếu dịch vụ mở công khai trên Internet.

## Sao lưu định kỳ (Cron)
```bash
chmod +x deploy/backup.sh
./deploy/backup.sh
```
Thêm vào `crontab -e` để tự động sao lưu lúc 02:00 mỗi ngày (tự xóa bản cũ hơn 30 ngày):
```cron
0 2 * * * cd /path/to/Web-evolve && /bin/sh deploy/backup.sh >> /var/log/evolve-backup.log 2>&1
```

## Đặt lại mã quản trị viên khẩn cấp (CLI)
```bash
docker compose exec api node server/cli.js reset-admin-code "MAT_KHAU_MOI_MANH"
```
(Nếu chạy không dùng Docker: `node server/cli.js reset-admin-code "MAT_KHAU_MOI_MANH"`.)

## Mẫu cấu hình HTTPS bằng Nginx trong Docker
Xem [deploy/nginx/default-ssl.conf](deploy/nginx/default-ssl.conf) nếu bạn muốn Nginx trong container xử lý SSL trực tiếp. Lưu ý đổi `include /etc/nginx/security-headers.inc;` khớp đường dẫn mount trong `docker-compose.yml`.
