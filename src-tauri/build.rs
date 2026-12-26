fn main() {
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        for asset in ["unity/lt.exe", "renpy/lt.exe", "manifest.json", "minisbd/en.onnx",
            "unreal-59/version.txt", "unreal-59/ue4ss/UE4SS.dll", "unreal/version.txt", "unreal-legacy/version.txt", "unreal-legacy/ue4ss/UE4SS.dll",
            "unreal/dwmapi.dll", "unreal/ue4ss/UE4SS.dll",
            "unreal/ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua"] {
            assert!(std::path::Path::new("resources/runtimes").join(asset).is_file(),
                "Motor integrado ausente: {asset}. Execute npm run runtimes antes do build de distribuição.");
        }
    }
    tauri_build::build()
}
