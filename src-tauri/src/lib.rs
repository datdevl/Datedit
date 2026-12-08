
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::UNIX_EPOCH;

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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VideoProbeMetadata {
    file_name: String,
    file_size_bytes: u64,
    format: String,
    mime_type: String,
    duration_sec: Option<f64>,
    width: Option<u32>,
    height: Option<u32>,
    resolution: Option<String>,
    fps: Option<f64>,
    fps_source: String,
    browser_playable: bool,
    stored_in_indexed_db: bool,
    windows_path: String,
    last_modified: u128,
}

fn find_binary(name: &str, version_args: &[&str]) -> BinaryCheck {
    let result = Command::new("where.exe").arg(name).output();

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

    let version_output = Command::new(&path).args(version_args).output();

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

fn parse_frame_rate(value: &Value) -> Option<f64> {
    let text = value.as_str()?;

    if let Some((numerator, denominator)) = text.split_once('/') {
        let numerator: f64 = numerator.parse().ok()?;
        let denominator: f64 = denominator.parse().ok()?;

        if denominator == 0.0 {
            return None;
        }

        let fps = numerator / denominator;

        if fps.is_finite() && fps > 0.0 {
            return Some(fps);
        }

        return None;
    }

    let fps: f64 = text.parse().ok()?;

    if fps.is_finite() && fps > 0.0 {
        Some(fps)
    } else {
        None
    }
}

fn detect_format(extension: &str) -> (&'static str, &'static str) {
    match extension.to_lowercase().as_str() {
        "mp4" => ("MP4", "video/mp4"),
        "mov" => ("MOV", "video/quicktime"),
        "mkv" => ("MKV", "video/x-matroska"),
        "avi" => ("AVI", "video/x-msvideo"),
        "webm" => ("WEBM", "video/webm"),
        _ => ("KHÁC", "application/octet-stream"),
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

#[tauri::command]
fn probe_video_path(path: String) -> Result<VideoProbeMetadata, String> {
    let video_path = Path::new(&path);

    if !video_path.is_file() {
        return Err("Không tìm thấy tệp video hoặc đường dẫn không hợp lệ.".to_string());
    }

    let file_metadata = fs::metadata(video_path)
        .map_err(|error| format!("Không đọc được thông tin tệp: {error}"))?;

    let file_name = video_path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("video")
        .to_string();

    let extension = video_path
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("");

    let (format, mime_type) = detect_format(extension);

    let last_modified = file_metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis())
        .unwrap_or(0);

    let ffprobe = find_binary("ffprobe.exe", &["-version"]);
    let ffprobe_path = ffprobe
        .path
        .ok_or_else(|| "Không tìm thấy ffprobe.exe trong Windows PATH.".to_string())?;

    let output = Command::new(&ffprobe_path)
        .args([
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type,width,height,avg_frame_rate,r_frame_rate",
            "-of",
            "json",
        ])
        .arg(video_path)
        .output()
        .map_err(|error| format!("Không thể chạy FFprobe: {error}"))?;

    if !output.status.success() {
        let error_text = String::from_utf8_lossy(&output.stderr);
        return Err(format!("FFprobe báo lỗi: {}", error_text.trim()));
    }

    let parsed: Value = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("Không đọc được kết quả FFprobe: {error}"))?;

    let format_info = parsed.get("format");
    let duration_sec = format_info
        .and_then(|info| info.get("duration"))
        .and_then(|value| value.as_str())
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value > 0.0);

    let video_stream = parsed
        .get("streams")
        .and_then(Value::as_array)
        .and_then(|streams| {
            streams.iter().find(|stream| {
                stream.get("codec_type").and_then(Value::as_str) == Some("video")
            })
        });

    let width = video_stream
        .and_then(|stream| stream.get("width"))
        .and_then(Value::as_u64)
        .map(|value| value as u32);

    let height = video_stream
        .and_then(|stream| stream.get("height"))
        .and_then(Value::as_u64)
        .map(|value| value as u32);

    let resolution = match (width, height) {
        (Some(w), Some(h)) => Some(format!("{w}x{h}")),
        _ => None,
    };

    let fps_value = video_stream.and_then(|stream| {
        stream
            .get("avg_frame_rate")
            .and_then(parse_frame_rate)
            .or_else(|| {
                stream
                    .get("r_frame_rate")
                    .and_then(parse_frame_rate)
            })
    });

    Ok(VideoProbeMetadata {
        file_name,
        file_size_bytes: file_metadata.len(),
        format: format.to_string(),
        mime_type: mime_type.to_string(),
        duration_sec,
        width,
        height,
        resolution,
        fps: fps_value,
        fps_source: if fps_value.is_some() {
            "detected".to_string()
        } else {
            "unavailable".to_string()
        },
        // Chưa bật cơ chế phát video từ đường dẫn native ở milestone này.
        browser_playable: false,
        stored_in_indexed_db: false,
        windows_path: path,
        last_modified,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            verify_binary_paths,
            probe_video_path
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
