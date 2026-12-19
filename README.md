# Nexus Manga Frontend

Giao diện đọc manga tiếng Việt dùng Next.js 16 App Router, React 19,
TypeScript và Lucide. UI trắng, đen, xám theo mockup, ảnh bìa và ảnh nổi bật
giữ màu gốc. CSS giao diện chung ở `src/app/globals.css`; trình đọc được tách
trong `src/components/reader.css`, không cần tải font từ bên ngoài.

Upload production: xem [báo cáo audit, kiểm thử và hướng dẫn triển khai/rollback](docs/upload-transport-review.md).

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
(xem `.env.example`), rồi khởi động backend riêng. Mặc định ứng dụng gọi `http://localhost:3000/api/v1`.

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run start -- --port 3001
```

Các bài kiểm tra dùng Node test runner, không cần cài thêm thư viện test.
Chạy với Node 22.18+ để hỗ trợ đọc TypeScript trực tiếp và `--test-isolation=none`.

## Local Docker: đồng bộ code và tự cập nhật giao diện

Trên Linux, dùng lệnh này nếu local đang chạy FE bằng Docker ở cổng 3001:

```bash
npm run dev:docker
```

Lệnh chuyển service `web` của project hiện tại sang image development, bật
Compose Watch và chạy `next dev` tại <http://localhost:3001>. Giữ terminal này
mở khi code. Sửa và lưu component, CSS hoặc ảnh trong `public` sẽ được sync
vào container; Next.js Fast Refresh cập nhật giao diện đang mở. Không cần
build production lại sau mỗi lần sửa. Compose Watch cần Docker Compose 2.32+
và tự nhận quy tắc bỏ qua từ `.dockerignore`, nên không chép `node_modules`,
`.next`, `.git` hay file `.env` từ host vào container.

Thay `next.config.ts`, `tsconfig.json` hoặc script sẽ sync và khởi động lại
service. Thay `package.json` hoặc `package-lock.json` sẽ tự build lại image
để cài đúng dependency. Cache Next.js và dependency nằm trong container,
không ghi đè lên bản local của host.

Backend vẫn chạy riêng ở `http://127.0.0.1:3000/api/v1`. Muốn đổi API, truyền
biến môi trường vào lệnh, ví dụ:

```bash
NEXUS_API_URL=http://127.0.0.1:4000/api/v1 npm run dev:docker
```

File `.env.local` trên host chỉ dành cho `npm run dev` trực tiếp. Với Docker,
đổi biến môi trường rồi chạy lại lệnh dev để tạo lại container. Không chạy
`npm run dev` và `npm run dev:docker` cùng lúc trên cổng 3001. Khi dùng Compose
Watch, luôn mở cổng 3001; dev server sẽ báo lỗi nếu cổng đang bị chiếm.

Nếu backend hiện có dùng `/mangas` thay vì `/api/v1/mangas`, đặt
`NEXUS_API_PREFIX=/` và `NEXUS_API_URL=http://127.0.0.1:3000` trong file
`.env` của Compose rồi chạy lại `npm run dev:docker`. Mặc định prefix vẫn là
`/api/v1`; có thể truyền biến này qua shell tương tự `NEXUS_API_URL`.
FE kết nối DB thông qua backend. DB dev (`nexus-manga-postgres-1`, cổng 5544)
và DB của stack production local (`nexus-manga-production-postgres-1`)
là hai bộ dữ liệu riêng; đổi chế độ FE không tự sao chép hay migrate dữ liệu.
Danh sách đọc chỉ hiển thị chương có trạng thái `published`.

Nhấn `Ctrl+C` để dừng chế độ dev; có thể dừng từ terminal khác bằng
`npm run dev:docker:stop`. Để quay về bản production local:

```bash
docker compose -f compose.yaml -f compose.host.yaml up -d --build --wait web
```

