"""Stage the pinned UE4SS observer for development or native distribution."""

from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile
import json
import os


ROOT = Path(__file__).resolve().parents[1]
DEST = Path(os.environ.get("SFT_NATIVE_STAGE", ROOT / "src-tauri/resources/runtimes")) / "unreal"
SOURCE = ROOT / "engines/unreal/observer.lua"
ARCHIVE = ROOT / "src-tauri/target/unreal-probe/UE4SS_v3.0.1-1147-g919ffaca.zip"
URL = (
    "https://github.com/UE4SS-RE/RE-UE4SS/releases/download/"
    "experimental/UE4SS_v3.0.1-1147-g919ffaca.zip"
)
SHA256 = "35ca2531964b7d83d6f1bd2bba184d61f74eb39bc6ddcdcbfc128e5dcb80e0ad"


def stage(legacy=False, ue59=False) -> None:
    version = "ue4ss-v3.0.1-1147-g919ffaca" if legacy else "ue4ss-v4.0.0"
    if ue59:
        version = "ue4ss-v4.0.0-83-gbe802251"
        archive_path = ARCHIVE.with_name("UE4SS_v4.0.0-83-gbe802251.zip")
        url = "https://github.com/UE4SS-RE/RE-UE4SS/releases/download/experimental2/" + archive_path.name
        expected = "3bf0f9d3aa128d59888456af60880f57af80cdced4db81698bcb31d5053c36b4"
        dest = DEST.with_name("unreal-59")
    elif legacy:
        archive_path, url, expected = ARCHIVE, URL, SHA256
        dest = DEST.with_name("unreal-legacy")
    else:
        archive_path = ARCHIVE.with_name("UE4SS_v4.0.0.zip")
        url = "https://github.com/UE4SS-RE/RE-UE4SS/releases/download/v4.0.0/" + archive_path.name
        expected = "251ad0d1381a241750e036f5918cbf2b5d7ec58ebc608cb2dd09d459d0c81e45"
        dest = DEST
    if archive_path.is_file() and sha256(archive_path.read_bytes()).hexdigest() == expected:
        payload = archive_path.read_bytes()
    else:
        request = Request(url, headers={"User-Agent": "SFTranslator-build"})
        with urlopen(request, timeout=90) as response:
            payload = response.read()
        if sha256(payload).hexdigest() != expected: raise RuntimeError("UE4SS archive SHA-256 mismatch")
        archive_path.parent.mkdir(parents=True, exist_ok=True)
        archive_path.write_bytes(payload)
    digest = sha256(payload).hexdigest()
    if digest != expected:
        raise RuntimeError(f"UE4SS archive SHA-256 mismatch: {digest}")

    dest.mkdir(parents=True, exist_ok=True)
    with ZipFile(BytesIO(payload)) as archive:
        for member, destination in {
            "dwmapi.dll": "dwmapi.dll",
            "ue4ss/UE4SS.dll": "ue4ss/UE4SS.dll",
            "ue4ss/UE4SS-settings.ini": "ue4ss/UE4SS-settings.ini",
            "ue4ss/LICENSE": "ue4ss/LICENSE",
        }.items():
            path = dest / destination
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(archive.read(member))
    (dest / "version.txt").write_text(version, encoding="ascii")
    observer = dest / "ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua"
    observer.parent.mkdir(parents=True, exist_ok=True)
    observer.write_bytes(SOURCE.read_bytes())
    (dest / "ue4ss/Mods/mods.txt").write_text("SFTranslatorObserver : 1\n", encoding="utf-8")
    (dest / "ue4ss/Mods/mods.json").write_text(json.dumps([
        {"mod_name": "SFTranslatorObserver", "mod_enabled": True}
    ]), encoding="utf-8")
    manifest_path = dest.parent / "manifest.json"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["engines"] = list(dict.fromkeys([*manifest.get("engines", []), "unreal-observer"]))
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    print("UE4SS staged with SHA-256 verified; only SFTranslatorObserver enabled.")


if __name__ == "__main__":
    stage(ue59=True)
    stage(legacy=True)
    stage()
