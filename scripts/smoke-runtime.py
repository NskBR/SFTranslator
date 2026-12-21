"""Smoke-test translation servers against installed models without touching a game."""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]

def check(engine, source=False):
    models = Path(os.environ['APPDATA']) / 'com.uat.desktop/models'
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    with tempfile.TemporaryDirectory(prefix=f'sft-{engine}-smoke-') as folder:
        work = Path(folder)
        state = work / 'uat' if engine == 'renpy' else work
        state.mkdir(exist_ok=True)
        config = {'source_language': 'en', 'target_language': 'pb', 'languages_configured': True,
                  'server': {'port': port}, 'local': {'endpoint': f'http://127.0.0.1:{port}/translate'}}
        (state / ('uat_config.json' if engine == 'renpy' else 'unity_uat_config.json')).write_text(json.dumps(config), encoding='utf-8')
        env = dict(os.environ, UAT_GAME_DIR=str(work), UAT_STATE_DIR=str(state), UAT_MODELS_DIR=str(models),
                   UAT_SBD_DIR=str(ROOT/'src-tauri/resources/runtimes/minisbd'), LT_PORT=str(port),
                   SFTRANSLATOR_MANAGED_RUNTIME='1', PYTHONIOENCODING='utf-8', PYTHONUNBUFFERED='1')
        script = ROOT / ('engines/uat-renpy/uat/_run_lt.py' if engine == 'renpy' else 'engines/uat-unity/uat_unity.py')
        command = [sys.executable, str(script)] if source else [str(ROOT/f'src-tauri/resources/runtimes/{engine}/lt.exe')]
        command += ['__server__' if engine == 'renpy' else 'server']
        logfile = work/'server.log'
        with logfile.open('w', encoding='utf-8') as log:
            process = subprocess.Popen(command, cwd=state, env=env, stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW)
            try:
                for _ in range(80):
                    if process.poll() is not None:
                        raise RuntimeError(f'{engine} exited: {logfile.read_text(encoding="utf-8", errors="replace")}')
                    try:
                        urllib.request.urlopen(f'http://127.0.0.1:{port}/'+('languages' if engine == 'renpy' else 'health'), timeout=.5).close()
                        break
                    except Exception:
                        time.sleep(.25)
                request = urllib.request.Request(f'http://127.0.0.1:{port}/translate', data=json.dumps({'q':'Hello, world!', 'source':'en', 'target':'pb'}).encode(), headers={'Content-Type':'application/json'})
                with urllib.request.urlopen(request, timeout=30) as response:
                    result = json.load(response)
                assert result.get('translatedText') and result['translatedText'] != 'Hello, world!', result
                print(json.dumps({'engine':engine, 'packaged':not source, **result}), flush=True)
            except Exception:
                print(logfile.read_text(encoding='utf-8', errors='replace'), file=sys.stderr)
                raise
            finally:
                process.terminate()
                process.wait(timeout=10)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', action='store_true')
    parser.add_argument('--engine', choices=['renpy','unity','all'], default='all')
    args = parser.parse_args()
    for engine in (['renpy','unity'] if args.engine == 'all' else [args.engine]):
        check(engine, args.source)