Chế độ dev chỉ phục vụ phát triển local, tắt SEO indexing. Bản trên domain
public cần quy trình triển khai production riêng.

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
chạy bằng user `node`, phục vụ cổng 3000 và có healthcheck qua `/api/session-health`.
Healthcheck kiểm tra cấu hình encryption key và quyền đọc Session Store; không gọi backend.
Cần provision và migrate Session Store theo [hướng dẫn session](docs/server-side-sessions.md)
trước khi khởi động container.

CI chạy `bash scripts/image-smoke.sh IMAGE` với PostgreSQL tạm, migration thật và
tài khoản runtime giới hạn quyền. Script tự dọn container, volume và network sau khi kiểm tra.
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

Trên Linux, nếu backend đang chạy trực tiếp trên máy host ở cổng 3000,
có thể dùng mạng host để frontend truy cập cả API chỉ bind loopback:

```bash
docker compose -f compose.yaml -f compose.host.yaml up -d --build --wait web
```

Frontend mặc định bind `127.0.0.1:3001`, gọi `http://127.0.0.1:3000/api/v1`.
Chế độ này không dùng `compose.backend.yaml`; override đó dành cho backend
có service `api` đang chạy trên Docker network production.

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

Trước khi mở cho người dùng:

- Chạy bản production và HTTPS; không đưa `next dev` ra Internet. Cookie phiên
  production có `HttpOnly`, `Secure`, `SameSite=Lax`, không khai báo `Domain`.
  Access/refresh token không được trả về trong kết quả Server Action hay lưu
  trong `localStorage`. Local storage chỉ giữ thư viện, lịch sử, hồ sơ cục bộ
  và tùy chọn giao diện; các dữ liệu này vẫn có thể được đọc trên máy dùng chung.
- Đã tắt log tham số Server Function vì chế độ dev của Next có thể ghi mật khẩu.
  Thiết lập này không xóa log cũ. Hạn chế quyền đọc log, xử lý bản log cũ theo
  quy trình lưu trữ và đổi mật khẩu thật từng dùng khi test trước khi triển khai.
- Triển khai cả bản vá API `GET /users/:id`: chỉ tài khoản đang hoạt động là
  chính chủ hoặc admin được đọc email/thông tin tài khoản. Ẩn trang dashboard
  ở frontend không thay thế kiểm tra quyền tại API.
- API đã có giới hạn theo email chuẩn hóa: đăng nhập 20 lần/15 phút,
  đăng ký 5 lần/giờ. Có thêm tổng hạn mức mỗi process: 200 yêu cầu đăng nhập
  và 60 yêu cầu đăng ký/phút để hạn chế việc đổi email liên tục. Vượt hạn mức
  trả 429 kèm `Retry-After`; FE hiển thị thông báo thử lại sau. Bộ đếm có giới
  hạn bộ nhớ và hiện lưu trong một process API, khởi động lại sẽ đặt lại bộ
  đếm. Nếu chạy nhiều replica, phải chuyển sang bộ đếm atomic dùng chung
  hoặc thiết lập giới hạn tương đương tại gateway. Không chỉ giới hạn ở FE.
- Giữ API/database ở mạng nội bộ khi có thể; không commit `.env` và không
  đặt secret trong biến `NEXT_PUBLIC_*`. Dùng secret production riêng.

Kiểm tra bảo mật ngày 2026-12-13: `npm audit --omit=dev` ở FE và API báo
0 lỗ hổng sau khi cập nhật dependency API xử lý request/upload;
build/lint và test FE đạt. Trình duyệt kiểm thử production xác nhận cờ cookie,
token không đọc được qua JavaScript, header chống iframe/MIME sniffing và
`/.env`, `/.env.local`, `/package.json` trả 404. Đây là kiểm tra trên môi trường
cục bộ với API giả lập; cần xác nhận HTTPS/proxy và bản API đã cập nhật trên
host triển khai. CSP hiện bảo vệ iframe/object/base/form, chưa áp dụng
chính sách chặn toàn bộ script bằng nonce.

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
| `/dashboard`                  | Tổng quan danh mục dành cho admin |
| `/dashboard/manage`           | Admin quản lý truyện, thể loại, chương, ảnh bìa và trang truyện |
| `/manga/[id]`                 | Bìa, metadata, giới thiệu, theo dõi, tìm và chọn chương         |
| `/read/[mangaId]/[chapterId]` | Sách lật trang/cuộn dọc, RTL/LTR, toàn màn hình, tiến độ |
| `/library`                    | Đang theo dõi, đã đọc xong, tiếp tục đọc                        |
| `/library?tab=history`        | Lịch sử và tiến độ đọc                                          |
| `/library?tab=completed`      | Truyện đã đánh dấu đọc xong                                     |
| `/profile`                    | Đăng nhập, đăng xuất, thông tin tài khoản và hồ sơ trên thiết bị |
| `/profile?tab=settings`       | Tùy chọn trình đọc                                              |

