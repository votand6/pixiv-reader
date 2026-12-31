# Pixiv Story Reader — QuickTranslator

## Tính năng
- Nhập truyện từ file `.txt` bằng nút **Nhập .txt** hoặc kéo thả vào vùng văn bản gốc (tối đa 25 MB).
- PWA: cài ứng dụng từ trình duyệt và mở app shell khi offline sau lần truy cập đầu tiên.
- Truyện và từ điển đã lưu trong trình duyệt tiếp tục dùng theo cơ chế lưu trữ hiện có.

## Cài đặt PWA
1. Mở trang bằng HTTPS (GitHub Pages hoặc hosting HTTPS).
2. Truy cập trang một lần khi có mạng để tải ứng dụng và đăng ký Service Worker.
3. Chọn **Install** trên thanh địa chỉ hoặc menu trình duyệt.
4. Khi offline, giao diện ứng dụng đã cache vẫn mở được. Tính năng phụ thuộc dịch vụ ngoài, giọng đọc hệ điều hành hoặc dữ liệu chưa cache có thể không hoạt động.

> Không mở bằng `file://`; Service Worker cần HTTPS hoặc localhost. Lần đầu phải có Internet. Từ điển lớn cần được nạp và lưu trong IndexedDB trước để dùng offline.
