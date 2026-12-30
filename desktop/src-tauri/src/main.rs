#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod tray_animation;
use serde_json::Value;
use std::{process::Command, sync::Mutex, time::Duration};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};

#[derive(Default)]
struct State {
    scan: Mutex<()>,
    pet: Mutex<(usize, u64)>,
}
fn engine(args: &[&str]) -> Result<Value, String> {
    let target = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name("tokgod-engine");
    #[cfg(windows)]
    let target = target.with_extension("exe");
    let mut cmd = Command::new(target);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    if let Ok(path) = std::env::var("PATH") {
        let extra = if cfg!(windows) {
            path
        } else {
            format!("/opt/homebrew/bin:/usr/local/bin:{path}")
        };
        cmd.env("PATH", extra);
    }
    let output = cmd
        .args(args)
        .output()
        .map_err(|e| format!("统计引擎启动失败：{e}"))?;
    engine_output(output)
}
fn engine_with_env(args: &[&str], key: &str, value: &str) -> Result<Value, String> {
    let target = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name("tokgod-engine");
    #[cfg(windows)]
    let target = target.with_extension("exe");
    let mut cmd = Command::new(target);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    if let Ok(path) = std::env::var("PATH") {
        let extra = if cfg!(windows) {
            path
        } else {
            format!("/opt/homebrew/bin:/usr/local/bin:{path}")
        };
        cmd.env("PATH", extra);
    }
    cmd.env(key, value);
    let output = cmd
        .args(args)
        .output()
        .map_err(|e| format!("统计引擎启动失败：{e}"))?;
    engine_output(output)
}
fn engine_output(output: std::process::Output) -> Result<Value, String> {
    if !output.status.success() {
        return Err("统计引擎运行失败，请检查本地配置和数据目录".into());
    }
    serde_json::from_slice(&output.stdout).map_err(|_| "无法读取本地统计结果".into())
}
#[tauri::command]
async fn weather(action: String, value: String) -> Result<Value, String> {
    if !matches!(action.as_str(), "search" | "current") || value.len() > 256 {
        return Err("无效天气请求".into());
    }
    tauri::async_runtime::spawn_blocking(move || engine(&["weather", &action, &value]))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn annual(year: u16) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || engine(&["annual", &year.to_string()]))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn dashboard(
    window: tauri::WebviewWindow,
    period: String,
    date: String,
) -> Result<Value, String> {
    if !window.is_visible().unwrap_or(true) || window.is_minimized().unwrap_or(false) {
        return Ok(Value::Null);
    }
    tauri::async_runtime::spawn_blocking(move || engine(&["dashboard", &period, &date]))
        .await
        .map_err(|e| e.to_string())?
}
// Local artwork stays on the user's device. Only these fixed file names are readable.
#[tauri::command]
fn source_icons(app: tauri::AppHandle) -> std::collections::HashMap<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let mut icons = std::collections::HashMap::new();
    let Ok(home) = app.path().home_dir() else {
        return icons;
    };
    let dir = home.join(".tokman").join("icons");
    for name in ["codex", "claude", "cursor", "antigravity", "grok"] {
        let path = dir.join(format!("{name}.png"));
        let Ok(meta) = path.symlink_metadata() else {
            continue;
        };
        if !meta.is_file() || meta.len() > 512 * 1024 {
            continue;
        }
        let Ok(bytes) = std::fs::read(path) else {
            continue;
        };
        if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            icons.insert(
                name.to_owned(),
                format!("data:image/png;base64,{}", STANDARD.encode(bytes)),
            );
        }
    }
    icons
}
fn apply_tray(app: &tauri::AppHandle, data: &Value) -> Result<u64, String> {
    let (Some(label), Some(rate)) = (data["label"].as_str(), data["rate"].as_u64()) else {
        return Err("无法读取菜单栏统计".into());
    };
    // Never hold the animation lock while calling into the OS menu APIs.
    app.state::<State>().pet.lock().unwrap().1 = rate;
    if let Some(t) = app.tray_by_id("usage") {
        let _ = t.set_tooltip(Some(format!("蹬糕 · 今日 {label}")));
        #[cfg(target_os = "macos")]
        let _ = t.set_title(Some(label));
    }
    Ok(data["interval"].as_u64().unwrap_or(300).clamp(60, 86400))
}
fn scan(app: &tauri::AppHandle, cmd: &str) -> Result<u64, String> {
    let state = app.state::<State>();
    let _guard = state.scan.try_lock().map_err(|_| "正在刷新，请稍候")?;
    let result = engine(&[cmd])?;
    apply_tray(app, &result["tray"])
}
#[tauri::command]
async fn refresh(app: tauri::AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || scan(&app, "scan").map(|_| ()))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
fn tray_pet(state: tauri::State<'_, State>, pet: usize) {
    if pet <= 2 {
        state.pet.lock().unwrap().0 = pet;
    }
}
#[tauri::command]
fn restart(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use std::os::unix::process::CommandExt;
        use std::process::Stdio;
        let binary = tauri::process::current_binary(&app.env()).map_err(|e| e.to_string())?;
        let bundle = binary
            .ancestors()
            .nth(3)
            .filter(|p| p.extension().is_some_and(|e| e == "app"))
            .ok_or("请从应用程序目录启动后再更新")?;
        // Wait for the old process to exit before LaunchServices starts a fresh
        // WebKit session. Paths are positional arguments, never shell source.
        Command::new("/bin/sh")
            .args(["-c", "attempt=0; while kill -0 \"$1\" 2>/dev/null; do [ \"$attempt\" -ge 150 ] && exit 1; attempt=$((attempt+1)); /bin/sleep 0.2; done; exec /usr/bin/open -a \"$2\"", "tokgod-relaunch"])
            .arg(std::process::id().to_string())
            .arg(bundle)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
            .process_group(0)
            .spawn().map_err(|e| format!("无法准备重启：{e}"))?;
        app.exit(0);
    }
    #[cfg(not(target_os = "macos"))]
    app.request_restart();
    Ok(())
}
#[tauri::command]
async fn settings() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| engine(&["settings"]))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn github_repos() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| engine(&["github-repos"]))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn settings_save(payload: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || engine(&["settings-save", &payload]))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn github_auth_save(payload: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        engine_with_env(&["github-auth-save"], "TOKMAN_GITHUB_TOKEN_INPUT", &payload)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn github_auth_clear() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| engine(&["github-auth-clear"]))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
fn open_github() -> Result<(), String> {
    const URL: &str =
        "https://github.com/settings/tokens/new?scopes=repo&description=TokGod";
    #[cfg(target_os = "macos")]
    let status = Command::new("open").arg(URL).status();
    #[cfg(target_os = "windows")]
    let status = Command::new("cmd").args(["/C", "start", "", URL]).status();
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let status = Err(std::io::Error::new(
        std::io::ErrorKind::Unsupported,
        "unsupported",
    ));
    match status {
        Ok(code) if code.success() => Ok(()),
        _ => Err("没能打开浏览器".into()),
    }
}
fn show(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit("dashboard-resume", ());
    }
}
macro_rules! frames {($name:literal, $($n:literal),*)=>{[$(Image::from_bytes(include_bytes!(concat!("../../public/pets/",$name,"-",$n,".png")))?.to_owned()),*]}}
fn tray_icons() -> tauri::Result<[Vec<Image<'static>>; 3]> {
    Ok([
        frames!("munch", 0, 1, 2, 3, 4, 5, 6, 7),
        frames!("hamster", 0, 1, 2, 3, 4, 5, 6, 7),
        frames!("vortex", 0, 1, 2, 3, 4, 5, 6, 7),
    ]
    .map(tray_animation::with_bounce))
}