Từ khóa và bộ lọc được giữ trong URL: `q`, `genre`, `status`, `sort`, `page`.
Ví dụ: `/browse?q=jujutsu`, `/browse?genre=Hành%20động&sort=rating`.

## Dữ liệu Và API

Ứng dụng luôn lấy truyện từ backend, mặc định `http://localhost:3000/api/v1`.
Swagger của backend hiện tại ở `http://localhost:3000/docs` (JSON: `/docs-json`).
Có thể đổi địa chỉ bằng biến phía server trong `.env.local` rồi khởi động lại:

```dotenv
NEXUS_API_URL=http://localhost:3000/api/v1
```

Adapter `src/lib/api.ts` gọi API qua Server Functions của Next.js:

- `GET /api/v1/mangas?limit=50&page=...`
- `GET /api/v1/mangas/:mangaId/chapters?status=published&limit=50&page=...`
- `GET /api/v1/mangas/:mangaId/chapters/:chapterId/pages`

Catalog và auth dùng chung bộ chuẩn hóa URL: tự thêm `/api/v1` nếu thiếu,
giữ nguyên nếu đã có. API danh sách giữ `data` và `meta` để phân trang;
API ảnh chương đọc mảng ảnh từ trường `data` của response.

Ảnh chỉ tải cho chương đang đọc, sắp theo `pageNumber` và giữ nguyên URL từ backend.

Adapter đọc đủ các trang phân trang, chuyển `rating`, `views`, `number` từ
chuỗi số sang số, giữ UUID cho các URL, và chỉ hiển thị chương đã xuất bản.
Tìm kiếm, sắp xếp và phân trang giao diện chạy trên danh sách đã tải.
Không gửi tham số thể loại hoặc sắp xếp không được backend hỗ trợ.
Lỗi API hiển thị thông báo và nút thử lại; không âm thầm thay bằng dữ liệu mẫu.

Adapter lấy tên thể loại từ trường `genres` của backend. Dashboard `/dashboard`
tổng hợp toàn bộ danh mục: số truyện, lượt xem tích lũy, điểm trung bình của
truyện có điểm lớn hơn 0, số thể loại và phân bố trạng thái. Bảng truyện hỗ trợ
tìm kiếm, lọc trạng thái, sắp xếp và phân trang; nút làm mới tải lại API.
Dashboard chỉ hiển thị cho tài khoản có role `ADMIN`. Khách được yêu cầu đăng
nhập; tài khoản thường nhận thông báo không có quyền. Liên kết Dashboard trên
menu cũng chỉ xuất hiện với admin. Mọi Server Function quản trị đều xác minh
refresh token với backend, tải quyền hiện tại rồi mới đọc hoặc ghi dữ liệu;
thao tác ghi tiếp tục chịu kiểm tra quyền của backend. Không tin role hoặc
access token do trình duyệt tự gửi.

