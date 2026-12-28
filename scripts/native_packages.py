"""Stage only application-owned native components for a Windows x64 release."""
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
PACKS = {
    "argos": ("unity",),
    "renpy": ("renpy",),
    "minisbd": ("minisbd",),
    "ue4ss": ("unreal", "unreal-59", "unreal-legacy"),
}
REQUIRED = (
    "unity/lt.exe", "renpy/lt.exe", "minisbd/en.onnx",
    "renpy/game/uat_hook.rpy", "renpy/uat/uat_hook.py",
    *(f"{folder}/{name}" for folder in PACKS["ue4ss"] for name in
      ("version.txt", "dwmapi.dll", "ue4ss/UE4SS.dll", "ue4ss/Mods/SFTranslatorObserver/Scripts/main.lua")),
)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def tree_digest(entries):
    data = hashlib.sha256()
    for name, sha in sorted(entries):
        data.update((sha + " " + name + "\n").encode("utf-8"))
    return data.hexdigest()


def required(key):
    return {name for name in REQUIRED if name.split("/")[0] in PACKS[key]}


def stage(source, out, version, only=None):
    selected = {only: PACKS[only]} if only else PACKS
    for name in sorted(set().union(*(required(k) for k in selected))):
        if not (source / name).is_file():
            raise ValueError(f"Missing runtime component: {name}")
    out.mkdir(parents=True, exist_ok=True)
    catalog = {"version": version, "packages": {}}
    for key, folders in selected.items():
        tmp = out / (key + ".tmp")
        entries = []
        count = size = 0
        with ZipFile(tmp, "w") as archive:
            for folder in folders:
                for path in sorted((source / folder).rglob("*")):
                    if path.is_symlink() or not path.resolve().is_relative_to(source.resolve()):
                        raise ValueError(f"Unexpected link: {path}")
                    if not path.is_file():
                        continue
                    name = path.relative_to(source).as_posix()
                    item = ZipInfo(name)  # Fixed timestamps for reusable downloads.
                    item.compress_type = ZIP_DEFLATED
                    item.create_system = 0
                    with path.open("rb") as src, archive.open(item, "w") as dst:
                        checksum = hashlib.sha256()
                        while block := src.read(1024 * 1024):
                            checksum.update(block)
                            dst.write(block)
                        entries.append((name, checksum.hexdigest()))
                    count += 1
                    size += item.file_size
        sha = digest(tmp)
        catalog["packages"][key] = dict(sha256=sha, tree=tree_digest(entries), size=tmp.stat().st_size, unpacked=size, files=count)
        tmp.replace(out / (sha + ".zip"))
    manifest = out / "native.json"
    manifest.with_suffix(".tmp").write_text(json.dumps(catalog, indent=2), encoding="utf-8")
    manifest.with_suffix(".tmp").replace(manifest)
    return catalog


def verify(out, version, only=None):
    data = json.loads((out / "native.json").read_text(encoding="utf-8"))
    if data["version"] != version or set(data["packages"]) != ({only} if only else set(PACKS)):
        raise ValueError("Native catalog does not match this version")
    for key, item in data["packages"].items():
        sha = item["sha256"]
        if not re.fullmatch("[a-f0-9]{64}", sha):
            raise ValueError("Invalid digest")
        path = out / (sha + ".zip")
        if path.stat().st_size != item["size"] or digest(path) != sha:
            raise ValueError(f"Corrupt package: {key}")
        with ZipFile(path) as archive:
            files = archive.infolist()
            if not required(key).issubset(archive.namelist()) or len(set(archive.namelist())) != len(files):
                raise ValueError(f"Missing or duplicate runtime files: {key}")
            entries = []
            for file in files:
                with archive.open(file) as stream:
                    entries.append((file.filename, hashlib.file_digest(stream, "sha256").hexdigest()))
            if tree_digest(entries) != item["tree"]:
                raise ValueError(f"Invalid file digest: {key}")
            if (not 0 < item["size"] <= 512 * 1024**2 or not 0 < item["unpacked"] <= 2 * 1024**3
                    or not 0 < len(files) == item["files"] <= 50000
                    or sum(f.file_size for f in files) != item["unpacked"]
                    or any(f.filename.split("/")[0] not in PACKS[key] for f in files)):
                raise ValueError(f"Unexpected package layout: {key}")
        print(key, item["size"], sha)


def sync_catalog(out, embedded, *, prepare=False):
    """Only promote verified distribution metadata, never local test fixtures."""
    manifest = out / "native.json"
    if prepare:
        tmp = embedded.with_suffix(".json.tmp")
        tmp.write_bytes(manifest.read_bytes())
        tmp.replace(embedded)
    if json.loads(embedded.read_bytes()) != json.loads(manifest.read_bytes()):
        raise ValueError("Native packages differ from src-tauri/native.json. Run prepare before release.")


if __name__ == "__main__":
    current = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    if sys.argv[1:2] in (["component"], ["check-component"]):
        command, key, version, *args = sys.argv[1:]
        if key not in PACKS or not re.fullmatch(r"\d+\.\d+\.\d+", version):
            raise SystemExit("Invalid component or version")
        target = ROOT / "release/components" / key
        if command == "component":
            source, = args
            stage(Path(source), target, version, key)
        verify(target, version, key)
        raise SystemExit(0)
    target = ROOT / "release/native"
    if sys.argv[1:] == ["prepare"]:
        # Never publish stale binaries or user files from the development tree.
        with tempfile.TemporaryDirectory(dir=ROOT / "src-tauri", prefix="native-") as tmp:
            for script in ("build-runtimes.py", "stage-unreal-observer.py"):
                subprocess.run([sys.executable, str(ROOT / "scripts" / script)], check=True,
                               env={**os.environ, "SFT_NATIVE_STAGE": tmp}, cwd=ROOT)
            stage(Path(tmp), target, current)
    elif sys.argv[1:] == ["stage"]:
        stage(ROOT / "src-tauri/resources/runtimes", target, current)
    elif sys.argv[1:] != ["verify"]:
        raise SystemExit("Use prepare, stage or verify")
    verify(target, current)
    if sys.argv[1:] != ["stage"]:
        sync_catalog(target, ROOT / "src-tauri/native.json", prepare=sys.argv[1:] == ["prepare"])
