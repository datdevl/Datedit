
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::UNIX_EPOCH;
use tauri::Manager;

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





fn install_whisperx_runtime(app: tauri::AppHandle) -> Result<String, String> {
    let app_data = app.path().app_data_dir()
        .map_err(|error| format!("Không truy cập được thư mục dữ liệu Datedit: {error}"))?;
    fs::create_dir_all(&app_data)
        .map_err(|error| format!("Không tạo được thư mục dữ liệu: {error}"))?;
    let venv_dir = app_data.join(".venv-ai");
    let venv_python = venv_dir.join("Scripts").join("python.exe");

    if !venv_python.is_file() {
        let launcher_result = Command::new("py")
            .args(["-3.11", "-m", "venv"])
            .arg(&venv_dir)
            .output();
        let create = match launcher_result {
            Ok(output) if output.status.success() => output,
            _ => Command::new("python")
                .args(["-m", "venv"])
                .arg(&venv_dir)
                .output()
                .map_err(|error| format!("Không khởi chạy được Python để tạo môi trường AI: {error}"))?,
        };
        if !create.status.success() {
            let detail = String::from_utf8_lossy(&create.stderr);
            return Err(format!("Không tạo được môi trường Python. Hãy cài Python 3.11 và bật Add Python to PATH. {}", detail.trim()));
        }
    }

    let bundled_requirements = app.path().resource_dir()
        .ok()
        .map(|dir| dir.join("requirements-ai.txt"))
        .filter(|path| path.is_file());
    let source_requirements = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../python/requirements-ai.txt");
    let requirements = bundled_requirements.unwrap_or(source_requirements);
    if !requirements.is_file() {
        return Err(format!("Không tìm thấy requirements WhisperX: {}", requirements.display()));
    }

    let pip_upgrade = Command::new(&venv_python)
        .args(["-m", "pip", "install", "--upgrade", "pip"])
        .output()
        .map_err(|error| format!("Không chạy được pip: {error}"))?;
    if !pip_upgrade.status.success() {
        let detail = String::from_utf8_lossy(&pip_upgrade.stderr);
        return Err(format!("Không cập nhật được pip: {}", detail.trim()));
    }

    let install = Command::new(&venv_python)
        .args(["-m", "pip", "install", "-r"])
        .arg(&requirements)
        .output()
        .map_err(|error| format!("Không chạy được pip cài WhisperX: {error}"))?;
    if !install.status.success() {
        let detail = String::from_utf8_lossy(&install.stderr);
        let summary = detail.lines().rev().take(12).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\\n");
        return Err(format!("Cài WhisperX thất bại. Kiểm tra kết nối mạng và Python 3.11.\\n{summary}"));
    }
    Ok(format!("WhisperX đã được cài trong môi trường riêng: {}", venv_dir.display()))
}

#[tauri::command]
async fn install_whisperx(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || install_whisperx_runtime(app))
        .await
        .map_err(|error| format!("Tiến trình cài WhisperX bị gián đoạn: {error}"))?
}

fn render_preview_proxy(app: tauri::AppHandle, input_path: String, project_id: String) -> Result<String, String> {
    if !Path::new(&input_path).is_file() {
        return Err("Không tìm thấy video nguồn để tạo preview.".into());
    }
    let ffmpeg = find_binary("ffmpeg.exe", &["-version"])
        .path
        .ok_or("Không tìm thấy ffmpeg.exe trong Windows PATH.")?;
    let app_data = app.path().app_data_dir()
        .map_err(|error| format!("Không truy cập được thư mục dữ liệu Datedit: {error}"))?;
    let preview_dir = app_data.join("preview");
    fs::create_dir_all(&preview_dir)
        .map_err(|error| format!("Không tạo được thư mục preview: {error}"))?;

    let safe_id: String = project_id.chars()
        .map(|ch| if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' { ch } else { '_' })
        .collect();
    if safe_id.is_empty() {
        return Err("Mã dự án không hợp lệ để tạo preview.".into());
    }
    let output_path = preview_dir.join(format!("{safe_id}.mp4"));
    let output = Command::new(ffmpeg)
        .args([
            "-hide_banner", "-y", "-i", &input_path,
            "-map", "0:v:0", "-map", "0:a?",
            "-vf", "scale='min(1280,iw)':-2:force_original_aspect_ratio=decrease",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30",
            "-c:a", "aac", "-b:a", "96k",
            "-movflags", "+faststart",
        ])
        .arg(&output_path)
        .output()
        .map_err(|error| format!("Không khởi chạy được FFmpeg tạo preview: {error}"))?;

    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr);
        let last_line = detail.lines().rev().find(|line| !line.trim().is_empty())
            .unwrap_or("FFmpeg không cung cấp chi tiết lỗi.");
        return Err(format!("Tạo preview thất bại: {last_line}"));
    }
    let metadata = fs::metadata(&output_path)
        .map_err(|error| format!("Không đọc được tệp preview: {error}"))?;
    if metadata.len() == 0 {
        return Err("FFmpeg tạo preview rỗng.".into());
    }
    Ok(output_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn create_preview_proxy(
    app: tauri::AppHandle,
    input_path: String,
    project_id: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        render_preview_proxy(app, input_path, project_id)
    })
    .await
    .map_err(|error| format!("Tiến trình tạo preview bị gián đoạn: {error}"))?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiAnalysisRequest {
    input_path: String,
    model: String,
    language: String,
    compute_device: String,
}

