param([switch]$Distribution)
$ErrorActionPreference = "Stop"
$app = Split-Path $PSScriptRoot -Parent
$python = Join-Path $app ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    & py -3.12 -m venv (Join-Path $app ".venv")
    if ($LASTEXITCODE -ne 0) { throw "Python 3.12 é necessário somente na máquina de build." }
}
& $python -m pip install -r (Join-Path $PSScriptRoot "runtime-requirements.txt")
if ($LASTEXITCODE -ne 0) { throw "Falha ao preparar dependências de build." }
if ($Distribution) {
    & $python (Join-Path $PSScriptRoot "native_packages.py") prepare
    if ($LASTEXITCODE -ne 0) { throw "Falha ao preparar pacotes de distribuicao." }
    return
}
& $python (Join-Path $PSScriptRoot "build-runtimes.py")
if ($LASTEXITCODE -ne 0) { throw "Falha ao empacotar os motores integrados." }
& $python (Join-Path $PSScriptRoot "stage-unreal-observer.py")
if ($LASTEXITCODE -ne 0) { throw "Falha ao empacotar o observador Unreal." }
