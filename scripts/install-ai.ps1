$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Python = Get-Command py -ErrorAction SilentlyContinue
if ($Python) {
    & py -3.11 -m venv (Join-Path $ProjectRoot '.venv-ai')
} else {
    $Python = Get-Command python -ErrorAction SilentlyContinue
    if (-not $Python) { throw 'Không tìm thấy Python. Hãy cài Python 3.11 và bật Add Python to PATH.' }
    & python -m venv (Join-Path $ProjectRoot '.venv-ai')
}
$VenvPython = Join-Path $ProjectRoot '.venv-ai\Scripts\python.exe'
& $VenvPython -m pip install --upgrade pip
& $VenvPython -m pip install -r (Join-Path $ProjectRoot 'python\requirements-ai.txt')
Write-Host 'WhisperX đã được cài trong .venv-ai.' -ForegroundColor Green