fn run_ai_analysis(app: tauri::AppHandle, request: AiAnalysisRequest) -> Result<Value, String> {
    if !Path::new(&request.input_path).is_file() {
        return Err("Không tìm thấy video nguồn để phân tích AI.".into());
    }
    if !["small", "medium", "large-v3"].contains(&request.model.as_str()) {
        return Err("Mô hình WhisperX không hợp lệ.".into());
    }
    if !["vi", "en"].contains(&request.language.as_str()) {
        return Err("Ngôn ngữ phân tích chỉ hỗ trợ tiếng Việt hoặc tiếng Anh.".into());
    }
    if !["auto", "cuda-gpu", "cpu"].contains(&request.compute_device.as_str()) {
        return Err("Thiết bị AI không hợp lệ.".into());
    }

    let bundled_worker = app.path().resource_dir()
        .ok()
        .map(|dir| dir.join("ai_worker.py"))
        .filter(|path| path.is_file());
    let source_worker = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../python/ai_worker.py");
    let worker = bundled_worker
        .filter(|path| path.is_file())
        .unwrap_or(source_worker);
    if !worker.is_file() {
        return Err(format!("Không tìm thấy WhisperX worker: {}", worker.display()));
    }

    let app_data_python = app.path().app_data_dir()
        .ok()
        .map(|dir| dir.join(".venv-ai").join("Scripts").join("python.exe"))
        .filter(|path| path.is_file());
    let development_python = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../.venv-ai/Scripts/python.exe");
    let selected_python = app_data_python
        .or_else(|| development_python.is_file().then_some(development_python));
    let mut command = if let Some(python) = selected_python {
        Command::new(python)
    } else {
        Command::new("python")
    };
    command
        .arg(&worker)
        .arg("--input").arg(&request.input_path)
        .arg("--model").arg(&request.model)
        .arg("--language").arg(&request.language)
        .arg("--device").arg(&request.compute_device);

    let output = command.output().or_else(|first_error| {
        Command::new("py")
            .args(["-3.11"])
            .arg(&worker)
            .arg("--input").arg(&request.input_path)
            .arg("--model").arg(&request.model)
            .arg("--language").arg(&request.language)
            .arg("--device").arg(&request.compute_device)
            .output()
            .map_err(|_| first_error)
    }).map_err(|error| format!("Không khởi chạy được Python 3.11: {error}"))?;

    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if detail.is_empty() {
            "WhisperX kết thúc với lỗi nhưng không trả về chi tiết.".into()
        } else {
            detail
        });
    }

    serde_json::from_slice::<Value>(&output.stdout)
        .map_err(|error| format!("Không đọc được kết quả WhisperX: {error}"))
}

