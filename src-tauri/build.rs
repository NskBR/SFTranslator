fn main() {
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        println!("cargo:rerun-if-changed=../release/native/native.json");
        println!("cargo:rerun-if-changed=../scripts/native_packages.py");
        let status = std::process::Command::new("../.venv/Scripts/python.exe")
            .args(["../scripts/native_packages.py", "verify"])
            .status()
            .expect("Execute npm run release para preparar os componentes nativos.");
        assert!(status.success(), "Pacotes nativos ausentes ou inválidos.");
    }
    tauri_build::build()
}
