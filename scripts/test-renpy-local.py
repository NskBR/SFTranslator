"""Exercise both local hooks without starting Ren'Py or loading game data."""
import ast
import io
import json
from pathlib import Path
from urllib.request import Request
from types import SimpleNamespace

root = Path(__file__).resolve().parents[1]
for name in ("uat_hook.py", "uat_hook_legacy.py"):
    path = root / "engines/uat-renpy/uat" / name
    tree = ast.parse(path.read_text(encoding="utf8"))
    tree.body = [node for node in tree.body if getattr(node, "name", "") == "_translate_local"]
    replies = iter([["Hello", "World!"], ["Olá.", "Mundo!"], ["Partial"]])

    def respond(request, timeout):
        return io.BytesIO(json.dumps({"translatedText": next(replies)}).encode())

    api = SimpleNamespace(Request=Request, urlopen=respond)
    env = dict(urllib=SimpleNamespace(request=api), Request=Request, _urlopen=respond,
               json=json, uat_lt=None, CONFIG={"flow_mode":"chain"}, SOURCE="ja", TARGET="pb")
    exec(compile(tree, str(path), "exec"), env)
    translate = env["_translate_local"]
    assert translate(["こんにちは？", "世界！"]) == ["Olá?", "Mundo!"]
    try:
        translate(["first", "second"])
    except ValueError:
        pass
    else:
        raise AssertionError("Partial batch accepted")
    print(name, "OK")
