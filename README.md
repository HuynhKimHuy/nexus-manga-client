# Nexus Manga Frontend

Giao diện đọc manga tiếng Việt dùng Next.js 16 App Router, React 19,
TypeScript và Lucide. UI trắng, đen, xám theo mockup, ảnh bìa và ảnh nổi bật
giữ màu gốc. CSS giao diện chung ở `src/app/globals.css`; trình đọc được tách
trong `src/components/reader.css`, không cần tải font từ bên ngoài.

## Chạy ứng dụng

```bash
cd nexus-manga-client
npm ci
npm run dev
```

Nếu terminal đã ở thư mục `nexus-manga-client`, bỏ qua lệnh `cd`.
Script `scripts/dev.mjs` mặc định mở <http://127.0.0.1:3001>, tránh cổng 3000
của backend. Nếu cổng bị chiếm, script thử cổng tiếp theo (tối đa 20 cổng);
mở URL Next.js in ra trong terminal. Nhấn `Ctrl+C` để dừng.

```bash
npm run dev -- --port 4000
npm run dev -- --hostname 0.0.0.0
npm run dev -- --help
```

Có thể đặt `PORT` trong môi trường shell; `--port` được ưu tiên hơn.
Mặc định chỉ truy cập từ máy hiện tại; `--hostname 0.0.0.0` cho phép truy cập
từ thiết bị cùng mạng. Hỗ trợ `--webpack`; dùng `npm run dev:next -- <options>`
nếu cần các tùy chọn CLI khác của Next.js.

Script chỉ chạy frontend, giữ nguyên các file môi trường. Để kết nối API,
đặt `NEXUS_API_URL=http://127.0.0.1:3000` trong `.env.local` hoặc shell
(xem `.env.example`), rồi khởi động backend riêng. Mặc định ứng dụng gọi `http://localhost:3000`.

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run start -- --port 3001
```

Các bài kiểm tra dùng Node test runner, không cần cài thêm thư viện test.
Chạy với Node 22.18+ để hỗ trợ đọc TypeScript trực tiếp và `--test-isolation=none`.

## Container production

### Tự động phát hành lên GHCR

Workflow `.github/workflows/production-image.yml` chạy khi push lên `main`
hoặc chọn **Actions → Production image → Run workflow** trên nhánh `main`.
Workflow chạy lint, TypeScript và test, build Docker image, kiểm tra healthcheck
của container rồi push hai tag:

- `ghcr.io/huynhkimhuy/nexus-manga-client:production`
- `ghcr.io/huynhkimhuy/nexus-manga-client:sha-<commit SHA đầy đủ>`

Workflow dùng `GITHUB_TOKEN` với quyền `packages: write`, không cần thêm
Docker Hub token. Image được build cho Linux amd64 trên GitHub runner.
Workflow chỉ phát hành image; cập nhật container trên máy production bằng
các lệnh bên dưới sau khi workflow thành công.

Trên máy production, đặt `NEXUS_IMAGE` trong `.env.production` thành tag
`sha-...` của lần phát hành để có thể rollback chính xác, và cấu hình backend
theo một trong hai chế độ bên dưới. Nếu package còn private, đăng nhập GHCR
bằng tài khoản có quyền đọc package trước khi pull (`docker login ghcr.io`).

```bash
docker compose --env-file .env.production pull web
docker compose --env-file .env.production up -d --no-build --wait web
```

Nếu dùng backend Compose, thêm `-f compose.yaml -f compose.backend.yaml`
vào cả hai lệnh trên. Chưa có cấu hình tự động triển khai lên máy chủ.

### Cấu trúc image

Image dùng Node 24, build nhiều giai đoạn và Next.js `standalone`. Container
chạy bằng user `node`, phục vụ cổng 3000 và có healthcheck qua `/favicon.ico`.
Healthcheck chỉ kiểm tra frontend đang phục vụ HTTP, không kiểm tra backend.
Các file `.env` và dependency trên máy không được đưa vào build context.

### Backend chạy bằng Docker Compose production

Nếu backend chạy bằng `../nexus-manga-api/compose.prod.yaml`, khởi động
backend trước, rồi chạy FE trên cùng network:

```bash
docker compose -f compose.yaml -f compose.backend.yaml up -d --build --wait
```

FE gọi trực tiếp `http://api:3000` trên network
`nexus-manga-production_default`. Không cần đi qua cổng publish trên host;
cổng backend vẫn có thể chỉ bind `127.0.0.1`. Nếu đổi tên project backend,
đặt `BACKEND_NETWORK` thành tên network thực tế. Có thể đặt `BACKEND_API_URL`
nếu đổi service hoặc cổng nội bộ. File override này dùng `BACKEND_API_URL`
thay cho `NEXUS_API_URL` của chế độ backend trên host.

