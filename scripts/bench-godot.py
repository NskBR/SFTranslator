"""Rendered Windows Godot 4 benchmark using the packaged local Argos server."""
import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import statistics
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
GODOT = ROOT / "engines/godot"
RUNTIME = ROOT / "src-tauri/resources/runtimes"


def measure(engine, script, work):
    cache = work / "cache"
    cache.mkdir()
    (work / "project.godot").write_text("config_version=5")
    shutil.copy(GODOT / "benchmark.gd", work)
    # Count submissions only in the temporary copy, including failed requests.
    code = script.read_text(encoding="utf8")
    marker = "        if request.request("
    if code.count(marker) != 1:
        raise ValueError("Update HTTP instrumentation for this script")
    code = code.replace("extends Node", "extends Node\nvar sent = 0", 1)
    (work / "translator.gd").write_text(code.replace(marker, "        sent += 1\n" + marker), encoding="utf8")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config = dict(source_language="en", target_language="pb", flow_mode="direct", server={"port": port})
    (work / "unity_uat_config.json").write_text(json.dumps(config))
    env = dict(os.environ, UAT_MODELS_DIR=str(Path(os.environ["APPDATA"]) / "com.uat.desktop/models"),
               UAT_STATE_DIR=str(work), SFTRANSLATOR_UNITY_SESSION="1", PYTHONIOENCODING="utf-8",
               UAT_SBD_DIR=str(RUNTIME / "minisbd"), ARGOS_INTRA_THREADS="3")
    hidden = subprocess.STARTUPINFO()
    hidden.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    hidden.wShowWindow = 0
    server = subprocess.Popen([RUNTIME / "unity/lt.exe", "__server__"], cwd=RUNTIME / "unity",
                              env=env, creationflags=subprocess.CREATE_NO_WINDOW, stdout=subprocess.DEVNULL)
    rows = []
    try:
        for _ in range(100):
            if server.poll() is not None:
                raise RuntimeError("Argos exited")
            try:
                with socket.create_connection(("127.0.0.1", port), .2):
                    break
            except OSError:
                time.sleep(.2)
        else:
            raise TimeoutError("Argos")
        for mode in ("new", "disk"):
            if mode == "disk":
                server.terminate()
                server.wait()
            game = dict(os.environ, SFT_GODOT_PORT=str(port), SFT_GODOT_CACHE=cache.as_posix(),
                        SFT_GODOT_FROM="en", SFT_GODOT_TO="pb", MODE=mode)
            run = subprocess.run([engine, "--windowed", "--resolution", "780x420", "--position", "-2400,100",
                                  "--audio-driver", "Dummy", "--rendering-method", "gl_compatibility",
                                  "--max-fps", "60", "--script", "benchmark.gd"], cwd=work, env=game,
                                 startupinfo=hidden, creationflags=subprocess.CREATE_NO_WINDOW,
                                 capture_output=True, encoding="utf8", errors="replace", timeout=70)
            if run.returncode or "SCRIPT ERROR" in run.stderr:
                raise RuntimeError(run.stdout + run.stderr)
            rows.extend(json.loads(line[5:]) for line in run.stdout.splitlines() if line.startswith("DATA "))
        if [row["mode"] for row in rows] != ["new", "ram", "disk"] or len(list(cache.glob("*.txt"))) != 17:
            raise RuntimeError("Incomplete benchmark")
        return rows
    finally:
        if server.poll() is None:
            server.terminate()
            server.wait()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("engine", type=Path)
    parser.add_argument("--script", type=Path, default=GODOT / "translator.gd")
    parser.add_argument("--rounds", type=int, default=3)
    args = parser.parse_args()
    if args.rounds < 1:
        parser.error("Expected at least one round")
    rows = []
    for _ in range(args.rounds):
        with tempfile.TemporaryDirectory(prefix="sft-bench-") as work:
            rows.extend(measure(args.engine.resolve(), args.script, Path(work)))
    if any(row["texts"] != rows[0]["texts"] for row in rows):
        raise RuntimeError("Translation changed across runs")
    for mode in ("new", "ram", "disk"):
        group = [row for row in rows if row["mode"] == mode]
        print(mode, "median ms", statistics.median(ms for row in group for ms in row["times"]),
              "all choices", statistics.median(row["buttons"][1] for row in group))
    print(json.dumps(rows))


if __name__ == "__main__":
    main()
