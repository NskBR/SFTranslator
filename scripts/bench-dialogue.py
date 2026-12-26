"""Run with uv run --with lupa --with psutil python scripts/bench-dialogue.py --models PATH --output FILE."""
import argparse
import json
import os
from pathlib import Path
import socket
import statistics
import subprocess
import sys
import tempfile
import time
import urllib.request
import urllib.parse


def translate(port, text, source, target, xunity=False):
    if xunity:
        query = urllib.parse.urlencode({"text": text, "from": source, "to": target})
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/translate?{query}", timeout=120) as response:
            return response.read().decode("utf8")
    request = urllib.request.Request(f"http://127.0.0.1:{port}/translate",
        data=json.dumps({"q": text, "source": source, "target": target, "format": "text"}).encode(),
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=120) as response:
        result = json.load(response)["translatedText"]
    if not result or result == text:
        raise RuntimeError(f"Translation failed for {source} -> {target}: {result!r}")
    return result


import heapq
import itertools
import threading
import psutil
from lupa.lua54 import LuaRuntime

MOCK = """
        os.getenv=function() return "1" end
        hooks={} timers={}
        function RegisterHook(path,hook) hooks[path]=hook return 1 end
        function ExecuteInGameThreadWithDelay(ms,fn) schedule(ms,fn) end
        function FText(v) return {ToString=function() return v end} end
        widget={IsValid=function() return true end,GetFullName=function() return "WidgetTree.Dialogue" end,
                GetText=function(self) return self.value end,SetText=function(self,v) self.value=v end}
        function send(value)
            widget.value=FText(value)
            hooks["/Script/UMG.TextBlock:SetText"]({get=function() return widget end},{get=function() return widget.value end,set=function(_,v) widget.value=v end})
        end
    """
BASE = Path(__file__).resolve().parents[1]