Nếu trước đó đã chạy FE bằng `docker run --name nexus-manga-client`, dừng
container cũ bằng `docker stop nexus-manga-client` để giải phóng cổng 3001
trước khi chạy Compose. Không cần xóa container hay image cũ.

Kiểm tra kết nối backend từ container FE:

```bash
docker compose -f compose.yaml -f compose.backend.yaml exec web node -e 'fetch(process.env.NEXUS_API_URL + "/mangas?limit=1&page=1", { signal: AbortSignal.timeout(5000) }).then(async r => { console.log("HTTP", r.status, await r.text()); process.exitCode = r.ok ? 0 : 1; }).catch(e => { console.error(e.cause || e); process.exitCode = 1; })'
```

Browser gọi Server Functions của FE; Next.js mới gọi API nên Network của
browser không hiển thị request trực tiếp tới backend.

### Backend trên host hoặc máy khác

Build image:

```bash
docker build --pull -t nexus-manga-client:production .
```

Chạy bằng Compose:

```bash
cp .env.production.example .env.production
# Sửa NEXUS_API_URL trong .env.production trước khi chạy.
docker compose --env-file .env.production up -d --build --wait
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs --tail=100 web
```

Mặc định frontend ở `http://127.0.0.1:3001`; đặt reverse proxy có HTTPS phía
trước cổng này khi đưa lên production. Có thể đổi `WEB_PORT`, `BIND_ADDRESS`
và `NEXUS_IMAGE` trong file môi trường. Proxy cần hỗ trợ streaming và tắt
response buffering cho các trang Next.js.

`NEXUS_API_URL` được truyền lúc chạy, không cần build lại khi đổi backend.
Địa chỉ phải truy cập được **từ container**; `localhost` là chính container
frontend. Giá trị mẫu `http://host.docker.internal:3000` trỏ tới máy host;
Compose đã khai báo `host-gateway` để dùng được cả trên Docker Engine Linux.
Backend trên host phải lắng nghe trên địa chỉ container truy cập được
(ví dụ `0.0.0.0:3000`), thay vì chỉ `127.0.0.1`.
Nếu backend cùng Docker network, dùng DNS name của service, ví dụ
`http://backend:3000`, và kết nối hai service vào cùng network;
nếu backend ở máy khác, dùng URL thực tế.
Compose này chỉ chạy frontend. URL ảnh backend trả về phải truy cập được
từ trình duyệt của người đọc.

Để chuyển image sang máy production qua registry:

```bash
docker tag nexus-manga-client:production REGISTRY/nexus-manga-client:VERSION
docker push REGISTRY/nexus-manga-client:VERSION
# Trên máy production, đặt NEXUS_IMAGE thành tag vừa push rồi chạy:
docker compose --env-file .env.production pull
docker compose --env-file .env.production up -d --no-build --wait
```

Dùng tag phiên bản riêng cho mỗi lần phát hành. Khi chạy nhiều replica,
dùng cùng một image đã build để giữ thống nhất build ID và Server Functions.

## Các trang

| Đường dẫn                     | Nội dung                                                        |
| ----------------------------- | --------------------------------------------------------------- |
| `/`                           | Nổi bật, đề xuất, mới cập nhật, xếp hạng, thể loại              |
| `/browse`                     | Tìm kiếm, lọc, sắp xếp, lưới hoặc danh sách, phân trang         |
| `/rankings`                   | Xếp hạng theo lượt đọc hoặc điểm đánh giá                       |
| `/manga/[id]`                 | Bìa, metadata, giới thiệu, theo dõi, tìm và chọn chương         |
| `/read/[mangaId]/[chapterId]` | Sách lật trang/cuộn dọc, RTL/LTR, toàn màn hình, tiến độ |
| `/library`                    | Đang theo dõi, đã đọc xong, tiếp tục đọc                        |
| `/library?tab=history`        | Lịch sử và tiến độ đọc                                          |
| `/library?tab=completed`      | Truyện đã đánh dấu đọc xong                                     |
| `/profile`                    | Hồ sơ trên thiết bị, chỉnh tên và giới thiệu, thống kê          |
| `/profile?tab=settings`       | Tùy chọn trình đọc                                              |

Từ khóa và bộ lọc được giữ trong URL: `q`, `genre`, `status`, `sort`, `page`.
Ví dụ: `/browse?q=jujutsu`, `/browse?genre=Hành%20động&sort=rating`.

## Dữ liệu Và API

Ứng dụng luôn lấy truyện từ backend, mặc định `http://localhost:3000`.
Swagger của backend hiện tại ở `http://localhost:3000/docs` (JSON: `/docs-json`).
Có thể đổi địa chỉ bằng biến phía server trong `.env.local` rồi khởi động lại:

