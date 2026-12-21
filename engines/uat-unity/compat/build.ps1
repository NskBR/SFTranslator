# Rebuild from the official XUnity 5.6.1 IL2CPP and BepInEx 794 x64 archives.
# Source: https://github.com/bbepis/XUnity.AutoTranslator/tree/v5.6.1
param([Parameter(Mandatory)] [string] $XUnityZip, [Parameter(Mandatory)] [string] $BepInExZip)
$ErrorActionPreference = "Stop"
function Read-ArchiveLibrary($path, $hash, $name) {
    if ((Get-FileHash -LiteralPath $path).Hash -ne $hash) { throw "Unexpected archive: $path" }
    $archive = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        $bytes = [IO.MemoryStream]::new()
        $archive.GetEntry($name).Open().CopyTo($bytes)
        $bytes.Position = 0
        return $bytes
    } finally { $archive.Dispose() }
}
$cecil = Read-ArchiveLibrary $BepInExZip '0db23e255f957d8c8e1eb5fa4c3a02487b14b9440eb2864abf30e9ec76ca1f60' 'BepInEx/core/Mono.Cecil.dll'
[Reflection.Assembly]::Load($cecil.ToArray()) | Out-Null
$inputDll = Read-ArchiveLibrary $XUnityZip '9d6b26e9d4957459bdb64b6d4852edb39cd5e8d31c28e0a157cefd6510ada811' 'BepInEx/plugins/XUnity.AutoTranslator/XUnity.AutoTranslator.Plugin.Core.dll'
$assembly = [Mono.Cecil.AssemblyDefinition]::ReadAssembly($inputDll)
$type = $assembly.MainModule.GetType('XUnity.AutoTranslator.Plugin.Core.AutoTranslationPlugin')
$method = $type.Methods | Where-Object Name -eq EnableSceneLoadScan
if ($method.ReturnType.FullName -ne 'System.Void' -or !($method.Body.Instructions | Where-Object { $_.Operand.Name -eq 'RegisterSceneLoadCallback' })) { throw 'Unexpected XUnity scene registration' }
# Equivalent to an empty EnableSceneLoadScan() in AutoTranslationPlugin.cs.
$method.Body = [Mono.Cecil.Cil.MethodBody]::new($method)
$method.Body.GetILProcessor().Emit([Mono.Cecil.Cil.OpCodes]::Ret)
$options = [Mono.Cecil.WriterParameters]::new()
$options.DeterministicMvid = $true
$assembly.Write((Join-Path $PSScriptRoot 'XUnity.NoSceneScan.dll'), $options)
$assembly.Dispose()
