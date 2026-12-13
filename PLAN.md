# PLAN v4 — Cambridge → Anki Generator

Cập nhật: 2026-12-13 (sau khi phân tích file trang EN + trang VI).

## TRẠNG THÁI TRIỂN KHAI

- ✅ **P1a đã code xong**: extension MV3, `/api/capture`, parser EN + VI, preview sửa nghĩa, 1 card "Recognition EN→VI", `.apkg` kèm audio (schema 11, media nhúng).
- ✅ Test: 5 unit test (fixture HTML thật) + e2e capture→entry→apkg đều pass.
- ✅ **Chế độ tối giản**: preview tick sẵn 1 nghĩa chính/từ loại, mặt sau chỉ 1 nghĩa + 1 ví dụ, định nghĩa EN tắt mặc định, sense EN thừa không xuất.
- ⬜ P1b: thêm card Listening/Production/Cloze, đo độ phủ trang VI trên ~20 từ, test Anki desktop/AnkiDroid.
- ⬜ P2/P3 như bảng lộ trình.

## 0. Chốt

| Hạng mục | Quyết định |
|---|---|
| Lấy dữ liệu | Chrome extension MV3 capture (HTML EN + HTML VI + mp3 US) |
| Auto-extract | Không làm giai đoạn này |
| Tiếng Việt | Bắt buộc, lấy từ dataset `english-vietnamese` |
| **Xương nội dung** | **VI-first**: sense của trang VI là đơn vị nghĩa; trang EN chỉ cấp IPA/audio/CEFR |
| Triển khai | Localhost → VPS |
| Phát âm | Chỉ US |

## 1. Bằng chứng P0

### 1.1 Server bị chặn hoàn toàn
| Thử | Kết quả |
|---|---|
| Fetch HTML EN / VI | 403 Cloudflare |
| Tải mp3 `/media/english/us_pron/...` (kèm Referer, bỏ `/vi/`, `.ogg`) | 403 |
| Docker | chưa cài |

⇒ Mọi dữ liệu (HTML + audio) phải lấy trong phiên trình duyệt đã vượt CF → **extension**.

### 1.2 Hai dataset khác nhau, không ghép sense được
| | Trang EN (`/dictionary/english/home`) | Trang VI (`/dictionary/english-vietnamese/home`) |
|---|---|---|
| Cấu trúc HTML | hiện đại: `entry-body__el`, `.pos-header` | **cũ**: `.d.pr.di.english-vietnamese`, `.pos-body`, `.sense-block` |
| Số def | 29 | 10 |
| POS | 8 block (noun, adverb, adjective lặp 2 lần do gộp CALD/CACD/CBED) | 3 (noun, adjective, adverb) |
| Sense id | `ID_00015471_xx`, `CACD_`, `CBED_` | `PS000158xx` (**không liên quan**) |
| CEFR | có (`epp-xref`) | không có |
| IPA/audio US | nhiều, theo từng POS | 1 cặp (đầu mục) |
| Nghĩa VI | không có | `.trans.dtrans` mỗi def |

**Đo thử ghép theo độ giống định nghĩa** (Jaccard trên 10 sense VI vs 29 def EN):

| Sense VI | Ghép tốt nhất | Điểm | Đúng? |
|---|---|---|---|
| nhà; chỗ ở | relating to the house, flat… | 0.50 | ✗ |
| quê hương | the type of family you come from | 0.22 | ✗ |
| trại mồ côi; trại dưỡng lão | A home is also a place where… special care | 0.32 | ~ |
| nhà hộ sinh | a place where people stay while working | 0.31 | ✗ |
| nội địa | in or to the country where you come from | 0.43 | ~ |

⇒ **Ghép tự động không đáng tin** (điểm thấp, ghép sai). Quyết định: **bỏ hẳn module alignment** — đây là thay đổi lớn nhất so với v3 và làm dự án đơn giản hơn nhiều.

## 2. Mô hình nội dung (VI-first)

- **1 sense (trang VI)** = 1 đơn vị nghĩa: `definitionEn` (định nghĩa của chính trang VI) + `definitionVi` (`.trans`) + `examples[]` (EN) + `senseId` (`PS…`).
- Trang EN chỉ cấp: `headword`, `ipaUs`, `audioKeyUs`, `cefr` (theo POS khớp), danh sách **sense EN không có bản VI**.
  - Chốt: **giữ, ẩn mặc định**. Preview có checkbox "hiện thêm N nghĩa tiếng Anh chưa có bản Việt"; bật thì append vào mặt sau với nhãn `(EN only)`. Không dùng dịch máy.
- Nghĩa VI **luôn đúng cặp** vì nó nằm cùng một def-block với định nghĩa EN của chính nó.
- Trang VI không tồn tại (từ hiếm) ⇒ thẻ chỉ có EN + cảnh báo vàng + ô nhập VI tay trong preview.