#[test]
fn fast_tray_motion_has_no_frozen_frames() -> tauri::Result<()> {
    for icons in tray_icons()? {
        let mut animation = tray_animation::Animation::default();
        let mut previous = None;
        let mut gulps = 0;
        for _ in 0..129 {
            let (frame, delay) = animation.tick(10_000_000);
            let image = &icons[frame];
            assert_eq!((image.width(), image.height()), (32, 28));
            assert!(delay <= Duration::from_millis(150));
            assert_ne!(previous, Some(image.rgba()));
            previous = Some(image.rgba());
            if frame == 6 {
                gulps += 1;
            }
        }
        assert_eq!(gulps, 4);
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .args(["--tray"])
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(State::default())
        .invoke_handler(tauri::generate_handler![
            dashboard,
            annual,
            refresh,
            tray_pet,
            source_icons,
            restart,
            settings,
            weather,
            github_repos,
            settings_save,
            github_auth_save,
            github_auth_clear,
            open_github
        ])
        .setup(|app| {
            let icons = tray_icons()?;
            let dashboard = MenuItem::with_id(app, "dashboard", "用量仪表盘", true, None::<&str>)?;
            let settings = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出蹬糕", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&dashboard, &settings, &quit])?;
            TrayIconBuilder::with_id("usage")
                .icon(icons[0][0].clone())
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "quit" => app.exit(0),
                    id => {
                        show(app);
                        let _ = app.emit("navigate", id);
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show(tray.app_handle())
                    }
                })
                .build(app)?;
            if std::env::args().any(|arg| arg == "--tray") {
                app.get_webview_window("main").unwrap().hide()?;
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut animation = tray_animation::Animation::default();
                let mut last = None;
                loop {
                    let (pet, rate) = *handle.state::<State>().pet.lock().unwrap();
                    let (frame, delay) = animation.tick(rate);
                    if last != Some((pet, frame)) {
                        if let Some(t) = handle.tray_by_id("usage") {
                            let _ = t.set_icon(Some(icons[pet][frame].clone()));
                        }
                        last = Some((pet, frame));
                    }
                    std::thread::sleep(delay);
                }
            });
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                // Show the previous snapshot even if the first scan needs the network.
                let state = handle.state::<State>();
                if let Ok(_guard) = state.scan.try_lock() {
                    let _ = engine(&["tray"]).and_then(|data| apply_tray(&handle, &data));
                }
                loop {
                    let delay = scan(&handle, "tick").unwrap_or(60);
                    let _ = handle.emit("scanned", ());
                    std::thread::sleep(Duration::from_secs(delay));
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Focused(true)) {
                let _ = window.app_handle().emit("dashboard-resume", ());
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("TokGod startup failed")
}
