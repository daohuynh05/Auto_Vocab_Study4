# VDict Study4 — Chrome Extension Tra Từ & Điền Nhanh Flashcard

![Manifest V3](https://img.shields.io/badge/Chrome%20Extension-Manifest%20V3-2563eb?style=flat-square)
![Zero Dependencies](https://img.shields.io/badge/Build-Zero--Build%20Vanilla%20JS-16a34a?style=flat-square)
![Version](https://img.shields.io/badge/Version-v1.5.0-0f172a?style=flat-square)

**VDict Study4** là Chrome Extension tra từ điển Anh – Việt siêu nhẹ (nguồn mặc định [VDict](https://vdict.com)), được thiết kế tối ưu cho luồng học tiếng Anh & chữa đề trên **Study4**: điền nhanh form **"Tạo flashcard"** chỉ với 1 click, trích xuất câu ngữ cảnh trong đề thi, và quản lý lịch sử xuất **CSV đúng 6 cột** chuẩn UTF-8 cho Excel / Google Sheets.

---

## Tính năng nổi bật

### 1. Tra từ điển Anh – Việt siêu nhẹ & nhanh
- **Parse trực tiếp trong Service Worker (< 2 ms):** Không cần Offscreen Document, tiết kiệm ~15–30 MB RAM nền và 0 ms cold-start.
- **Cache 3 tầng (L1 Tab RAM → L2 `storage.session` → L3 per-key `storage.local`):** Tra lại từ trong bài đọc phản hồi **< 1 ms**, không gọi mạng lặp lại.
- **Smart Routing VDict + ✨ Gemini Flash tự phục hồi + 🌐 Google Dịch dự phòng (Nâng cấp ở v1.5.0):**
  - **1–2 từ:** Tra **VDict** trước (nhanh, miễn phí, đủ IPA, loại từ, ví dụ, ghi chú). Nếu VDict báo `404` sẽ tự fallback sang **Gemini Flash** hoặc **Google Dịch**.
  - **Cụm từ & cả câu (tối đa 500 ký tự):** Đi thẳng sang **Gemini Flash** để dịch mượt + giải thích ngữ pháp + trích xuất **Cụm từ đáng chú ý** kèm nút **`⚡ +S4`** 1-click lưu thẳng vào Study4.
  - **Future-Proof không cần sửa code khi Google đổi model:** Hỗ trợ nút **↻ Tải danh sách Model** trực tiếp từ Google API, nhập tên model tự do, **Chuỗi Model dự phòng (Failover Chain)** khi gặp `503`/`404`/`429`, tự cứu JSON bị cắt `MAX_TOKENS`, tự sửa payload `400`, và **Lưới an toàn Google Dịch**.
  - **Bảo mật API Key:** `Gemini API Key` lưu riêng trong `chrome.storage.local` (không đồng bộ cloud, không xuất vào file Backup JSON).
- **Kiến trúc Dictionary Adapter mở rộng được & không nuốt lỗi:** Mặc định dùng VDict (bóc tách chuẩn HTML `#unifiedDefinition`), có sẵn **Gemini Flash** (BYOK) và tùy chọn **Free Dictionary API**. Mọi lỗi (`NOT_FOUND`, `API_KEY_MISSING`, `RATE_LIMITED`, `NETWORK_ERROR`, `TIMEOUT`, `HTTP_STATUS_ERROR`, `PARSE_ERROR`) đều phân loại chính xác.
- **3 chế độ kích hoạt tra từ** (cấu hình trong Popup / Cài đặt):
  1. **Icon nổi (`floating_icon` — mặc định):** Bôi đen chỉ hiện nút tròn `V` nhỏ cạnh vùng chọn (hỗ trợ Hover Prefetch tải trước khi di chuột vào icon).
  2. **Bôi đen tra ngay (`selection`):** Bôi đen từ là mở popup tra từ lập tức.
  3. **Giữ phím bổ trợ (`key_modifier`):** Bôi đen kèm giữ `Alt`, `Ctrl` hoặc `Shift`.
- **Tiện ích khi đọc:** Giao diện cô lập trong **Shadow DOM**, chọn nhanh nghĩa/ví dụ trước khi copy/lưu, phát âm US/UK (TTS), **Sentence Mining** (1-click dùng câu đang đọc làm Ví dụ 1), Blacklist tên miền, phím tắt `Esc` / `Alt+S`.

### 2. Lưu thẳng 1-Click, Bảng tạm đẩy hàng loạt & Điền modal Study4
- **Bảng tạm `Chờ đẩy S4`, Tạo List mới & Đẩy hàng loạt (Mới ở v1.3.0):**
  - Bấm **`☆ Lưu tạm`** khi đang đọc để gom từ cực nhanh (`< 1 ms`), hiện **Badge số** ngay trên icon Chrome.
  - Cuối bài đọc/chữa đề: mở trang **Lịch sử** → tab **`Chờ đẩy S4`**, click sửa nhanh trực tiếp ô *Định nghĩa* / *Ghi chú*, chọn **List có sẵn** hoặc **+ Tạo List mới** (VD: `ETS 2024 - Test 3`) → bấm **1 nút đẩy hàng loạt** lên Study4.
- **1-Click Lưu thẳng vào List Study4 (không cần mở modal):**
  - Tự động tải danh sách **List từ** từ tài khoản Study4 đang đăng nhập trên Chrome (chọn List mặc định ngay trên Action Popup hoặc trang Cài đặt).
  - Bôi đen từ ở **bất kỳ trang web nào** → chọn nghĩa/ví dụ → bấm **`⚡ Lưu thẳng S4`** để lưu trực tiếp vào Study4 (~200 ms, 0 MB RAM, không mở tab ngầm) và tự động đồng bộ luôn vào lịch sử **CSV 6 cột**.
- **Tích hợp ngay bên trong modal "Tạo flashcard":** Khi bạn bấm nút **Flashcard** trên thanh toolbar Study4, extension gắn thanh **`⚡ Tra & Điền VDict`** ngay phía trên ô *Định nghĩa*:
  - **Mặc định chế độ Chủ động (Cách B):** Bấm nút mới tra & điền.
  - **Công tắc chuyển nhanh `Tự động điền: Bật/Tắt`:** Bật lên để extension tự tra và điền ngay khi modal mở mà ô *Định nghĩa* đang trống.
- **Điền đầy đủ 6 trường & tự mở phần nâng cao:** Tự động bấm mở mục *"Thêm phiên âm, ví dụ, ảnh, ghi chú ..."* nếu đang thu gọn và điền chuẩn controlled inputs:
  - `Từ mới` (giữ nguyên nếu Study4 đã điền sẵn)
  - `Định nghĩa` (kèm chip chọn nhanh `Nghĩa 1`, `Nghĩa 2`...)
  - `Loại từ (N, V, ADJ...)`
  - `Phiên âm` (IPA)
  - `Ví dụ (tối đa 10 câu)` — định dạng **song ngữ trên cùng 1 dòng** (`Câu tiếng Anh — Câu tiếng Việt`), kèm nút **`+ Chèn câu trong đề`**
  - `Ghi chú` (mục *Lưu ý sử dụng* từ VDict)
- **An toàn tuyệt đối:** Không can thiệp vào *List từ*, *Ảnh* và **không bao giờ tự bấm nút `Lưu`**.
- **Đồng bộ tự động khi bạn bấm `Lưu`:** Extension lắng nghe thụ động lúc bạn bấm `Lưu` trên Study4 để lưu lại đúng bản cuối cùng (kể cả phần bạn tự sửa tay) vào lịch sử xuất CSV 6 cột.
- **Hỗ trợ đa tab:** Đang đọc báo ở tab khác vẫn có thể bấm **⚡ Gửi Study4** để đẩy từ sang tab Study4.

### 3. Quản lý lịch sử & Xuất CSV chuẩn 6 cột
- Xuất file `.csv` có **UTF-8 BOM (`\uFEFF`)** và escape chuẩn **RFC 4180** (mở tiếng Việt trên Excel / Google Sheets không lỗi font).
- Đúng **6 cột cố định**:
  ```text
  Từ mới | Định Nghĩa | Ví dụ 1 | Ví dụ 2 | Phiên Âm | Ghi Chú
  ```
- Hỗ trợ tìm kiếm, xóa từ, **Backup JSON** và **Khôi phục JSON** để đồng bộ khi đổi máy.

### 4. Nhật ký Đề thi Study4, Note lỗi sai & Nhắc ôn tập hàng ngày (Mới ở v1.4.0)
- **Tự lưu link bài làm & phân loại `Full Test` / `Part 1..7` / `Part 1, 2, 3`:** Mở trang kết quả bài thi trên Study4 là tự động ghi nhận link bài làm, chống trùng lặp theo `resultId`, tự đếm số lần thi từng loại (`1 Full · 2× Part 5 · 1× Part 1, 2, 3`).
- **Ghi chú lỗi sai ngay khi chữa đề:** Nút **`📝 Note đề này`** gọn góc dưới-trái trang kết quả (tách biệt hoàn toàn với phần Từ điển), có dãy chọn `[Full] [P1..P7]`, nút `+ Mẫu lỗi sai` và auto-save.
- **Nhắc ôn tập thông minh (Spaced Repetition: 1 → 3 → 7 → 14 ngày):** Tự nhắc nhẹ tối đa 1 lần/ngày qua Chrome Notification khi có bài đến hạn ôn; bấm **`✓ Đã xem lại`** tự dời sang mốc ôn tiếp theo.
- **Tab độc lập `📝 Đề thi` (Action Popup) & `📝 Nhật ký Đề thi` (Options):** Lọc theo `Cần ôn hôm nay`, `Full Test`, `Part 1..7`, tìm kiếm theo từ khóa trong Note và Backup/Khôi phục JSON riêng.

---

## Cài đặt

### Cách 1: Tải bản phát hành `.zip` sẵn (Khuyên dùng)
1. Tải file đóng gói sẵn tại: [**`dist/vdict-study4-v1.5.0.zip`**](dist/vdict-study4-v1.5.0.zip) *(hoặc mục **Releases** trên GitHub)*.
2. **Giải nén** file `.zip` ra một thư mục cố định trên máy (ví dụ `C:\Extensions\vdict-study4`).
3. Mở Chrome và truy cập: `chrome://extensions/`
4. Bật **Developer mode** (*Chế độ dành cho nhà phát triển*) ở góc trên bên phải.
5. Nhấn **Load unpacked** (*Tải tiện ích đã giải nén*) → chọn thư mục vừa giải nén (thư mục chứa file `manifest.json`).

### Cách 2: Clone mã nguồn từ GitHub
```bash
git clone https://github.com/daohuynh05/Auto_Vocab_Study4.git
```
Sau đó mở `chrome://extensions/` → bật **Developer mode** → **Load unpacked** → chọn thư mục `Auto_Vocab_Study4`.

---

## Hướng dẫn sử dụng nhanh

### Luồng chữa đề trên Study4 (`study4.com/tests/...`)
1. Bôi đen từ mới trong bài giải đề → bấm **Flashcard** trên thanh toolbar của Study4.
2. Khi modal **Tạo flashcard** hiện lên (đã có sẵn *Từ mới*):
   - Nhấn **`⚡ Tra & Điền VDict`** (hoặc bật **`Tự động điền: Bật`** để tự điền cho các từ sau).
   - Chọn nhanh nghĩa khác bằng các nút `Nghĩa 1`, `Nghĩa 2` hoặc bấm **`+ Chèn câu trong đề`** nếu muốn thêm câu ngữ cảnh từ bài thi vào ô *Ví dụ*.
3. Kiểm tra lại thông tin và bấm **`Lưu`** → từ vựng đồng thời được lưu vào lịch sử CSV 6 cột của extension.

### Luồng đọc báo / web tiếng Anh bất kỳ
1. Bôi đen từ hoặc cụm từ tiếng Anh → bấm nút tròn **`V`** (hoặc tự tra nếu đổi chế độ).
2. Tích chọn các nghĩa & ví dụ mong muốn, có thể bấm **`+ Dùng câu đang đọc làm Ví dụ 1`**.
3. Chọn **📋 Copy mẫu S4**, **☆ Lưu**, hoặc **⚡ Gửi Study4** (phím tắt `Alt+S`).

### Xuất file CSV 6 cột & Cài đặt
- Bấm icon **VDict Study4** trên thanh công cụ Chrome → bấm **Xuất CSV 6 cột** nhanh, hoặc bấm icon bánh răng **⚙️** để mở trang quản lý đầy đủ (xem bảng 6 cột, tìm kiếm, Backup/Khôi phục JSON, chỉnh chế độ kích hoạt, Blacklist tên miền, xóa Cache).

---

## Cấu trúc dự án

```text
├── manifest.json                         # Chrome Extension Manifest V3
├── assets/icons/                         # Extension icons (16, 32, 48, 128px)
├── dist/
│   └── vdict-study4-v1.5.0.zip           # Bản phát hành đóng gói sẵn
├── src/
│   ├── shared/                           # constants, text-utils, csv-utils, storage, messaging
│   ├── background/                       # service-worker, 3-tier cache, vdict-parser, adapters
│   ├── content/
│   │   ├── shared/                       # content-utils (IIFE)
│   │   ├── lookup/                       # selection-handler, popup-ui, popup-render, popup-styles, lookup-main
│   │   └── study4/                       # study4-dom, study4-ui, study4-filler
│   └── ui/                               # popup.* & options.*
└── tests/                                # 0-dependency unit tests (node:test)
```

---

## Kiểm thử (Unit Tests)

Yêu cầu Node.js 18+ (không cần cài `node_modules`):

```bash
npm test
```

Bộ test kiểm tra:
- `tests/csv-utils.test.js`: Đảm bảo đúng 6 cột, UTF-8 BOM `\uFEFF`, escape chuẩn RFC 4180.
- `tests/text-utils.test.js`: Chuẩn hóa từ khóa, map POS, format ví dụ song ngữ 1 dòng, gợi ý dạng gốc.
- `tests/vdict-parser.test.js`: Bóc tách HTML VDict mới và phân biệt chính xác `NOT_FOUND` vs `PARSE_ERROR`.
