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
        assert not lua.eval("timers[65]")
    for index,text in enumerate(("Hello world", "A different line", "日本語の文章")):
        lua.globals().send(text)
        lua.execute("timers[65]()")
        req, = (root/"requests").glob("*.req")
        assert req.read_text(encoding="utf-8")==text
        (root/"responses"/(req.stem+".res")).write_text("Olá mundo",encoding="utf-8")
        req.unlink()
        if index==1:
            lua.execute('widget.value=FText("New text")')
        lua.execute("timers[10]()")
        assert lua.eval("widget:GetText():ToString()")==("New text" if index==1 else "Olá mundo")
    lua.globals().send("First part")
    lua.globals().send("First part line")
    lua.execute("timers[65]()")
    assert not list((root/"requests").glob("*.req"))
    lua.execute("timers[180]()")
    req, = (root/"requests").glob("*.req")
    assert req.read_text(encoding="utf8") == "First part line"
    print("UMG generic: OK")

    # Control-specific translations must not affect spoken dialogue.
    for enabled, expected in ((True, "Espaço 1 · vazio"), (False, "Slot 1 · empty")):
        lua.globals().OBSERVER_EN_PB = enabled
        lua.execute(source)
        lua.execute("""
            function widget:GetFullName() return "W_SaveSlots_C_7.WidgetTree.Slot1Text" end
            widget.value=FText("Slot 1 · empty")
            hooks["/Script/UMG.TextBlock:SetText"]({get=function() return widget end},
                {get=function() return widget.value end,set=function(_,v) widget.value=v end})
        """)
        assert lua.eval("widget:GetText():ToString()") == expected

    # Bound DialogText with no SetText call, behind two full UI batches.
    req.unlink()
    lua.execute("""
        timers={}
        function NotifyOnNewObject(path, fn)
            if path == "/Script/UMG.TextBlock" then track=fn end
        end
    """)
    lua.execute(source)
    lua.execute("""
        for i=1,32 do
            track({GetFullName=function() return "WidgetTree.Label"..i end,
                   IsValid=widget.IsValid, GetText=function() return FText("42") end})
        end
        function widget:GetFullName() return "WidgetTree.Raw_Dialog.WidgetTree.DialogText" end
        track(widget)
        for _,part in ipairs({"An", "An early", "An early start"}) do
            widget.value=FText(part)
            timers[50]()
        end
    """)
    assert not list((root/"requests").glob("*.req"))
    lua.execute("timers[50]()")
    assert not list((root/"requests").glob("*.req"))
    lua.execute("timers[50]()")
    req, = (root/"requests").glob("*.req")
    assert req.name.startswith("d_") and req.read_text() == "An early start"
    (root/"responses"/(req.stem+".res")).write_text("Um começo cedo",encoding="utf8")
    req.unlink()
    lua.execute("timers[10]()")
    assert lua.eval("widget:GetText():ToString()") == "Um começo cedo"
    print("UMG bound DialogText: OK")

    # Terminal punctuation alone does not override progressive typing.
    lua.execute('send("Please wait.")')
    assert lua.eval("timers[16]") is not None
    lua.execute('send("Please wait. One second.")')
    lua.execute("timers[16]()")
    assert not list((root/"requests").glob("*.req"))
    lua.execute("timers[180]()")
    req, = (root/"requests").glob("*.req")
    assert req.read_text() == "Please wait. One second."

    # A RichTextBlock can trigger both SetText and the snapshot poll.
    req.unlink()
    lua.execute("""
        timers={}
        function NotifyOnNewObject(path, fn)
            if path == "/Script/UMG.RichTextBlock" then track=fn end
        end
    """)
    lua.execute(source)
    lua.execute("""
        function widget:GetFullName() return "WidgetTree.ScriptWidget_Master.WidgetTree.Text_Main" end
        track(widget)
        function rich(value)
            widget.value=FText(value)
            hooks["/Script/UMG.RichTextBlock:SetText"]({get=function() return widget end},
                {get=function() return widget.value end})
        end
        rich("Wi")
        timers[50]()
        rich("With this phone")
        timers[50]()
        timers[50]()
        timers[50]()
    """)
    assert not list((root/"requests").glob("*.req"))
    assert lua.eval("timers[420]") is not None
    lua.execute('old=timers[420]; rich("With this phone I can call home."); old()')
    assert not list((root/"requests").glob("*.req"))
    lua.execute("timers[180]()")
    req, = (root/"requests").glob("*.req")
    assert req.name.startswith("d_") and req.read_text() == "With this phone I can call home."
    print("UMG progressive RichText + snapshot: OK")

    req.unlink()
    lua.execute('rich("Oh ye"); widget.value=FText("Oh yeah, this changed."); timers[420]()')
    assert not list((root/"requests").glob("*.req"))
    lua.execute(source)
    lua.execute('function widget:GetFullName() return "WidgetTree.Help" end')
    for invalid in ("<h>unfinished", "<h>bad</></>", "<link>Open</>", "<h>{amount}</>"):
        lua.execute("timers={}")
        lua.globals().rich(invalid)
        assert not lua.eval("timers[150]")
    markup = '<img id="A" width="32"/><h1>Search mode</>\r\nSelect <h>items</> now'
    lua.globals().rich(markup)
    lua.execute("timers[150]()")
    replies = {"Search mode":"Modo de busca.", "Select":"Selecione", "items":"itens", "now":"agora"}
    requests = list((root/"requests").glob("*.req"))
    assert sorted(r.read_text() for r in requests) == sorted(replies)
    for req in reversed(requests):
        assert lua.eval("widget:GetText():ToString()") == markup
        (root/"responses"/(req.stem+".res")).write_text(replies[req.read_text()],encoding="utf8")
        req.unlink()
        lua.execute("timers[10]()")
    assert lua.eval("widget:GetText():ToString()") == '<img id="A" width="32"/><h1>Modo de busca</>\r\nSelecione <h>itens</> agora'
    print("UMG rich styles and images: OK")

    lua.globals().OBSERVER_EN_PB = True
    lua.execute(source)
    lua.execute('function widget:GetFullName() return "WBP_HelpMessage_C_1.T_Content" end')
    lua.globals().rich('<h2>Help</>\nHover over it to highlight it<img id="Click"/>')
    lua.execute("timers[150]()")
    assert lua.eval("widget:GetText():ToString()") == '<h2>Ajuda</>\nPasse o cursor sobre o item para destacá-lo<img id="Click"/>'
    assert not list((root/"requests").glob("*.req"))
    print("UMG EN-PB help controls: OK")
