// Yume SillyTavern — desktop shell (Tauri v2).
//
// Arsitektur produksi:
//   Tauri WebView ──memuat──▶ http://127.0.0.1:<port dinamis>/
//   Sidecar (Node) ──menjalankan──▶ .output/server/index.mjs (Nitro, satu port
//                                    yang sama untuk SPA + /api/*)
//
// lib.rs bertugas: spawn sidecar Node dengan env PORT dinamis, tunggu
// /version sehat, arahkan jendela utama ke URL itu, dan matikan sidecar
// saat aplikasi keluar. Mode dev (`tauri dev`) tidak men-spawn apa pun:
// WebView langsung ke devUrl (nuxt dev server).
//
// Grep "greet" lama sudah dibuang — tidak ada command kustom.

use std::net::TcpListener;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{Manager, RunEvent};
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};
// TryRecvError TIDAK diimpor langsung (tokio bukan dependensi kita);
// match memakai wildcard pada Err(_) di bawah.

/// Port acak bebas untuk sidecar (hindari konflik dengan dev server 3000).
fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .map(|listener| listener.local_addr().map(|addr| addr.port()).unwrap_or(3000))
        .unwrap_or(3000)
}

fn server_entry(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    // Urutan pencarian:
    // 1) Env eksplisit YUME_SERVER_ENTRY (preset packaging / override manual).
    // 2) Di samping executable (bundle: binaries/ di resource dir Tauri).
    // 3) .output/server/index.mjs relatif terhadap resource/cwd saat dev-build.
    if let Ok(value) = std::env::var("YUME_SERVER_ENTRY") {
        let path = std::path::PathBuf::from(value);
        if path.exists() {
            return Some(path);
        }
    }
    let candidates = [
        app.path()
            .resource_dir()
            .ok()
            .map(|dir| dir.join("server").join("index.mjs")),
        std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(|dir| dir.join("server").join("index.mjs"))),
        Some(std::path::PathBuf::from(".output/server/index.mjs")),
        Some(std::path::PathBuf::from("../.output/server/index.mjs")),
    ];
    for candidate in candidates.into_iter().flatten() {
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

fn wait_healthy(port: u16, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .ok();
    while Instant::now() < deadline {
        if let Some(client) = &client {
            let url = format!("http://127.0.0.1:{port}/version");
            if let Ok(resp) = client.get(&url).send() {
                if resp.status().is_success() {
                    return true;
                }
            }
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    false
}

struct SidecarState {
    child: Mutex<Option<CommandChild>>,
    port: u16,
}

fn spawn_sidecar(app: &tauri::AppHandle) -> Result<SidecarState, String> {
    let entry = server_entry(app).ok_or_else(|| {
        "entry server Nitro (.output/server/index.mjs) tidak ditemukan. \
         Jalankan `npm run build` dulu, atau set YUME_SERVER_ENTRY."
            .to_string()
    })?;
    let server_dir = entry.parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let port = free_port();

    // Di bundle produksi, Node binary dibundel sebagai sidecar-x86_64-pc-windows-msvc.exe
    // oleh tauri-plugin-shell; saat dev dari repo, pakai `node` dari PATH.
    let command = if cfg!(debug_assertions) {
        app.shell()
            .command("node")
            .args([entry.to_string_lossy().as_ref()])
            .env("PORT", port.to_string())
            .env("HOST", "127.0.0.1")
            .env("NODE_ENV", "production")
            .current_dir(&server_dir)
    } else {
        app.shell()
            .command("yume-server")
            .args([entry.to_string_lossy().as_ref()])
            .env("PORT", port.to_string())
            .env("HOST", "127.0.0.1")
            .env("NODE_ENV", "production")
            .current_dir(&server_dir)
    };

    let (mut rx, child) = command
        .spawn()
        .map_err(|e| format!("gagal menjalankan sidecar: {e}"))?;

    // Log sidecar ke stdout aplikasi (tidak bocor ke UI).
    // Receiver plugin-shell bersifat async; di thread biasa kita polling
    // try_recv dengan jeda kecil (log saja — bukan jalur panas).
    std::thread::spawn(move || loop {
        match rx.try_recv() {
            Ok(event) => match event {
                CommandEvent::Stdout(bytes) => {
                    eprintln!("[server] {}", String::from_utf8_lossy(&bytes));
                }
                CommandEvent::Stderr(bytes) => {
                    eprintln!("[server:err] {}", String::from_utf8_lossy(&bytes));
                }
                CommandEvent::Error(err) => {
                    eprintln!("[server] error: {err}");
                    break;
                }
                CommandEvent::Terminated(status) => {
                    eprintln!("[server] berhenti: {status:?}");
                    break;
                }
                _ => {}
            },
            // Empty (belum ada event) dan Disconnected (channel ditutup)
            // dibedakan dari pesan error-nya agar polling tetap jalan
            // selama proses hidup dan berhenti saat channel tertutup.
            Err(err) => {
                if err.to_string().contains("empty") {
                    std::thread::sleep(Duration::from_millis(30));
                } else {
                    break;
                }
            }
        }
    });

    if !wait_healthy(port, Duration::from_secs(30)) {
        let _ = child.kill();
        return Err(format!(
            "sidecar tidak sehat dalam 30 detik (port {port}). Cek log [server] di atas."
        ));
    }

    Ok(SidecarState {
        child: Mutex::new(Some(child)),
        port,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init());

    let is_dev = cfg!(debug_assertions);

    if !is_dev {
        builder = builder.setup(|app| {
            let handle = app.handle().clone();
            let watch_port_tx = handle.clone();
            // Spawn sidecar di thread terpisah agar jendela bisa dibuat
            // dengan layar loading dulu bila perlu; di sini sinkron agar
            // navigasi pertama selalu ke server yang sehat.
            match spawn_sidecar(&handle) {
                Ok(state) => {
                    let port = state.port;
                    app.manage(state);
                    if let Some(window) = app.get_webview_window("main") {
                        let url = format!("http://127.0.0.1:{port}/");
                        if let Ok(parsed) = url.parse() {
                            let _ = window.navigate(parsed);
                        }
                    }
                    let _ = watch_port_tx;
                }
                Err(message) => {
                    eprintln!("[fatal] {message}");
                    // Biarkan jendela terbuka dengan halaman kosong +
                    // pesan di console; pengguna melihat log di terminal.
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.eval(&format!(
                            "document.body.innerHTML = '<pre style=\"color:#f88;padding:2rem;font-family:monospace\">{}</pre>'",
                            message.replace('\'', "\\'")
                        ));
                    }
                }
            }
            Ok(())
        });
    }

    let app = builder
        .build(tauri::generate_context!())
        .expect("error while running tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::ExitRequested { .. } | RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<SidecarState>() {
                if let Ok(mut guard) = state.child.lock() {
                    if let Some(child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        }
    });
}
