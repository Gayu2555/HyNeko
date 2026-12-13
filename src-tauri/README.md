# Tauri Desktop — Yume SillyTavern

Aplikasi desktop membundel **server Nitro (.output/server) sebagai sidecar Node**.
WebView memuat `http://127.0.0.1:<port dinamis>/` — satu port yang sama untuk
SPA dan semua `/api/*`. Tidak ada lagi mode “SPA statis tanpa server”.

## Cara kerja (produksi)

1. `src/lib.rs` (Tauri) men-spawn sidecar: binary Node yang dibundel
   (`binaries/yume-server`) menjalankan `server/index.mjs` dari resource dir,
   dengan `PORT` acak bebas + `HOST=127.0.0.1` + `NODE_ENV=production`.
2. Rust menunggu `GET /version` sehat (maks 30 detik), lalu menavigasi
   jendela utama ke `http://127.0.0.1:<port>/`.
3. Saat aplikasi keluar (`RunEvent::Exit`), child sidecar di-kill.
4. Mode dev (`tauri dev`): tidak ada spawn — WebView langsung ke
   `devUrl` (nuxt dev server di :3000), sidecar dirancang untuk debug-build
   memakai `node` dari PATH.

## Persiapan build

Prasyarat OS: toolchain Rust terpasang **lengkap dengan linker**
(MSVC Build Tools `link.exe` untuk target `*-pc-windows-msvc`, atau MinGW
`dlltool` untuk target `*-pc-windows-gnu`). Tanpa itu `cargo build` gagal
di linker, bukan di kode.

```powershell
# 1. Build frontend + server Nitro
npm run build

# 2. Siapkan binary sidecar = salinan node.exe dengan nama triple target
$triple = rustc -vV | Select-String 'host:\s*(\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value }
Copy-Item (Get-Command node).Source "src-tauri/binaries/yume-server-$triple.exe" -Force

# 3. Build desktop (membundel .output/server sebagai resource + binary di atas)
npm run tauri -- build

# Dev (tanpa bundling sidecar; WebView ke nuxt dev :3000)
npm run tauri -- dev
```

## Catatan

- `tauri.conf.json` → `build.beforeBuildCommand: npm run build`,
  `frontendDist: ../.output/public`, `bundle.externalBin: binaries/yume-server`,
  `bundle.resources: ../.output/server/**/*`, CSP ketat (bukan `null` lagi):
  skrip `'unsafe-inline' 'unsafe-eval'` dibatasi ke `'self'`, `connect-src`
  hanya localhost + skema upstream, `object-src 'none'`.
- Capabilities (`capabilities/default.json`) hanya mengizinkan execute/spawn
  untuk `node` (dev, non-sidecar) dan `yume-server` (sidecar) — bukan shell bebas.
- Override manual: set env `YUME_SERVER_ENTRY` ke path `index.mjs` lain.
- Ukuran: binary Node ±80 MB — itu harga kesetiaan menjalankan server yang
  sama persis dengan versi web. Alternatif masa depan: bundle server sebagai
  satu executable (mis. `pkg`/`bun build --compile`) menggantikan salinan node.
