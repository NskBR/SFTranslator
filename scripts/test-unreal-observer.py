"""Offline mock of the UE4SS UMG callbacks. Requires lupa."""
from pathlib import Path
import tempfile
from lupa.lua54 import LuaRuntime

source = (Path(__file__).resolve().parents[1] / "engines/unreal/observer.lua").read_text(encoding="utf-8")
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    for subdir in ("requests", "responses"):
        (root/subdir).mkdir()
    lua = LuaRuntime()
    lua.execute("""
        os.getenv=function() return "1" end
        hooks={} timers={}
        function RegisterHook(path,hook) hooks[path]=hook return 1 end
        function ExecuteInGameThreadWithDelay(ms,fn) timers[ms]=fn end
        function FText(v) return {ToString=function() return v end} end
        widget={IsValid=function() return true end,GetFullName=function() return "WidgetTree.Dialogue" end,
                GetText=function(self) return self.value end,SetText=function(self,v) self.value=v end}
        function send(value)
            widget.value=FText(value)
            hooks["/Script/UMG.TextBlock:SetText"]({get=function() return widget end},{get=function() return widget.value end})
        end
    """)
    lua.globals().OBSERVER_PROFILE="generic"
    lua.globals().OBSERVER_LOG_PATH=(root/"observer.log").as_posix()
    lua.globals().OBSERVER_BRIDGE_PATH=root.as_posix()
    lua.globals().OBSERVER_TRANSLATE_ENABLED=True
    lua.execute(source)
    for text in ("{player} wins", "<b>Menu</>", "100", "https://example.org", "HP %d"):
        lua.globals().send(text)
        assert not lua.eval("timers[180]")
    for index,text in enumerate(("Hello world", "A different line", "日本語の文章")):
        lua.globals().send(text)
        lua.execute("timers[180]()")
        req, = (root/"requests").glob("*.req")
        assert req.read_text(encoding="utf-8")==text
        (root/"responses"/(req.stem+".res")).write_text("Olá mundo",encoding="utf-8")
        req.unlink()
        if index==1:
            lua.execute('widget.value=FText("New text")')
        lua.execute("timers[100]()")
        assert lua.eval("widget:GetText():ToString()")==("New text" if index==1 else "Olá mundo")
    print("UMG generic: OK")
