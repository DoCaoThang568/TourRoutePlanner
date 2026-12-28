# Tour Route Planner (v2.0)

Ứng dụng web lập kế hoạch du lịch nhiều ngày tối ưu cho đặc thù giao thông Việt Nam: bản đồ vector 3D MapLibre, định tuyến xe máy né đường cao tốc (Valhalla `motor_scooter`), tự cài đặt bộ giải **Asymmetric TSP (Held-Karp Bitmask DP + Or-opt / Directed 2-Opt)**, gợi ý lịch trình AI kèm xác minh tọa độ, chia sẻ qua URL fragment `#trip=` và xuất mã QR Google Maps chia chặng tự động cho điện thoại.

> **Lịch sử phát triển:** Phiên bản đồ án môn Java năm 2 (JavaFX + WebView + Leaflet) được bảo tồn nguyên vẹn tại nhánh [`legacy-javafx`](https://github.com/DoCaoThang568/TourRoutePlanner/tree/legacy-javafx) và tag [`v1.1-javafx`](https://github.com/DoCaoThang568/TourRoutePlanner/releases/tag/v1.1-javafx).

---

## Điểm nhấn Kỹ thuật

### 1. Bộ giải Asymmetric TSP tự cài đặt (`src/lib/tsp.ts`)
Đường đô thị Việt Nam có rất nhiều tuyến một chiều nên ma trận thời gian là **bất đối xứng** (`matrix[i][j] !== matrix[j][i]`). Thay vì phụ thuộc OSRM `/trip` (không hỗ trợ `roundtrip=false & source=first & destination=any`), ứng dụng lấy ma trận thời gian thực qua `/api/matrix` rồi tự giải TSP trên TypeScript:
- **$N \le 13$:** Quy hoạch động trạng thái **Held-Karp Bitmask DP** ($O(N^2 \cdot 2^N)$) tìm nghiệm **tối ưu tuyệt đối** cho cả 3 chế độ ràng buộc (*Mở điểm cuối*, *Khóa đầu & cuối*, *Khứ hồi*).
- **$N > 13$:** Nearest Neighbor + **Or-opt** (dời đoạn giữ nguyên chiều cạnh) + **Directed 2-Opt** (tính lại toàn bộ chi phí đoạn đảo ngược thay vì giả định đồ thị đối xứng).
- Phát hiện và cảnh báo rõ nếu tồn tại cặp điểm không kết nối bằng đường bộ (`time === null`).

### 2. Định tuyến Xe máy Việt Nam & Chính sách Cache CDN (`src/lib/server/routing.ts`)
- **Primary engine:** **FOSSGIS Valhalla** (`valhalla1.openstreetmap.de`) hỗ trợ gốc (native) `motor_scooter` (né đường cao tốc cấm xe máy), `auto`, `bicycle`, `pedestrian` và trả về chỉ đường **tiếng Việt (`vi-VN`)**.
- **Bán kính snap chính xác (`radius: 5m`):** Mặc định bắt đường trong bán kính 5 m như `openstreetmap.org` để tránh kết thúc nhầm ở bên kia kênh rạch hoặc hẻm sau lưng; chỉ tự động nới lên `50m` → `150m` khi gặp lỗi snap (`171` / `442`).
- **Chuẩn hóa hình học & khóa `engine`:** Server giải mã **Polyline6** (Valhalla) và **GeoJSON** (OSRM) về chung `[lng, lat]`. `/api/matrix` trả kèm trường `engine` và `/api/route?engine=...` khóa cứng hai bước dùng đúng cùng một engine. Khi Valhalla gián đoạn ở chế độ Xe máy, hệ thống **báo lỗi rõ thay vì âm thầm vẽ đường Ô tô qua cao tốc**.
- **Chiến lược `Cache-Control` trên Vercel:**
  - Kết quả thành công từ engine chính: `public, s-maxage=86400, stale-while-revalidate=604800` (tận dụng CDN Edge cache dùng chung xuyên suốt mọi serverless instance).
  - Kết quả fallback hoặc lỗi (`422` / `502` / `429`): **`no-store`** để CDN không ghim kết quả suy giảm.

### 3. Tìm kiếm & Bảo vệ Quota
- **Autocomplete (`GET /api/geocode`):** Khi gõ phím chỉ gọi **Photon** (`debounce 350ms` + `AbortController`); chỉ fallback sang Nominatim khi người dùng nhấn `Enter`.
- **Reverse Geocode (`GET /api/reverse`):** Gọi Nominatim có `User-Agent` hợp lệ, điều tiết tối đa **1 request mỗi 1,1 giây** (~0,9 req/s).
- **AI Trip Planner (`POST /api/ai-plan`):**
  - Hỗ trợ **BYOK** (người dùng dán Gemini API Key cá nhân lưu cục bộ `localStorage`).
  - Trên **Production**, nếu chưa cấu hình **Upstash Redis** (`UPSTASH_REDIS_REST_URL` / `TOKEN`), server **tự động tắt `GEMINI_API_KEY` dùng chung** và chỉ mở BYOK để tránh bị lạm dụng quota. Khi có Upstash Redis, giới hạn cứng **5 lượt/giờ/IP**.
  - Client tự chạy hàng đợi xác minh tọa độ tuần tự qua `/api/geocode` (cách nhau `250ms`) kèm thanh tiến trình trực quan và gắn cờ **"Vị trí ước tính — cần kiểm tra"** nếu địa điểm lệch > `35 km` so với tâm thành phố.

### 4. Chia sẻ `#trip=`, QR Google Maps & Xuất File
- **URL Fragment (`#trip=...`):** Nén `lz-string` với schema đánh phiên bản `v: 1` (tuyệt đối không lưu polyline hay chỉ đường); nằm sau dấu `#` nên dữ liệu cá nhân không gửi lên server, luôn hỏi xác nhận trước khi ghi đè lịch trình đang lưu.
- **Google Maps QR tự động chia chặng:** Gắn đúng `travelmode` chính thức (`two-wheeler`, `driving`, `bicycling`, `walking`). Mobile tự cắt tối đa **5 điểm/mã QR** (1 đầu + 3 trung gian + 1 cuối, gối đầu `1→5`, `5→9`); Desktop cắt tối đa **11 điểm/chặng**.
- **Xuất / Nhập:** Xuất **GPX 1.1**, in **PDF** A4 (`@media print`), xuất/nhập **JSON v2** và **nhập ngược được cả file `.json` xuất từ bản JavaFX cũ**.

---

## Kiến trúc Thư mục

```text
src/
├── app/
│   ├── api/
│   │   ├── geocode/route.ts    # Photon autocomplete + Nominatim Enter fallback
│   │   ├── reverse/route.ts    # Nominatim reverse geocode (1 req / 1.1s)
│   │   ├── matrix/route.ts     # Travel-time matrix (returns pinned engine)
│   │   ├── route/route.ts      # Polyline6/GeoJSON routing (radius=5m + retry)
│   │   └── ai-plan/route.ts    # Gemini Structured JSON + Redis/BYOK guard
│   ├── globals.css             # Tailwind v4 + WCAG AA Light/Dark tokens
│   ├── layout.tsx              # Be Vietnam Pro font & metadata
│   └── page.tsx
├── components/                 # Workbench, MapCanvas, Sidebar, StopCard, SearchBar, Modals, PrintSheet
├── lib/
│   ├── tsp.ts                  # Held-Karp DP & Or-opt + Directed 2-Opt
│   ├── polyline.ts             # Polyline6 / Polyline5 codec
│   ├── timeline.ts             # Cumulative schedule & VND budget summary
│   ├── share-codec.ts          # lz-string #trip= v1 codec
│   ├── exporters.ts            # Google Maps chunks, GPX 1.1, v2 & JavaFX JSON
│   ├── sample-tours.ts         # 3 curated Vietnam tours
│   └── server/                 # http, rate-limit (Upstash Redis), routing adapters
├── store/useTripStore.ts       # Zustand persisted store
└── types/trip.ts
```

---

## Chạy Local

Yêu cầu: **Node.js 20+** (không cần Java, không cần tải bản đồ offline).

```bash
npm install
npm run dev
```

Mở [http://localhost:3000](http://localhost:3000). Toàn bộ bản đồ (OpenFreeMap), tìm kiếm (Photon/Nominatim) và định tuyến (Valhalla) chạy ngay không cần API key.

### Kiểm thử & Build

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Deploy lên Vercel

1. Import repository `DoCaoThang568/TourRoutePlanner` trên [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**).
2. Không bắt buộc biến môi trường để dùng bản đồ, tìm kiếm, tối ưu TSP và xuất QR/GPX.
3. Biến môi trường tùy chọn (xem `.env.example`):
   - `NEXT_PUBLIC_MAPTILER_KEY`: dùng style bản đồ MapTiler thay cho OpenFreeMap.
   - `GEMINI_API_KEY` + `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`: bật AI server-side kèm rate-limit phân tán 5 lượt/giờ/IP (nếu thiếu Upstash Redis trên production, key server tự động tắt và người dùng dùng BYOK).

> Lưu ý: Mọi thời gian di chuyển từ Valhalla/OSRM không tính kẹt xe giờ cao điểm; chi phí và địa điểm do AI đề xuất chỉ mang tính ước tính.