def run(game, port, process, output, xunity=False, bound_log=None):
    lua = LuaRuntime()
    g = lua.globals()
    events = []
    seq = itertools.count()
    g.schedule = lambda ms, fn: heapq.heappush(events, (time.perf_counter()+ms/1000, next(seq), fn))
    lua.execute(MOCK)
    if bound_log:
        lua.execute("""
            function NotifyOnNewObject(path, callback)
                if path == "/Script/UMG.TextBlock" then track=callback end
            end
            function widget:GetFullName() return "WidgetTree.DialogText" end
        """)
    g.OBSERVER_PROFILE = "generic"
    g.OBSERVER_LOG_PATH = (game/"observer.log").as_posix()
    g.OBSERVER_BRIDGE_PATH = game.as_posix()
    g.OBSERVER_TRANSLATE_ENABLED = True
    requests = game/"requests"
    responses = game/"responses"
    requests.mkdir()
    responses.mkdir()
    lua.execute((BASE/"engines/unreal/observer.lua").read_text(encoding="utf8"))
    stop = threading.Event()
    samples = []
    # Single outstanding dialogue. Mirror the Rust idle wait, no menu backlog.
    bridge = (BASE/"src-tauri/src/engines/unreal/bridge.rs").read_text(encoding="utf8")
    import re
    delay = int(re.search(r"if paths.is_empty\(\) \{\s*thread::sleep\(Duration::from_millis\((\d+)\)", bridge)[1])
    def serve():
        while not stop.is_set():
            req = next(requests.glob("*.req"), None)
            if not req:
                stop.wait(delay/1000)
                continue
            start = time.perf_counter()
            result = translate(port, req.read_text(encoding="utf8"), "en", "pb")
            samples.append((time.perf_counter()-start)*1000)
            tmp = responses/(req.stem+".tmp")
            tmp.write_text(result, encoding="utf8")
            tmp.replace(tmp.with_suffix(".res"))
            req.unlink()
    worker = threading.Thread(target=serve, daemon=True)
    server_only = xunity or (game/"uat").exists()
    if not server_only:
        worker.start()
    lines = [a+" "+b for a in (
        "Wait!", "Are you sure?", "We have to leave.", "Please listen to me.",
        "This is our last chance.", "Keep your voice down.", "I found the key.",
        "The road is dangerous.", "Do you remember me?", "We are almost there.")
        for b in ("Come here.", "Turn back.", "Where is the captain?", "Follow the river.",
        "Find the missing map.", "We should rest before we continue.",
        "I promised to meet my sister by the old bridge.", "Do you have enough supplies?",
        "Nobody has seen the old man since the storm destroyed the village.",
        "If we leave before sunset, we can still reach the castle in time.")]
    if bound_log:
        g.track(g.widget)
        lines = [line.split("\t", 2)[2] for line in bound_log.read_text(encoding="utf8").splitlines()
                 if line.startswith("SNAP\t") and ".DialogText\t" in line]
        if not lines or len(lines) != len(set(lines)):
            raise ValueError("Expected unique DialogText snapshots for the cold-cache benchmark")
    rows = []
    def usage():
        procs = [psutil.Process(process.pid), psutil.Process()]
        procs += procs[0].children(recursive=True)
        return sum(sum(p.cpu_times()[:2]) for p in procs), sum(p.memory_info().rss for p in procs)
    cpu, peak = usage()
    try:
        for line in lines:
            start = time.perf_counter()
            if server_only:
                result = translate(port, line, "en", "pb", xunity)
                elapsed = (time.perf_counter()-start)*1000
                rows.append([line, result, elapsed, elapsed, None])
                used, rss = usage()
                peak = max(peak, rss)
                continue
            if bound_log:
                g.widget.value = g.FText(line)
            else:
                g.send(line)
            while lua.eval("widget:GetText():ToString()") == line:
                if time.perf_counter()-start > 10:
                    raise TimeoutError(line)
                when, _, fn = heapq.heappop(events)
                time.sleep(max(0, when-time.perf_counter()))
                fn()
            elapsed = (time.perf_counter()-start)*1000
            result = lua.eval("widget:GetText():ToString()")
            start = time.perf_counter()
            g.send(line)
            assert lua.eval("widget:GetText():ToString()") == result
            rows.append([line,result,elapsed,samples[-1],(time.perf_counter()-start)*1000])
            used, rss = usage()
            peak = max(peak,rss)
        stats = dict(cpu_seconds=used-cpu, peak_mib=peak/2**20)
        for idx,name in enumerate(("display","http","cache"),2):
            if server_only and name != "http": continue
            values = sorted(row[idx] for row in rows)
            stats[name] = [statistics.median(values),values[(95 * len(values) - 1) // 100]]
        output.write_text(json.dumps(dict(stats=stats,rows=rows),ensure_ascii=False),encoding="utf8")
        print(stats)
    finally:
        stop.set()
        if not server_only: worker.join(2)


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", required=True, type=Path)
    parser.add_argument("--runtimes", type=Path, default=Path(__file__).resolve().parents[1] / "src-tauri/resources/runtimes")
    parser.add_argument("--xunity", action="store_true")
    parser.add_argument("--renpy", action="store_true")
    parser.add_argument("--warm", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--bound-log", type=Path, help="Replay unique DialogText snapshots without SetText")
    args = parser.parse_args()
    if args.bound_log and (args.renpy or args.xunity):
        parser.error("--bound-log requires Unreal")
    root = args.runtimes.resolve()
    # RPG Maker and Unreal use the shared server executable stored under unity/.
    engine = "renpy" if args.renpy else "unity"
    if not args.renpy and not args.xunity:
        os.environ.setdefault("ARGOS_INTRA_THREADS", "4" if (os.cpu_count() or 1) >= 12 else "2")
    with tempfile.TemporaryDirectory(prefix="sftranslator-smoke-") as temporary:
        game = Path(temporary)
        state = game / ("uat" if engine == "renpy" else "uat-unity")
        state.mkdir()
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        config = {"source_language": "en", "target_language": "pb", "flow_mode": "direct",
                  "intermediate_language": None, "server": {"port": port},
                  "local": {"endpoint": f"http://127.0.0.1:{port}/translate"}}
        (state / ("uat_config.json" if engine == "renpy" else "unity_uat_config.json")).write_text(json.dumps(config))
        env = dict(os.environ, UAT_GAME_DIR=str(game), UAT_STATE_DIR=str(state),
                   UAT_MODELS_DIR=str(args.models.resolve()), UAT_SBD_DIR=str(root / "minisbd"),
                   SFTRANSLATOR_MANAGED_RUNTIME="1", LT_PORT=str(port), PYTHONIOENCODING="utf-8")
        if not args.renpy:
            env["SFTRANSLATOR_UNITY_SESSION"] = "1"
        env["PATH"] = str(Path(os.environ["SystemRoot"]) / "System32")
        with (game / "server.log").open("w+", encoding="utf-8", errors="replace") as log:
            process = subprocess.Popen([str(root / engine / "lt.exe"), "__server__"], cwd=state,
                env=env, stdout=log, stderr=log, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            try:
                for _ in range(180):
                    if process.poll() is not None:
                        raise RuntimeError(f"{engine} exited: {process.returncode}")
                    try:
                        with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                            break
                    except OSError:
                        time.sleep(0.5)
                else:
                    raise RuntimeError(f"{engine} startup timeout")
                if args.warm:
                    translate(port, "Good morning.", "en", "pb")
                run(game, port, process, args.output, args.xunity, args.bound_log)
            except Exception:
                log.seek(0)
                print(log.read(), flush=True)
                raise
            finally:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    main()
