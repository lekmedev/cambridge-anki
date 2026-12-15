# Token Quizlet (đo 2026-12-15)

Nguồn: CSS bundle của quizlet.com
`https://assets.quizlet.com/_next/static/css/8defa9395a5d120c.css` (245 KB) +
`07e7e5977d28ba8d.css` (9.6 KB). Trích lại bằng `scripts/qz-tokens.py`.

Site chặn Cloudflare từ IP server (403 / "Just a moment…") nhưng asset host thì mở —
tải bundle bằng curl với UA Chrome là được.

## Font

- `font-family: hurme_no2-webfont, -apple-system, BlinkMacSystemFont, sans-serif`
  → self-host ở `web/public/fonts/hurme-{latin-basic,latin-ext,latin-sup}-{400,600,700}.woff2`
  (9 file, lấy từ `assets.quizlet.com/static/fonts/<subset>/hurmegeosans-no2-<weight>.woff2`).
- `unicode-range` đúng như Quizlet:
  - latin-basic: `u+0000-007f, u+2019`
  - latin-ext: `u+0100-024f, u+1e??, u+20a0-20ab, u+20ad-20cf, u+2c60-2c7f, u+a720-a7ff`
  - latin-sup: `u+00a0-00ff, u+0131, u+0152-0153, u+02c6, u+02da, u+02dc, u+2000-2018, u+201a-206f, u+2070-209f, u+20ac, u+2212`
- **Không có subset tiếng Việt** → chữ có dấu rơi về `-apple-system, BlinkMacSystemFont, sans-serif`
  (hành vi giống hệt Quizlet).
- Weight dùng: 400 body, 600 UI/nút/nhãn, 700 heading. `font-display: fallback`.

## Màu (`:root` của Quizlet)

| Token | Hex | Dùng |
|---|---|---|
| twilight-100 | `#EDEFFF` | nền badge/nav active, ring focus |
| twilight-200 | `#DBDFFF` | viền nhạt |
| twilight-300 | `#A8B1FF` | chữ nhấn phụ |
| twilight-400 | `#7583FF` | |
| twilight-500 | `#4255FF` | **màu chính** — nút, link, logo |
| twilight-600 | `#423ED8` | hover/pressed, chữ nav active, cạnh đáy nút |
| twilight-700 | `#1F1C8B` | chữ trên nền sáng nhấn mạnh |
| twilight-800 | `#14125C` | |
| twilight-900 | `#0A092D` | nền dark mode |
| gray-100 | `#FFFFFF` | nền trang, card |
| gray-200 | `#F6F7FB` | nền phụ, search pill, hover row |
| gray-300 | `#EDEFF4` | viền mảnh, divider |
| gray-400 | `#D9DDE8` | viền card/input, nút disabled |
| gray-500 | `#939BB4` | chữ mờ nhất |
| gray-600 | `#586380` | chữ phụ (muted) |
| gray-700 | `#2E3856` | chữ body |
| gray-800 | `#282E3E` | heading |
| gray-900 | `#1A1D28` | nền dark phụ |
| sunset-400 | `#FFCD1F` | nhấn vàng |
| sunset-100 | `#FFF9E3` | nền cảnh báo |
| mint-500 | `#18AE79` | thành công |
| error-200 | `#DA4543` | lỗi |
| error-100 | `#FF7873` | lỗi nhạt |
| sky-200 | `#CBF1FF` | nền xanh nhạt |

## Spacing (lưới 4px)

Tần suất trong bundle: `gap` → `.5rem` (23), `1rem` (20), `.25rem` (9);
`padding` → `1rem` (12), `.5rem` (10), `.75rem` (8), `0 1rem` (7), `0 .5rem` (7),
`1.5rem` (6), `.75rem 1rem` (6); `padding-top/bottom` → `1rem` (26), `2rem` (14).

Biến trong `globals.css`: `--s1:4px --s2:8px --s3:12px --s4:16px --s5:20px --s6:24px
--s8:32px --s12:48px`.

| Thành phần | Giá trị |
|---|---|
| container | `max-width: 81.25em` = 1300px, padding ngang 16px |
| header | cao 64px, gap 24px, viền dưới 1px `#EDEFF4` |
| search input | nền `#F6F7FB`, radius 8px, padding 8×12, chữ 15px |
| button | radius 8px, padding 8×24, `min-height: 2.5rem` (40px), gap 8px, chữ 14px/600 |
| button nhỏ | padding 4×12, chữ 13px |
| card | padding 16px, radius 16px, viền 1px `#D9DDE8`, margin-top 16px |
| grid card | `gap: 1rem`, cột `minmax(15rem, 1fr)` |
| badge | padding 4×8, radius 4px, chữ 11px/700 |
| heading | line-height 1.333–1.428; hero 2.75rem (44px) |
| body | 16px, line-height 1.5 |
| section cách nhau | 32px |

## Radius / shadow

- radius: `.25rem` (4px, badge), `.5rem` (8px, nút/input), `1rem` (16px, card), pill `12.5rem`
- shadow: `0 .125rem .25rem 0 #282E3E1A` (nhỏ), `0 .25rem 1rem 0 #282E3E1A` (card hover)
- nút có cạnh đáy: `0 .25rem 0 0 <màu đậm hơn>` (vd `0 4px 0 0 #423ED8`)

## Class component Quizlet

- `.AssemblyButtonBase { gap: .5rem; border-radius: .5rem }`, `--select { padding: 0 }`
- `.SiteHeaderSearchInput-loading { background: var(--gray-200-gray-700); border: 0;
  border-radius: .5rem; min-height: 2rem; min-width: 15rem }`
- `.SiteHeaderLogo-link-inverted { color: var(--gray-100-twilight-500) }`
- `.SiteFooter-sectionLabel { font-weight: 700; font-size: 1rem; line-height: 1.5; margin-bottom: 1.5rem }`
