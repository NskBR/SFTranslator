# Run with Godot 4 --headless --path engines/godot --script test_translator.gd
extends SceneTree

func _init():
    call_deferred("_run")

func check(ok, detail):
    if not ok:
        printerr("FAIL: ", detail)
        quit(1)
        return false
    return true

# With a display, also check actual pixel placement. Reading text alone
# misses the case where clear() discards alignment while retaining "[center]".
func centered(choice):
    var viewport = SubViewport.new()
    viewport.size = Vector2i(600, 90)
    viewport.transparent_bg = true
    viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
    root.add_child(viewport)
    choice.reparent(viewport)
    choice.size = Vector2(600, 90)
    await RenderingServer.frame_post_draw
    await RenderingServer.frame_post_draw
    var image = viewport.get_texture().get_image()
    var rect = image.get_used_rect()
    return rect.has_area() and abs(rect.get_center().x - 300) < 15

func inline_art(observer):
    var viewport = SubViewport.new()
    viewport.size = Vector2i(600, 90)
    viewport.transparent_bg = true
    viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
    root.add_child(viewport)
    var line = RichTextLabel.new()
    line.size = viewport.size
    line.bbcode_enabled = true
    viewport.add_child(line)
    var icon = Image.create(32,32,false,Image.FORMAT_RGBA8)
    icon.fill(Color.RED)
    for prefix in [true, false]:
        line.clear()
        line.text = ""
        line.text = "[center]"
        if prefix: line.add_image(ImageTexture.create_from_image(icon))
        line.add_text(" Hello" if prefix else "Hello ")
        if not prefix: line.add_image(ImageTexture.create_from_image(icon))
        await RenderingServer.frame_post_draw
        await RenderingServer.frame_post_draw
        var raw = line.get_parsed_text()
        observer._process(1)
        await create_timer(0.15).timeout
        observer._process(1)
        for i in range(4): await RenderingServer.frame_post_draw
        var pixels = viewport.get_texture().get_image()
        var red = 0
        var white = 0
        for y in range(pixels.get_height()):
            for x in range(pixels.get_width()):
                var c = pixels.get_pixel(x,y)
                if c.r > 0.8 and c.a > 0.5:
                    if c.g < 0.1: red += 1
                    elif c.g > 0.7: white += 1
        var state = observer.controls[line.get_instance_id()]
        if not check(red == 1024 and white > 10 and state.has("art") and state.art.caption.text == "Olá" and line.get_parsed_text() == raw, "inline image and translated caption: " + str([red,white,raw,state])): return false
        line.clear()
        line.text = ""
        observer._process(1)
        if not check(not line.has_theme_color_override("default_color"), "recycled choice color"): return false
    viewport.queue_free()
    return true

