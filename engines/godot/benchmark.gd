extends SceneTree
var hook
var label
var phrases = ["The sudden noise pulls you out of a deep sleep.", "What type of person are you?", "Is something the matter?", "Good morning my queen!", "This is Elena.", "You awake in an unfamiliar bed, and for a second you forget who you are and how you got here.", "Do you remember the way home?", "The train is about to leave.", "I need to find my keys.", "Please wait for me outside.", "Have you seen my brother?", "The door is locked."]
var choices = ["Talk to the guard", "Open the door", "Wait until tomorrow", "Return to the village", "Search the room"]
func _init():
    call_deferred("run")
func run():
    hook=load("res://translator.gd").new()
    root.add_child(hook)
    label=RichTextLabel.new()
    label.size=Vector2(720,120)
    root.add_child(label)
    await create_timer(0.25).timeout
    var mode=OS.get_environment("MODE")
    for phase in (["new","ram"] if mode=="new" else ["disk"]):
        var texts=[]
        var times=[]
        var start_hits=hook.hits
        var start_count=hook.sent
        for i in range(phrases.size()):
            await create_timer(0.025 + (i*31%100)*0.001).timeout
            label.clear()
            label.add_text(phrases[i])
            var begin=Time.get_ticks_usec()
            while label.get_parsed_text()==phrases[i]:
                await process_frame
                if Time.get_ticks_usec()-begin>8000000:
                    printerr("timeout ",phrases[i]);quit(1);return
            await RenderingServer.frame_post_draw
            times.append(roundi((Time.get_ticks_usec()-begin)/1000.0))
            texts.append(label.get_parsed_text())
        if hook.sent-start_count != (phrases.size() if phase=="new" else 0) or hook.hits-start_hits != (phrases.size() if phase=="disk" else 0):
            quit(1)
            return
        print(phase," ms=",times," HTTP=",hook.sent-start_count," disk=",hook.hits-start_hits)
        var buttons=[]
        start_hits=hook.hits
        start_count=hook.sent
        var begin=Time.get_ticks_usec()
        for i in range(choices.size()):
            var b=Button.new()
            b.position=Vector2(10,130+i*42)
            b.text=choices[i]
            buttons.append(b)
            root.add_child(b)
        var first=0
        var ms_final=0
        while true:
            await RenderingServer.frame_post_draw
            var count=0
            for i in range(buttons.size()):
                if buttons[i].text!=choices[i]:count+=1
            var ms=roundi((Time.get_ticks_usec()-begin)/1000.0)
            if first==0 and count>0:first=ms
            if ms>8000:
                quit(1)
                return
            if count==choices.size():
                ms_final=ms
                print(phase," choices=",count," first=",first," last=",ms," HTTP=",hook.sent-start_count," disk=",hook.hits-start_hits)
                break
        if hook.sent-start_count != (choices.size() if phase=="new" else 0) or hook.hits-start_hits != (choices.size() if phase=="disk" else 0):
            quit(1)
            return
        for b in buttons:
            texts.append(b.text)
            b.queue_free()
        print("DATA ",JSON.stringify({"mode":phase,"times":times,"buttons":[first,ms_final],"http":hook.sent-start_count,"texts":texts}))
    quit()