```dotenv
NEXUS_API_URL=http://localhost:3000
```

Adapter `src/lib/api.ts` gọi API qua Server Functions của Next.js:

- `GET /mangas?limit=50&page=...`
- `GET /mangas/:mangaId/chapters?status=published&limit=50&page=...`
- `GET /mangas/:mangaId/chapters/:chapterId/pages`

Ảnh chỉ tải cho chương đang đọc, sắp theo `pageNumber` và giữ nguyên URL từ backend.

Adapter đọc đủ các trang phân trang, chuyển `rating`, `views`, `number` từ
chuỗi số sang số, giữ UUID cho các URL, và chỉ hiển thị chương đã xuất bản.
Tìm kiếm, sắp xếp và phân trang giao diện chạy trên danh sách đã tải.
Không gửi tham số thể loại hoặc sắp xếp không được backend hỗ trợ.
Lỗi API hiển thị thông báo và nút thử lại; không âm thầm thay bằng dữ liệu mẫu.

Backend hiện chưa cung cấp thể loại, mô tả, đăng nhập,
thư viện hoặc cập nhật tài khoản. Ở chế độ API, trường chưa có sẽ hiển thị
trạng thái phù hợp; trình đọc không tự tạo URL ảnh hoặc gọi endpoint giả.
Không có thay đổi nào ở backend.

Thư viện, trạng thái đọc xong, lịch sử, hồ sơ và tùy chọn đọc lưu trong
`localStorage`, khóa `nexus-manga:personal:v1`, đồng bộ giữa các trang và tab
trên cùng trình duyệt. Hồ sơ này không phải tài khoản đã xác thực và chưa
đồng bộ qua thiết bị khác. Tiến độ đọc được khôi phục khi mở lại chương.

## Cấu trúc

- `src/app`: tuyến trang, metadata, loading, error và not-found.
- `src/components`: layout, header, card truyện, trạng thái nội dung, modal,
  provider và nội dung từng trang.
- `src/lib`: kiểu dữ liệu, adapter API và dữ liệu trình bày.
- `public/images`: ảnh cục bộ, không phụ thuộc hotlink lúc mở website.
- `tests/api.test.mjs`: pagination, số chương thập phân, published filter,
  UUID, dữ liệu trống và lỗi kết nối/API.
- `tests/reader.test.mjs`: migration settings, cửa sổ tải ảnh, hướng phím,
  trang đầu/cuối, kích thước responsive và hình học page curl.
- `tests/reading-progress.test.mjs`: khôi phục trang, tương thích lịch sử cũ,
  giới hạn trang và tiến độ khi số trang lẻ.

Root layout giữ provider giữa các lần điều hướng. Route đọc bỏ layout website;
reader là vùng cố định `100dvh`, không chịu `max-width` của catalog. Hai dải
điều khiển mỏng nằm ngoài ảnh để việc ẩn/hiện toolbar không che tranh hoặc
làm đổi kích thước trang giữa thao tác kéo. Toolbar tự ẩn sau 2,6 giây,
hiện lại bằng chuột, chạm hoặc Tab; giữ hiện khi focus bàn phím nằm trên controls.
Fullscreen API chỉ được gọi khi nhấn nút, có nút thoát và Escape. Trình duyệt
không hỗ trợ API vẫn dùng được reader toàn cửa sổ.

