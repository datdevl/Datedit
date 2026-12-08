$ErrorActionPreference = 'Stop'
$AppData = Join-Path $env:APPDATA 'com.datle.datedit'
$Venv = Join-Path $AppData '.venv-ai'
New-Item -ItemType Directory -Force -Path $AppData | Out-Null

$Launcher = Get-Command py -ErrorAction SilentlyContinue
if ($Launcher) {
    & py -3.11 -m venv $Venv
} else {
    $Python = Get-Command python -ErrorAction SilentlyContinue
    if (-not $Python) { throw 'Không tìm thấy Python. Hãy cài Python 3.11 và bật Add Python to PATH.' }
    & python -m venv $Venv
}
$VenvPython = Join-Path $Venv 'Scripts\python.exe'
& $VenvPython -m pip install --upgrade pip
& $VenvPython -m pip install -r (Join-Path $PSScriptRoot '..\python\requirements-ai.txt')
Write-Host "WhisperX đã được cài tại $Venv." -ForegroundColor Green
