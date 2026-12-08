
use serde::Serialize;
use std::process::Command;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BinaryCheck {
    available: bool,
    path: Option<String>,
    version: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FfmpegDiagnostics {
    ffmpeg: BinaryCheck,
    ffprobe: BinaryCheck,
    nvenc_encoder_listed: bool,
    nvenc_message: String,
}

fn find_binary(name: &str, version_args: &[&str]) -> BinaryCheck {
    let result = Command::new("where.exe")
        .arg(name)
        .output();

    let output = match result {
        Ok(output) if output.status.success() => output,
        _ => {
            return BinaryCheck {
                available: false,
                path: None,
                version: None,
            };
        }
    };

    let paths = String::from_utf8_lossy(&output.stdout);
    let path = match paths.lines().next() {
        Some(path) if !path.trim().is_empty() => path.trim().to_string(),
        _ => {
            return BinaryCheck {
                available: false,
                path: None,
                version: None,
            };
        }
    };

    let version_output = Command::new(&path)
        .args(version_args)
        .output();

    let version = version_output.ok().map(|output| {
        let text = if output.stdout.is_empty() {
            String::from_utf8_lossy(&output.stderr).to_string()
        } else {
            String::from_utf8_lossy(&output.stdout).to_string()
        };

        text.lines()
            .find(|line| !line.trim().is_empty())
            .unwrap_or("Không đọc được phiên bản")
            .trim()
            .to_string()
    });

    BinaryCheck {
        available: true,
        path: Some(path),
        version,
    }
}

#[tauri::command]
fn verify_binary_paths() -> FfmpegDiagnostics {
    let ffmpeg = find_binary("ffmpeg.exe", &["-version"]);
    let ffprobe = find_binary("ffprobe.exe", &["-version"]);

    let nvenc_encoder_listed = if let Some(path) = &ffmpeg.path {
        Command::new(path)
            .args(["-hide_banner", "-encoders"])
            .output()
            .map(|output| {
                let text = format!(
                    "{}{}",
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                );

                text.contains("h264_nvenc")
            })
            .unwrap_or(false)
    } else {
        false
    };

    let nvenc_message = if nvenc_encoder_listed {
        "FFmpeg có liệt kê h264_nvenc. Chưa xác minh GPU render thực tế.".to_string()
    } else {
        "Chưa tìm thấy h264_nvenc trong danh sách encoder.".to_string()
    };

    FfmpegDiagnostics {
        ffmpeg,
        ffprobe,
        nvenc_encoder_listed,
        nvenc_message,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            verify_binary_paths
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
