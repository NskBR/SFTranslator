$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$previousTarget = $env:CARGO_TARGET_DIR
Push-Location $projectRoot
try {
    $env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'SFTranslator\build-target'
    & bun run tauri dev
    if ($LASTEXITCODE -ne 0) { throw "O modo de desenvolvimento terminou com codigo $LASTEXITCODE." }
} finally {
    $env:CARGO_TARGET_DIR = $previousTarget
    Pop-Location
}