Trình đọc mặc định là sách manga RTL, hai trang khi vùng đọc đủ 760 px,
một trang khi hẹp hoặc khi chọn Single Page. Các trang chapter dùng giấy mềm;
trang cuối lẻ và chapter một trang được engine xử lý riêng. Không lật gương ảnh.
[OpenPageFlip 0.7.0](https://github.com/benhonda/openpageflip) được giữ ở phiên bản
cố định: engine kế thừa hình học StPageFlip, hỗ trợ nếp gấp tương tác, phần trang
lộ bên dưới, bóng đổ, mặt giấy và hoàn tất/hoàn nguyên khi thả. Hiệu ứng dùng
clip geometry/DOM, không render chapter vào một canvas lớn. Trang giấy mềm không
chỉ xoay cả ảnh phẳng. Thư viện còn pre-1.0; cần chạy lại kiểm tra thao tác khi nâng cấp.

- `book-reader.tsx`: quản lý lifecycle engine, ResizeObserver, single/double,
  RTL/LTR và cửa sổ tối đa 6 ảnh nguồn quanh spread. Những trang xa chỉ có wrapper;
  không gắn `src`. Engine có thể tạo thêm một bản sao tạm khi lật trang đơn.
  Nhảy xa bằng menu dùng chuyển tức thì, không tải tất cả ảnh ở giữa.
- `vertical-reader.tsx`: cuộn trong reader, ảnh lazy load theo chiều dọc, giữ
  trang neo khi ảnh phía trên tải xong, khoảng cách mặc định bằng 0.
- `reader-image.tsx`: loading/error/retry độc lập từng ảnh, decode async,
  giữ tỷ lệ thật và `object-fit: contain` trong sách. URL ảnh được giữ nguyên,
  phù hợp với cả URL công khai và URL có chữ ký còn hiệu lực.
- `reader-preferences.tsx` và `reader-settings.ts`: cùng một bộ settings ở reader
  và hồ sơ, có migration giá trị cũ. Chế độ, hướng, single/double, fit, animation
  và ba màu nền được lưu vào localStorage hiện có.
- Khi tắt animation hoặc bật reduced motion: không hover/drag curl; click mép,
  swipe, nút và phím mũi tên chuyển trang tức thì. Hướng mũi tên theo RTL/LTR.
  Home/End tới đầu/cuối; input/select/dialog không bị phím đọc truyện chiếm dụng.
- Tiến độ lưu theo trang, debounce 400 ms, flush khi ẩn tab, đổi chapter hoặc
  rời trang. Cleanup hủy engine, observer, event listener và timer.

Trình đọc lấy ảnh R2 từ API danh sách trang của chương. Mở truyện từ danh sách
và chọn một chương đã xuất bản để đọc.

Modal dùng native dialog để có focus trap và hỗ trợ phím Escape.
Breakpoint chính: 1140, 960, 760, 520 và 359 px; hỗ trợ reduced motion.

CSS thuần sử dụng design token và class component, thay cho loader Tailwind
ở starter vốn không còn cần thiết. Cấu hình Next.js dùng compiler API
TypeScript và hai worker threads để build trong môi trường giới hạn tiến trình.
Kiểm tra kiểu trong build vẫn được bật.

## Ảnh Mẫu

Ảnh bìa lấy từ MyAnimeList CDN, hero là key visual Jujutsu Kaisen trên cùng
CDN. Bìa Demon Slayer tham chiếu [Dengeki Online](https://dengekionline.com/article/202605/73849).
Chín ảnh trình đọc lấy từ [bản xem thử chính thức của Shonen Jump](https://www.shonenjump.com/p/sp/1807/jujutsu/),
trang 29–37, để minh họa giao diện. Không phải dữ liệu chương đầy đủ.
Các hình vẫn thuộc tác giả và nhà xuất bản tương ứng.

## Kiểm Tra Giao Diện

Sau khi chạy server, kiểm tra ở 1440, 1024, 768, 390 và 320 px:

1. Chuyển truyện nổi bật, mở chi tiết, theo dõi truyện và kiểm tra thư viện.
2. Tìm kiếm, lọc nhiều thể loại/trạng thái, đổi thứ tự và dạng danh sách.
3. Mở chương Jujutsu Kaisen: kéo góc trang chậm đến nửa chừng, kéo ngược rồi
   thả để hoàn nguyên; kéo qua phía đối diện để hoàn tất. Kiểm tra nếp gấp,
   mặt giấy và bóng ở RTL/LTR; vuốt trên thiết bị touch thật.
4. Chuyển single/double, fit height/width, xoay thiết bị và bật/tắt fullscreen.
   Đợi toolbar ẩn; dùng chuột, chạm hoặc Tab để hiện lại. Đảm bảo controls không
   che tranh và focus không bị mất khi lật bằng bàn phím.
5. Bật reduced motion hoặc tắt animation: mọi chuyển trang phải tức thì;
   click mép và swipe vẫn hoạt động. Thử Escape trong fullscreen và settings.
6. Thử chapter dài, Network throttling và ảnh lỗi: chỉ ảnh lân cận được tải
   trong Book Mode; ảnh lỗi có nút thử lại; nhảy xa không tải cả chapter.
7. Chuyển Book/Vertical, tải lại, quay lại từ thư viện và mở chapter tiếp theo.
   Kiểm tra trang đang đọc được khôi phục, ảnh lazy load không đẩy vị trí đọc.
8. Kiểm tra thư viện, hồ sơ, bộ lọc mobile, menu và empty states để tránh hồi quy.

Trong phiên triển khai, lint, TypeScript, 21 bài kiểm tra API/reader/ảnh demo/tiến độ và build
production đều thành công. Sandbox chặn mở cổng và khởi chạy Chromium bằng
`EPERM`, nên chưa thể xác nhận giao diện qua ảnh chụp Playwright hoặc chạy
kiểm thử end-to-end với backend đang hoạt động.

## Chạy frontend với backend thật

```bash
npm run dev
```

Mở URL frontend được in trong terminal, chọn truyện và chương từ dữ liệu backend.
Các fixture và ảnh demo cũ chỉ còn phục vụ bài kiểm tra, không được ứng dụng import.