func _run():
    var observer = load("res://translator.gd").new()
    var menu = Button.new()
    menu.text = "SETTINGS"
    root.add_child(menu)
    OS.set_environment("SFT_GODOT_PORT", "1")
    OS.set_environment("SFT_GODOT_CACHE", "")
    OS.set_environment("SFT_GODOT_FROM", "en")
    OS.set_environment("SFT_GODOT_TO", "pb")
    root.add_child(observer)
    observer.set_process(false)
    observer.cache = {"Welcome": "Boas-vindas", "Good evening": "Boa noite", "Hello": "Olá"}
    var label = Label.new()
    label.text = "Good evening"
    root.add_child(label)
    label.visible_characters = 3
    var rich = RichTextLabel.new()
    rich.bbcode_enabled = true
    rich.text = "[b]Hello[/b] {name} %s"
    root.add_child(rich)
    var choice = RichTextLabel.new()
    choice.bbcode_enabled = true
    choice.text = "[center]"
    choice.add_text("  Athletic (+2STR)")
    root.add_child(choice)
    observer.cache["Athletic"] = "Atlético."
    observer.cache["Torch"] = "Tocha"
    var icon_path = "user://sft_test_icon.tres"
    var image = Image.create(4, 4, false, Image.FORMAT_RGBA8)
    ResourceSaver.save(ImageTexture.create_from_image(image), icon_path)
    var tip = RichTextLabel.new()
    tip.bbcode_enabled = true
    var markup = "[center][img=21x28]" + icon_path + "[/img] "
    tip.text = markup + "CRAFT TORCH[/center]"
    root.add_child(tip)
    var speaker = Label.new()
    speaker.name = "SpeakerLabel"
    speaker.text = "Alex"
    root.add_child(speaker)
    if not check(not observer.controls.has(speaker.get_instance_id()), "speaker name"): return
    var speech = RichTextLabel.new()
    speech.size = Vector2(400, 80)
    speech.add_text("Hello")
    root.add_child(speech)
    var page = RichTextLabel.new()
    page.text = "Editor placeholder"
    root.add_child(page)
    page.clear()
    page.add_text("Hello\nGood evening")
    if not check(page.text == "Editor placeholder", "stale text fixture"): return
    observer._process(1)
    await create_timer(0.2).timeout
    observer._process(1)
    if not check(choice.get_parsed_text() == "  Atlético (+2STR)" and choice.text == "[center]", "choice: " + choice.get_parsed_text() + choice.text): return
    if not check(tip.text == markup + "FABRICAR TOCHA[/center]", "tooltip: " + tip.text + " / " + tip.get_parsed_text()): return
    if not check(speech.text == "" and speech.get_parsed_text() == "Olá", "dynamic speech"): return
    if not check(menu.text == "CONFIGURAÇÕES", "existing menu"): return
    if not check(label.text == "Good evening" and label.visible_characters == 3, "typing"): return
    if not check(rich.text == "[b]Olá[/b] {name} %s", "BBCode and placeholders: "+rich.text): return
    if DisplayServer.get_name() != "headless":
        if not check(await centered(choice), "rendered alignment"): return
        if not await inline_art(observer): return
    if not check(page.get_parsed_text() == "Olá\nBoa noite", "tutorial page: " + page.get_parsed_text()): return
    page.clear()
    page.add_text("Welcome")
    observer._process(1)
    await create_timer(0.2).timeout
    observer._process(1)
    if not check(page.get_parsed_text() == "Boas-vindas", "second page"): return
    if not check(observer._piece("CRAFT AXE") == "FABRICAR MACHADO", "tool action"): return
    label.visible_ratio = 1
    observer._process(1)
    if not check(label.text == "Boa noite", "end of reveal"): return
    label.text = "Welcome"
    observer._process(1)
    label.text = "Hello"
    await create_timer(0.2).timeout
    observer._process(1)
    if not check(label.text == "Hello", "stale reply"): return
    await create_timer(0.2).timeout
    observer._process(1)
    if not check(label.text == "Olá", "reused control"): return
    observer.dirty.clear()
    for i in range(10):
        label.text = "Hello"
        observer._process(0.001)
        if not check(label.text == "Olá", "reset before draw"): return
    var id = label.get_instance_id()
    label.free()
    if not check(not observer.controls.has(id) and not observer.replay.has(id), "cleanup"): return
    # A cached prefix must not replace a string being assembled letter by letter.
    var typing = Label.new()
    root.add_child(typing)
    typing.text = "Hello"
    observer._process(1)
    typing.text += "!"
    observer.cache["Hello!"] = "Olá!"
    observer._process(1)
    if not check(typing.text == "Hello!", "typed prefix"): return
    await create_timer(0.12).timeout
    observer._process(1)
    if not check(typing.text == "Olá!", "typed sentence"): return

    # Simulate out-of-order replies with a reused control and a duplicate.
    var a = observer.available.pop_back()
    var b = observer.available.pop_back()
    observer.active[a] = "Old line."
    observer.active[b] = "Current line."
    typing.text = "Old line."
    observer._process(1)
    typing.text = "Current line."
    observer._process(1)
    if not check(observer.pending.is_empty(), "deduplicate active requests"): return
    observer._complete(HTTPRequest.RESULT_SUCCESS, 200, [], JSON.stringify({"translatedText": "Atual."}).to_utf8_buffer(), b)
    observer._process(0.001)
    if not check(typing.text == "Atual.", "apply without polling delay"): return
    observer._complete(HTTPRequest.RESULT_SUCCESS, 200, [], JSON.stringify({"translatedText": "Antiga."}).to_utf8_buffer(), a)
    observer._process(1)
    if not check(typing.text == "Atual." and observer.cache["Old line."] == "Antiga.", "late reply"): return
    if not check(observer.active.is_empty() and observer.available.size() == observer.MAX_REQUESTS, "release slots"): return
    var option = Button.new()
    option.text = "❤️ Hello 👩‍💻 ♡ \ue001"
    observer.cache[option.text] = "Olá"
    root.add_child(option)
    observer._process(1)
    if not check(option.text == "❤️ Olá 👩‍💻 ♡ \ue001", "choice icons and stale cache"): return
    print("Godot translation tests passed")
    quit()