Hệ quả: hết rủi ro ghép sai sense, hết rủi ro POS lặp, không cần dedupe 29 def.

## 3. Kiến trúc

```
[Extension MV3]  ⇄  [Next.js app]
 content script (dictionary.cambridge.org/dictionary/*)
   • đọc DOM trang đang mở (HTML EN)
   • fetch trang english-vietnamese cùng origin → HTML VI
   • fetch mp3 us_pron cùng origin (+ cache theo path)
   • POST { url, htmlEn, htmlVi, audios[b64] } + X-Capture-Token
 /api/capture → lib/parse/{en,vi} → Entry → preview → build .apkg (client) → download
```

Parser phải có **2 nhánh** vì 2 cấu trúc HTML khác nhau:
- `parse/en.ts`: `.entry-body__el`, `.hw`, `.pos.dpos`, `.us.dpron-i .dipa`, `source[type=audio/mpeg]`, `.epp-xref`
- `parse/vi.ts`: `.di.english-vietnamese`, `.dpos-h .dhw`, `.di-body .pos-body .sense-block .def-block`, `.def.ddef_d`, `.trans.dtrans`, `.eg.deg`

## 4. Entry model

```
Entry {
  headword, urlEn, urlVi, dataset, fetchedAt,
  pronUs { ipa, audioKey }, pronFallbackUk?,
  cefr,                         // theo POS suy ra từ trang EN
  senses[] { senseId PS…, pos, definitionEn, definitionVi, examples[], labels },
  extraSensesEn[] { senseId ID…, pos, definitionEn, cefr }   // ẩn mặc định
  warnings[]
}
```

## 5. Thẻ Anki

Note type **"Cambridge Word"**, 4 template, fields:
`Word, IpaUs, AudioUs, Pos, Cefr, DefEn, DefVi, Examples, SourceUrl`

| Card | Trước | Sau |
|---|---|---|
| Recognition EN→VI | từ + audio US | nghĩa VI, định nghĩa EN, ví dụ, CEFR |
| Production VI→EN | nghĩa VI | từ + IPA + audio + ví dụ |
| Cloze | ví dụ `{{c1::word}}` | đáp án + audio + nghĩa |
| Listening | autoplay audio + gợi ý (noun · A1) | toàn bộ |

- 1 note / (headword + POS); option tách theo sense.
- **GUID** = `cam-<senseId PS…>` ⇒ import lại update, không nhân đôi.
- Audio `cam_us_<slug>_<hash8>.mp3` nhúng vào apkg, học offline.
- CSS `.nightMode`, font ≥ 20px.
- Tags: `cefr::a1`, `pos::noun`, `src::cambridge`, `vi`.

## 6. UX

1. Mở từ trên Cambridge → extension → Capture (hoặc dán link vào app; app nhắc mở trang + Capture).
2. Skeleton: Nhận dữ liệu → Phân tích → Đóng gói.
3. Preview: sửa nghĩa VI, bỏ sense, bật "thêm sense EN không có VI", nghe thử audio.
4. Options: deck, card, tách sense, tags.
5. Download .apkg + lịch sử.
6. Lỗi: chưa cài extension, không có trang VI, thiếu audio US.

## 7. Bảo mật / VPS
- `X-Capture-Token`, rate limit 20/phút, body ≤ 8 MB, không log HTML thô, xoá HTML sau parse.
- Bookmarklet/extension POST từ `https` ⇒ app phải https (Caddy + domain) khi lên VPS.

## 8. Lộ trình

| Phase | Nội dung | Thời lượng |
|---|---|---|
| P1a | Extension + /api/capture + parse EN + parse VI + preview + 1 card + apkg audio | 3 ngày |
| P1b | Card thứ 2/3, CEFR theo POS, xử lý lỗi, test Anki desktop + AnkiDroid | 1.5 ngày |
| P2 | 4 card, batch, lịch sử, options, checkbox sense EN phụ, sửa VI tay | 3 ngày |
| P3 | VPS (Caddy + token + Docker), đóng gói extension, phrase/idiom, (tuỳ chọn) auto-extract | tùy |

## 9. Nghiệm thu
`home` (3 POS, 10 sense, 18 ví dụ) · `resilience` · `run` · `give up` · `break the ice` · `read` · 1 từ không có trang VI.
Audio US nghe offline trên desktop + AnkiDroid · không lỗi font · import lại không nhân đôi · capture ≤ 5s.

## 10. Rủi ro còn lại
- R1 Độ phủ dataset EN-VI thấp hơn từ điển EN: từ chuyên ngành/IT (vd `resilience`) có thể chỉ có trang EN ⇒ cảnh báo + cho nhập VI tay. **Cần đo tỉ lệ phủ trên ~20 từ mẫu ở P1b.**
- R2 Cambridge đổi HTML ⇒ 2 parser phải có test fixture (đã có 2 file mẫu).
- R3 ToS: dùng cá nhân, không public deck/API.
