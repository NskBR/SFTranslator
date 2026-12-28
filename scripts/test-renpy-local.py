"""Exercise both local hooks without starting Ren'Py or loading game data."""
import ast
import io
import json
import re
from pathlib import Path
from urllib.request import Request
from types import SimpleNamespace

root = Path(__file__).resolve().parents[1]
for name in ("uat_hook.py", "uat_hook_legacy.py"):
    path = root / "engines/uat-renpy/uat" / name
    tree = ast.parse(path.read_text(encoding="utf8"))
    names = {"_compile_glossary", "_translate_local", "_protect_renpy", "_next_codepoint", "_emoji_codepoint",
             "_protect_emojis", "_restore_renpy", "_sanitize_renpy_tags"}
    tree.body = [node for node in tree.body if getattr(node, "name", "") in names or
                 (isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") in {"_RENPY_PATTERN", "_TAG_FIX"})]
    replies = iter([["Hello", "World!"], ["Olá.", "Mundo!"], ["Partial"]])

    def respond(request, timeout):
        return io.BytesIO(json.dumps({"translatedText": next(replies)}).encode())

    api = SimpleNamespace(Request=Request, urlopen=respond)
    env = dict(urllib=SimpleNamespace(request=api), Request=Request, _urlopen=respond,
               json=json, uat_lt=None, CONFIG={"flow_mode":"chain"}, SOURCE="ja", TARGET="pb")
    env["re"] = re
    exec(compile(tree, str(path), "exec"), env)
    translate = env["_translate_local"]
    assert translate(["こんにちは？", "世界！"]) == ["Olá?", "Mundo!"]
    try:
        translate(["first", "second"])
    except ValueError:
        pass
    else:
        raise AssertionError("Partial batch accepted")
    env["CONFIG"]["sft_terms"] = {"Moon":"Lua","Moon Inn":"Pousada", "Alex":"Alex"}
    env["_GLOSSARY"] = env["_compile_glossary"](env["CONFIG"]["sft_terms"])
    prot, terms = env["_protect_renpy"]("{b}Alex{/b} Moon Inn Moody Moons", True)
    assert env["_restore_renpy"](prot, terms, prot) == "{b}Alex{/b} Pousada Moody Moons"
    choice = "{image=heart}❤️{b}Yes{/b} ♡\ue001"
    protected, tokens = env["_protect_renpy"](choice)
    restore = env["_restore_renpy"]
    assert restore(protected.replace("Yes", "Sim"), tokens, protected) == choice.replace("Yes", "Sim")
    for bad in ("Sim", protected + "@@0@@", protected.replace("@@0@@", "@@1@@")):
        try:
            restore(bad, tokens, protected)
        except ValueError:
            continue
        raise AssertionError("Broken marker accepted")
    print(name, "OK")