`/dashboard/manage` hỗ trợ tạo, xem, sửa, xóa truyện và thể loại; chọn thể loại,
đánh dấu truyện nổi bật; tải ảnh bìa; quản lý cả chương nháp và đã xuất bản;
tạo chương kèm nhiều ảnh, sửa/xóa chương, xem và bổ sung/thay ảnh trang.
Xóa dữ liệu có bước xác nhận. Nút Đọc mở chương đã xuất bản trên website.
Tại bảng truyện của cả `/dashboard` và `/dashboard/manage`, nút **Sửa truyện**
mở thông tin truyện, nút **Đổi ảnh bìa** mở thẳng form cập nhật bìa có xem trước.
Có thể chọn ảnh từ thiết bị hoặc dùng URL; nút **Cập nhật ảnh bìa** lưu qua API.
Trên điện thoại, mỗi dòng truyện chuyển thành thẻ để các nút luôn hiển thị.
Mô tả truyện và quản lý người dùng chưa có trong API CRUD hiện tại.

API tạo chương yêu cầu 1–100 ảnh và xuất bản ngay. Ảnh chương tối đa 10 MiB/ảnh,
bìa tối đa 5 MiB, định dạng JPEG/PNG/WebP. Frontend giới hạn tổng ảnh mỗi lần
tải 80 MiB, Server Actions nhận tối đa 100 MiB gồm multipart overhead.
Trang ảnh sắp theo tên tệp với thứ tự số tự nhiên. Khi bổ sung ảnh, số trang
trùng sẽ bị thay thế; API chưa có thao tác xóa riêng từng trang.
API sửa truyện không chấp nhận `null` cho URL bìa/năm phát hành: để trống trên
form sẽ giữ giá trị cũ. Tải bìa từ thiết bị thực hiện sau khi tạo truyện.

Frontend hiện chưa đồng bộ mô tả,
thư viện hoặc cập nhật tài khoản. Ở chế độ API, trường chưa có sẽ hiển thị
trạng thái phù hợp; trình đọc không tự tạo URL ảnh hoặc gọi endpoint giả.
Không có thay đổi nào ở backend.

Thư viện, trạng thái đọc xong, lịch sử, hồ sơ và tùy chọn đọc lưu trong
`localStorage`, khóa `nexus-manga:personal:v1`, đồng bộ giữa các trang và tab
trên cùng trình duyệt. Hồ sơ này không phải tài khoản đã xác thực và chưa
đồng bộ qua thiết bị khác. Tiến độ đọc được khôi phục khi mở lại chương.

### Giao diện tài khoản

Nút **Đăng nhập** trên header mở `/profile`. Form hỗ trợ ẩn/hiện mật khẩu,
trạng thái đang gửi và thông báo lỗi. Sau khi đăng nhập, header hiển thị menu
tài khoản; trang tài khoản hiển thị email và nút đăng xuất.

Adapter `src/lib/auth.ts` gọi backend qua Server Functions, tự thêm `/api/v1`
vào `NEXUS_API_URL` nếu URL chưa có hậu tố này:

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh` và `GET /api/v1/users/:id` để khôi phục phiên.
- `POST /api/v1/auth/revoke-refresh-token` để đăng xuất phiên hiện tại.

Refresh token và access token lưu trong cookie HttpOnly, SameSite=Lax và Secure trên production;
token không được trả về component hoặc lưu vào localStorage. Hồ sơ trên thiết bị,
thư viện và lịch sử vẫn là dữ liệu cục bộ, chưa đồng bộ với tài khoản backend.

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

Root layout tải catalog từ backend và truyền vào provider để tên truyện, thông tin
và liên kết xuất hiện trong HTML server. Metadata, layout và trang dùng chung
kết quả tải trong từng request; không lưu catalog vào Docker image khi build.
Provider giữ dữ liệu cá nhân giữa các lần điều hướng. Route đọc bỏ layout website;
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

## SEO và chia sẻ liên kết

Các trang công khai có title, description, canonical, Open Graph và Twitter Card.
Trang truyện dùng tên, tác giả và ảnh bìa thực tế; HTML chứa sẵn các liên kết
chương và JSON-LD `ComicSeries`, `BreadcrumbList`. Toàn site có JSON-LD `WebSite`.
`/og` tạo ảnh chia sẻ PNG 1200×630 cho trang không có ảnh riêng.

Domain chính thức là `https://nexusmanga.loan`. Docker Compose mặc định dùng domain
này và bật indexing. Image production cũng đặt sẵn domain này, nên máy chủ
pull image vẫn dùng đúng domain khi chưa truyền biến môi trường. Có thể cấu
hình lại bằng biến môi trường **lúc chạy**:

```dotenv
NEXUS_SITE_URL=https://nexusmanga.loan
NEXUS_SEO_INDEXING=true
```

Docker Compose truyền cả hai biến này vào frontend. Với cấu hình backend trên host
Linux hiện tại, thêm vào `.env.production` rồi cập nhật container:

```bash
docker compose --env-file .env.production -f compose.yaml -f compose.host.yaml up -d --build --wait web
```

`NEXUS_SITE_URL` là domain frontend, khác `NEXUS_API_URL` của backend. URL canonical,
Open Graph, JSON-LD và sitemap cùng dùng origin này. Khi chạy trực tiếp bằng Node
và chưa cấu hình domain, hoặc đặt URL localhost, site tự đặt `noindex`,
`robots.txt` chặn crawl và sitemap trống.
Đặt `NEXUS_SEO_INDEXING=false` cho staging công khai.

`/sitemap.xml` lấy danh sách truyện từ API, dùng `updatedAt` cho `lastmod` và không
đưa URL có bộ lọc, tài khoản hoặc thư viện vào sitemap. Khi API lỗi, sitemap trả lỗi
để crawler thử lại, thay vì trả danh sách truyện thiếu. `/robots.txt` công khai vị trí
sitemap khi domain đã cấu hình. Trang tài khoản, thư viện, kết quả tìm kiếm/bộ lọc
và trình đọc ảnh đặt `noindex`; SEO tập trung vào trang chi tiết truyện.
Robots không chặn crawl các trang này để crawler vẫn đọc được thẻ `noindex`.

Truyện không tồn tại dùng `notFound()` và `noindex` của Next.js; với HTML streaming,
Next có thể trả HTTP 200 cùng nội dung not-found. SEO không yêu cầu bật backend
hay kết nối DB trong bước build image, nhưng cần API hoạt động lúc phục vụ trang.

Kiểm tra domain thực tế tại `/robots.txt`, `/sitemap.xml`, thẻ canonical và dùng
URL Inspection / Rich Results Test sau khi deploy. Chưa đăng ký hay gửi sitemap
vào Google Search Console từ repository.

## Kiểm tra giao diện thủ công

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

## Kiểm tra reader trên trình duyệt

Sau khi cài dependencies, cài Chromium một lần và chạy bộ kiểm tra trên bản production:

```bash
npx playwright install chromium
npm run build
npm run test:browser
```

Bộ test tự mở frontend ở `127.0.0.1:3113` và API giả lập ở `127.0.0.1:3114`,
dùng 120 truyện và một chương 301 trang có ảnh đầu chương khác tỷ lệ. Không cần
backend thật hay tài khoản đăng nhập. Có thể đổi cổng bằng `NEXUS_BROWSER_PORT`
và `NEXUS_FIXTURE_PORT`; dùng Chromium có sẵn bằng `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.
Không chạy build lại trong lúc bộ test đang dùng thư mục `.next`.

Các ca kiểm tra bao gồm chạm/vuốt lật trên mobile, RTL/LTR, reduced motion,
xoay màn hình, nhảy trang, đổi giữa sách và cuộn, khôi phục tiến độ, tải lại ảnh lỗi,
fallback khi không tải được engine, lưu theo dõi truyện và lỗi hydration.
Hiệu ứng trang trí dừng khi tab ẩn và banner ngừng tự chuyển khi ngoài màn hình.

Khi đo hiệu năng, dùng cùng bản production, thiết bị, dữ liệu và điều kiện mạng
trước/sau; tách lượt tải mới khỏi lượt có cache. Ghi nhận LCP, layout shift,
long task, JavaScript tải xuống và khung hình rơi khi đọc. Dữ liệu SVG giả lập
phục vụ kiểm tra hành vi; cần đo thêm trên ảnh truyện thật và điện thoại thật
để kết luận về bộ nhớ, tốc độ giải mã ảnh hoặc FPS.
