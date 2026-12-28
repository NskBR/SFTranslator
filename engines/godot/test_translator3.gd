extends SceneTree

func _init():
    OS.set_environment("SFT_GODOT_PORT", "1")
    OS.set_environment("SFT_GODOT_CACHE", "")
    OS.set_environment("SFT_GODOT_FROM", "en")
    OS.set_environment("SFT_GODOT_TO", "pb")
    call_deferred("run_tests")

func run_tests():
    var hook = load("res://translator3.gd").new()
    get_root().add_child(hook)
    hook.set_process(false)
    hook.cache["Hello!"] = "Olá!"
    var button = Button.new()
    button.text = "[ LOAD ]"
    get_root().add_child(button)
    var option = Button.new()
    option.text = "[ ❤️ Hello! ♡ ]"
    get_root().add_child(option)
    var rich = RichTextLabel.new()
    rich.bbcode_enabled = true
    get_root().add_child(rich)
    rich.bbcode_text = "[b]Hello![/b] {name} (+2STR)"
    var line = Label.new()
    get_root().add_child(line)
    line.text = "Hello!"
    line.visible_characters = 2
    hook._process(1)
    if option.text != "[ ❤️ Olá! ♡ ]" or button.text != "[ CARREGAR ]" or line.text != "Hello!":
        printerr("FAIL menu or reveal ", button.text, line.text)
        quit(1)
        return
    line.percent_visible = 1
    hook._process(1)
    if line.text != "Olá!" or rich.bbcode_text != "[b]Olá![/b] {name} (+2STR)":
        printerr("FAIL dialogue ", line.text, rich.bbcode_text, rich.text)
        quit(1)
        return
    hook.dirty.clear()
    option.text = "[ ❤️ Hello! ♡ ]"
    hook._process(0.001)
    if option.text != "[ ❤️ Olá! ♡ ]":
        printerr("FAIL reset before draw")
        quit(1)
        return
    print("Godot 3 translation tests passed")
    quit()