#[tauri::command]
async fn analyze_video_audio(
    app: tauri::AppHandle,
    request: AiAnalysisRequest,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || run_ai_analysis(app, request))
        .await
        .map_err(|error| format!("Tiến trình AI bị gián đoạn: {error}"))?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportSegment { source_in_sec: f64, duration_sec: f64, start_sec: f64 }

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportAudioSegment {
    source_in_sec: f64,
    duration_sec: f64,
    start_sec: f64,
    volume: f64,
    muted: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportCaption {
    start_sec: f64,
    end_sec: f64,
    text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportTimelineRequest {
    input_path: String,
    output_directory: String,
    file_name: String,
    format: String,
    resolution: String,
    fps: u32,
    quality: String,
    hardware_encoder: String,
    segments: Vec<ExportSegment>,
    #[serde(default)]
    audio_segments: Vec<ExportAudioSegment>,
    #[serde(default)]
    burn_captions: bool,
    #[serde(default)]
    captions: Vec<ExportCaption>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportTimelineResult {
    output_path: String,
    file_size_bytes: u64,
    encoder_used: String,
    warning: Option<String>,
}

fn srt_timestamp(seconds: f64) -> String {
    let total_ms = (seconds.max(0.0) * 1000.0).round() as u64;
    let hours = total_ms / 3_600_000;
    let minutes = (total_ms % 3_600_000) / 60_000;
    let secs = (total_ms % 60_000) / 1000;
    let millis = total_ms % 1000;
    format!("{hours:02}:{minutes:02}:{secs:02},{millis:03}")
}

fn write_srt(captions: &[ExportCaption], path: &Path) -> Result<(), String> {
    let mut output = String::new();
    let mut index = 1;
    for caption in captions {
        if !caption.start_sec.is_finite()
            || !caption.end_sec.is_finite()
            || caption.start_sec < 0.0
            || caption.end_sec <= caption.start_sec
            || caption.text.trim().is_empty()
        {
            continue;
        }
        let text = caption.text.replace('\r', "").replace('\n', " ");
        output.push_str(&format!(
            "{index}\n{} --> {}\n{}\n\n",
            srt_timestamp(caption.start_sec),
            srt_timestamp(caption.end_sec),
            text
        ));
        index += 1;
    }
    if index == 1 {
        return Err("Không có dòng phụ đề hợp lệ để ghi cứng.".into());
    }
    fs::write(path, output).map_err(|error| format!("Không ghi được tệp phụ đề tạm: {error}"))
}

fn escape_filter_path(path: &Path) -> String {
    path.to_string_lossy()
        .replace('\\', "/")
        .replace(':', "\\:")
        .replace('\'', "\\'")
}

fn ffmpeg_export_args(
    request: &ExportTimelineRequest,
    output_path: &Path,
    has_audio: bool,
    audio_segments: &[ExportAudioSegment],
    encoder: &str,
    subtitle_path: Option<&Path>,
) -> Result<Vec<String>, String> {
    let (w, h) = request.resolution.split_once('x').ok_or("Độ phân giải không hợp lệ.")?;
    let width: u32 = w.parse().map_err(|_| "Chiều rộng không hợp lệ.")?;
    let height: u32 = h.parse().map_err(|_| "Chiều cao không hợp lệ.")?;
    if width < 16 || height < 16 || width > 7680 || height > 4320 {
        return Err("Độ phân giải nằm ngoài giới hạn hỗ trợ.".into());
    }

    let mut segments: Vec<&ExportSegment> = request.segments.iter().collect();
    segments.sort_by(|a, b| a.start_sec.partial_cmp(&b.start_sec).unwrap_or(std::cmp::Ordering::Equal));
    for segment in &segments {
        if !segment.source_in_sec.is_finite()
            || !segment.duration_sec.is_finite()
            || !segment.start_sec.is_finite()
            || segment.source_in_sec < 0.0
            || segment.duration_sec <= 0.0
            || segment.start_sec < 0.0
        {
            return Err("Timeline có đoạn video với thời gian không hợp lệ.".into());
        }
    }
    let total_duration = segments.iter()
        .map(|segment| segment.start_sec + segment.duration_sec)
        .fold(0.0_f64, f64::max);
    if total_duration <= 0.0 {
        return Err("Tổng thời lượng Timeline không hợp lệ.".into());
    }

    let mut graph = Vec::new();
    graph.push(format!(
        "color=c=black:s={}x{}:r={}:d={:.3}[vbase0]",
        width, height, request.fps, total_duration
    ));
    let mut current_video = "vbase0".to_string();
    for (index, segment) in segments.iter().enumerate() {
        graph.push(format!(
            "[0:v:0]trim=start={:.3}:duration={:.3},setpts=PTS-STARTPTS,scale={}:{}:force_original_aspect_ratio=decrease,pad={}:{}:(ow-iw)/2:(oh-ih)/2,fps={},setpts=PTS-STARTPTS+{:.6}/TB[vclip{}]",
            segment.source_in_sec, segment.duration_sec,
            width, height, width, height, request.fps,
            segment.start_sec, index
        ));
        graph.push(format!(
            "[{}][vclip{}]overlay=eof_action=pass:shortest=0:repeatlast=0[vbase{}]",
            current_video, index, index + 1
        ));
        current_video = format!("vbase{}", index + 1);
    }

    if let Some(subtitle) = subtitle_path {
        let escaped = escape_filter_path(subtitle);
        graph.push(format!(
            "[{}]subtitles=filename='{}':force_style='FontName=Arial,FontSize=22,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=2',format=yuv420p[vout]",
            current_video, escaped
        ));
    } else {
        graph.push(format!("[{}]format=yuv420p[vout]", current_video));
    }

    let mut audio_output = None;
    let active_audio: Vec<&ExportAudioSegment> = audio_segments.iter().filter(|segment| !segment.muted).collect();
    if has_audio && !active_audio.is_empty() {
        graph.push(format!(
            "anullsrc=r=48000:cl=stereo:d={:.3}[abase0]",
            total_duration
        ));
        let mut current_audio = "abase0".to_string();
        for (index, segment) in active_audio.iter().enumerate() {
            if !segment.source_in_sec.is_finite()
                || !segment.duration_sec.is_finite()
                || !segment.start_sec.is_finite()
                || !segment.volume.is_finite()
                || segment.source_in_sec < 0.0
                || segment.duration_sec <= 0.0
                || segment.start_sec < 0.0
                || !(0.0..=200.0).contains(&segment.volume)
            {
                return Err("Timeline có đoạn âm thanh với thông số không hợp lệ.".into());
            }
            graph.push(format!(
                "[0:a:0]atrim=start={:.3}:duration={:.3},asetpts=PTS-STARTPTS+{:.6}/TB,volume={:.3},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[aclip{}]",
                segment.source_in_sec, segment.duration_sec, segment.start_sec,
                segment.volume / 100.0, index
            ));
            graph.push(format!(
                "[{}][aclip{}]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[abase{}]",
                current_audio, index, index + 1
            ));
            current_audio = format!("abase{}", index + 1);
        }
        audio_output = Some(current_audio);
    }

    let crf = match request.quality.as_str() {
        "draft" => "26",
        "balanced" => "21",
        "high" => "18",
        "master" => "14",
        _ => return Err("Mức chất lượng xuất không hợp lệ.".into()),
    };
    let mut args = vec![
        "-hide_banner".into(), "-y".into(), "-i".into(), request.input_path.clone(),
        "-filter_complex".into(), graph.join(";"),
        "-map".into(), "[vout]".into(),
    ];
    if let Some(audio) = audio_output {
        args.extend(["-map".into(), format!("[{audio}]"), "-c:a".into(), "aac".into(), "-b:a".into(), "192k".into()]);
    } else {
        args.push("-an".into());
    }
    if encoder == "nvenc" {
        args.extend(["-c:v".into(), "h264_nvenc".into(), "-preset".into(), "p5".into(), "-cq".into(), crf.into(), "-b:v".into(), "0".into()]);
    } else {
        args.extend(["-c:v".into(), "libx264".into(), "-preset".into(), "medium".into(), "-crf".into(), crf.into()]);
    }
    args.extend(["-pix_fmt".into(), "yuv420p".into(), "-t".into(), format!("{:.3}", total_duration)]);
    if request.format == "mp4" || request.format == "mov" {
        args.extend(["-movflags".into(), "+faststart".into()]);
    }
    args.push(output_path.to_string_lossy().to_string());
    Ok(args)
}

#[tauri::command]
async fn export_timeline(request: ExportTimelineRequest) -> Result<ExportTimelineResult, String> {
    if !Path::new(&request.input_path).is_file() { return Err("Không tìm thấy video nguồn. Hãy gắn lại video trong dự án.".into()); }
    if request.segments.is_empty() { return Err("Timeline chưa có clip video để xuất.".into()); }
    if ![24, 30, 60].contains(&request.fps) { return Err("FPS chỉ hỗ trợ 24, 30 hoặc 60.".into()); }
    if !["mp4", "mov", "mkv"].contains(&request.format.as_str()) { return Err("Định dạng chỉ hỗ trợ MP4, MOV hoặc MKV.".into()); }

    let ffmpeg = find_binary("ffmpeg.exe", &["-version"]).path.ok_or("Không tìm thấy ffmpeg.exe trong Windows PATH.")?;
    let ffprobe = find_binary("ffprobe.exe", &["-version"]).path.ok_or("Không tìm thấy ffprobe.exe trong Windows PATH.")?;
    let probe = Command::new(ffprobe).args(["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0"]).arg(&request.input_path).output().map_err(|e| format!("Không chạy được FFprobe: {e}"))?;
    let source_has_audio = probe.status.success() && !String::from_utf8_lossy(&probe.stdout).trim().is_empty();
    let has_audio = source_has_audio && request.audio_segments.iter().any(|segment| !segment.muted);

    let output_dir = Path::new(&request.output_directory);
    fs::create_dir_all(output_dir).map_err(|e| format!("Không tạo được thư mục xuất: {e}"))?;
    if !output_dir.is_dir() { return Err("Đường dẫn xuất không phải thư mục.".into()); }
    let stem = Path::new(&request.file_name).file_stem().and_then(|s| s.to_str()).unwrap_or("datedit-export");
    let clean: String = stem.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    let clean = clean.trim_matches('_');
    let safe_stem = if clean.is_empty() { "datedit-export" } else { clean };
    let output_path = output_dir.join(format!("{}.{}", safe_stem, request.format));

    let subtitle_path = if request.burn_captions && !request.captions.is_empty() {
        let stamp = UNIX_EPOCH.elapsed().unwrap_or_default().as_millis();
        let path = std::env::temp_dir().join(format!("datedit-captions-{stamp}.srt"));
        write_srt(&request.captions, &path)?;
        Some(path)
    } else {
        None
    };

    let requested = if request.hardware_encoder == "nvenc" { "nvenc" } else { "x264" };
    let args = ffmpeg_export_args(&request, &output_path, has_audio, &request.audio_segments, requested, subtitle_path.as_deref())?;
    let mut output = Command::new(&ffmpeg).args(&args).output().map_err(|e| format!("Không khởi chạy được FFmpeg: {e}"))?;
    let mut encoder_used = requested.to_string();
    let mut warning = if request.burn_captions && request.captions.is_empty() {
        Some("Bạn đã bật ghi cứng phụ đề nhưng dự án chưa có dòng phụ đề.".to_string())
    } else {
        None
    };
    if !output.status.success() && requested == "nvenc" {
        let fallback = ffmpeg_export_args(&request, &output_path, has_audio, &request.audio_segments, "x264", subtitle_path.as_deref())?;
        output = Command::new(&ffmpeg).args(&fallback).output().map_err(|e| format!("Không khởi chạy được FFmpeg dự phòng: {e}"))?;
        encoder_used = "x264".into();
        warning = Some("NVENC không render được; Datedit đã tự chuyển sang CPU libx264.".into());
    }
    if !output.status.success() {
        if let Some(path) = &subtitle_path { let _ = fs::remove_file(path); }
        let stderr = String::from_utf8_lossy(&output.stderr);
        let detail = stderr.lines().rev().find(|line| !line.trim().is_empty()).unwrap_or("FFmpeg không cung cấp chi tiết lỗi.");
        return Err(format!("FFmpeg xuất video thất bại: {}", detail));
    }
    if let Some(path) = &subtitle_path { let _ = fs::remove_file(path); }
    let metadata = fs::metadata(&output_path).map_err(|e| format!("Không đọc được tệp đầu ra: {e}"))?;
    if metadata.len() == 0 { return Err("FFmpeg hoàn tất nhưng tệp đầu ra rỗng.".into()); }
    Ok(ExportTimelineResult { output_path: output_path.to_string_lossy().to_string(), file_size_bytes: metadata.len(), encoder_used, warning })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            verify_binary_paths,
            probe_video_path,
            export_timeline,
            analyze_video_audio,
            create_preview_proxy,
            install_whisperx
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
