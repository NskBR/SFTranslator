$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$previousTarget = $env:CARGO_TARGET_DIR
Push-Location $projectRoot
try {
    $env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'SFTranslator\build-target'
    $runtimeRoot = Join-Path $projectRoot 'src-tauri\resources\runtimes'
    $requiredRuntimes = @('manifest.json', 'unity/lt.exe', 'renpy/lt.exe', 'minisbd/en.onnx', 'unreal-59/version.txt', 'unreal/version.txt', 'unreal-legacy/version.txt', 'unreal/dwmapi.dll', 'unreal/ue4ss/UE4SS.dll', 'unreal/ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua')
    $missingRuntimes = @($requiredRuntimes | Where-Object { -not (Test-Path -LiteralPath (Join-Path $runtimeRoot $_) -PathType Leaf) })
    if ($missingRuntimes.Count -gt 0) {
        Write-Host 'Preparando os motores integrados antes de abrir o aplicativo...'
        & (Join-Path $PSScriptRoot 'prepare-runtimes.ps1')
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar os motores. O aplicativo nao sera aberto incompleto.' }
        foreach ($asset in $requiredRuntimes) {
            if (-not (Test-Path -LiteralPath (Join-Path $runtimeRoot $asset) -PathType Leaf)) { throw "Motor integrado ausente depois da preparacao: $asset" }
        }
    }
    & bun run tauri dev
    if ($LASTEXITCODE -ne 0) { throw "O modo de desenvolvimento terminou com codigo $LASTEXITCODE." }
} finally {
    $env:CARGO_TARGET_DIR = $previousTarget
    Pop-Location
}
