extends Node

# Only active in sessions launched by SFTranslator.
const MENU_PT = {
    "new": "Novo", "about": "Sobre", "axe": "Machado", "abilities": "Habilidades", "changelog": "Histórico de alterações",
    "ok": "OK", "new game": "Novo jogo", "load": "Carregar", "load game": "Carregar jogo",
    "save game": "Salvar jogo", "save": "Salvar", "settings": "Configurações",
    "options": "Opções", "continue": "Continuar", "start": "Iniciar", "play": "Jogar",
    "quit": "Sair", "exit": "Sair", "back": "Voltar", "return": "Voltar",
    "main menu": "Menu principal", "resume": "Retomar", "skip": "Pular",
    "credits": "Créditos", "cancel": "Cancelar", "apply": "Aplicar",
    "yes": "Sim", "no": "Não", "language": "Idioma", "fullscreen": "Tela cheia"
}
var controls := {}
var cache := {}
var checked := {}
var pending := {}
# Keep the local server fed without flooding its serialized inference queue.
const MAX_REQUESTS = 2
var available := []
var active := {}
var dirty := {}
# Only controls with a confirmed translation need a pre-draw replay check.
var replay := {}
var waiting := {}
var detached := {}
var endpoint := ""
var folder := ""
var source := ""
var target := ""
var separator := RegEx.new()
var images := RegEx.new()
var tags := RegEx.new()
var letters := RegEx.new()
var elapsed := 0.0
var retry_at := 0
var applied := 0
var hits := 0

func _ready():
    set_process(false)
    var port = OS.get_environment("SFT_GODOT_PORT").to_int()
    if port < 1 or port > 65535:
        return
    endpoint = "http://127.0.0.1:%d/translate" % port
    folder = OS.get_environment("SFT_GODOT_CACHE")
    source = OS.get_environment("SFT_GODOT_FROM")
    target = OS.get_environment("SFT_GODOT_TO")
    images.compile("(?i)\\[img(?:[= ][^\\]\\n]*)?\\][^\\[\\n]*\\[/img\\]")
    var icons = "(?:[#*0-9]\\x{fe0f}?\\x{20e3}|(?=[\\x{2300}-\\x{23ff}\\x{2600}-\\x{27bf}\\x{e000}-\\x{f8ff}])\\X|[\\x{d83c}-\\x{d83e}][\\x{dc00}-\\x{dfff}][\\x{fe0e}\\x{fe0f}\\x{200d}]*)"
    separator.compile(images.get_pattern() + "|" + icons + "|\\([+-]\\d+(?:[a-z]+)?\\)|\\[[^\\]\\n]+\\]|\\{[^{}\\n]*\\}|%(?:\\([^)]+\\))?[-+0-9.]*[sdif%]|\\r?\\n")
    tags.compile("\\[[^\\]\\n]+\\]")
    letters.compile("\\p{L}")
    pause_mode = Node.PAUSE_MODE_PROCESS
    process_priority = 1000 # after ordinary game UI updates
    for slot in range(MAX_REQUESTS):
        var request = HTTPRequest.new()
        request.timeout = 60
        request.use_threads = true
        add_child(request)
        request.connect("request_completed", self, "_complete", [request])
        available.append(request)
    get_tree().connect("node_added", self, "_watch")
    get_tree().connect("node_removed", self, "_forget")
    _visit(get_tree().root)
    set_process(true)
    print("[SFTranslator] Godot ", Engine.get_version_info().string, " | controles iniciais: ", controls.size())

func _visit(node):
    _watch(node)
    for child in node.get_children():
        _visit(child)

func _watch(node):
    if node is Label or node is Button or node is RichTextLabel or node is Label3D:
        if String(node.name).to_lower().replace("_", "") in ["speakerlabel", "playername", "nametaginner", "nametagouter"]:
            return
        var id = node.get_instance_id()
        controls[id] = {"last": "", "ready_at": 0, "output": detached.get(id, "")}
        detached.erase(id)
        dirty[id] = true
        if node is CanvasItem:
            node.connect("draw", self, "_mark", [id])

func _mark(id):
    # Never modify a control inside its draw callback.
    dirty[id] = true

func _forget(node):
    var id = node.get_instance_id()
    if controls.has(id):
        # Reparenting emits removed + added for the same translated control.
        if not controls[id].output.empty():
            detached[id] = controls[id].output
        replay.erase(id)
        controls.erase(id)
        dirty.erase(id)
        waiting.erase(id)
        if node is CanvasItem:
            node.disconnect("draw", self, "_mark")

func _process(delta):
    detached.clear()
    # draw signals arrive too late to prevent a frame in the original language.
    # Queue only exact resets, then use the normal markup and reveal checks.
    for id in replay.keys():
        var node = instance_from_id(id)
        if not is_instance_valid(node) or not node.is_visible_in_tree():
            replay.erase(id)
        elif _read(node) == replay[id]:
            dirty[id] = true
    elapsed += delta
    # Also cover Label3D, clipped controls and updates without redraw signals.
    var scan = elapsed >= 0.10
    if scan:
        elapsed = 0
    elif dirty.empty():
        return
    var ids = controls.keys() if scan else dirty.keys()
    dirty.clear()
    var now = OS.get_ticks_msec()
    pending.clear()
    for id in ids:
        waiting.erase(id)
        var node = instance_from_id(id)
        if is_instance_valid(node) and node.is_visible_in_tree() and controls.has(id):
            _inspect(node, controls[id], now)
    if now < retry_at:
        return
    for key in pending:
        if available.empty():
            break
        var request = available.pop_back()
        active[request] = key
        var payload = to_json({"q": key, "source": source, "target": target})
        if request.request(endpoint, ["Content-Type: application/json"], true, HTTPClient.METHOD_POST, payload) != OK:
            _release(request)
            _retry()
            break

# Godot 3 exposes markup separately from visible text.
func _read(node) -> String:
    if node is RichTextLabel and node.bbcode_enabled and not node.bbcode_text.empty():
        return node.bbcode_text
    return node.text

func _inspect(node, state, now):
    var raw: String = _read(node)
    if String(node.name).to_lower() in ["label_version", "version_label"] or raw == state.output or raw.strip_edges().empty() or raw.length() > 4096:
        if raw == state.output and state.has("original"):
            replay[node.get_instance_id()] = state.original
        state.last = raw
        return
    if raw != state.last:
        # Debounce games that append characters, without delaying whole pages.
        var growing = not state.last.empty() and state.last != state.output and raw.begins_with(state.last)
        state.last = raw
        var stripped = raw.strip_edges()
        var partial = not node is Button and not stripped.substr(stripped.length() - 1, 1) in [".", "!", "?", "。", "！", "？", "]", ")"]
        var reset = raw == state.get("original", "")
        state.ready_at = now + 100 if growing or (partial and not reset) else now
    if now < state.ready_at:
        dirty[node.get_instance_id()] = true
        return
    # A tag stack created by add_text/push_* can disagree with the text property.
    if node is RichTextLabel:
        var plain = raw
        if node.bbcode_enabled:
            # Godot 3 excludes images from .text but counts them after layout.
            plain = tags.sub(images.sub(raw, "", true), "", true)
        if node.bbcode_text.empty() and not "\n" in raw:
            var count = node.get_total_character_count()
            if count == 0 or count > node.text.length():
                return
        if plain != node.text:
            return
    # Plain buttons may use decorative brackets, not BBCode.
    var decorated = not node is RichTextLabel and raw.begins_with("[ ") and raw.ends_with(" ]")
    var content = raw.substr(1, raw.length() - 2) if decorated else raw
    var menu = content.strip_edges().to_lower()
    if source == "en" and target == "pb" and MENU_PT.has(menu) and not node is RichTextLabel:
        var mapped: String = MENU_PT[menu]
        if raw == raw.to_upper():
            mapped = mapped.to_upper()
        _apply(node, state, raw.replace(content.strip_edges(), mapped))
        return
    var out := ""
    var offset := 0
    var ready := true
    for token in separator.search_all(content):
        var part = _piece(content.substr(offset, token.get_start() - offset))
        if part == null:
            ready = false
        else:
            out += part
        out += token.get_string()
        offset = token.get_end()
    var tail = _piece(content.substr(offset))
    if not ready or tail == null:
        waiting[node.get_instance_id()] = true
        return
    out += tail
    if raw != _read(node):
        return
    _apply(node, state, "[" + out + "]" if decorated else out)

func _apply(node, state, out):
    # A game may animate the source length directly. Wait for the last
    # character before changing the length, but translate during the reveal.
    if (node is Label or node is RichTextLabel) and node.percent_visible < 1.0 and node.visible_characters >= 0:
        return
    state.output = out
    if out == _read(node):
        state.erase("original")
        replay.erase(node.get_instance_id())
        return
    var reveal = (node is Label or node is RichTextLabel) and node.visible_characters >= 0
    if node is RichTextLabel and node.bbcode_enabled:
        node.bbcode_text = out
    else:
        node.text = out
    if is_instance_valid(node) and reveal:
        node.percent_visible = 1.0
    if not is_instance_valid(node) or _read(node) != out:
        return
    state.original = state.last
    replay[node.get_instance_id()] = state.original
    applied += 1
    if applied <= 5 or applied % 25 == 0:
        print("[SFTranslator] Godot | aplicados: ", applied, " | cache: ", hits, " | ",node.get_class())

func _piece(piece: String):
    var key = piece.strip_edges()
    if key.length() < 2 or not letters.search(key) or "://" in key or ".com/" in key or key.to_lower().begins_with("version ") or (key.count(".") >= 2 and key.substr(0, 1).is_valid_integer()):
        return piece
    if source == "en" and target == "pb" and key.begins_with("CRAFT ") and key == key.to_upper():
        var noun = key.substr(6).capitalize()
        var item = MENU_PT.get(noun.to_lower())
        if item == null:
            item = _piece(noun)
        return null if item == null else piece.replace(key, "FABRICAR " + item.to_upper().trim_suffix("."))
    if not cache.has(key):
        if not checked.has(key) and not folder.empty():
            checked[key] = true
            var path = folder.plus_file(key.sha256_text() + ".txt")
            if File.new().file_exists(path):
                var reader = File.new()
                if reader.open(path, File.READ) != OK:
                    return null
                var saved = reader.get_as_text()
                reader.close()
                if not saved.empty():
                    cache[key] = saved
                    hits += 1
                    _remember_source(key)
        if not cache.has(key):
            if not active.values().has(key) and pending.size() < 256:
                pending[key] = true
            return null
    var translated: String = cache[key]
    if not key.ends_with(".") and piece.ends_with(" ") and not translated.ends_with("..."):
        translated = translated.trim_suffix(".")
    return piece.replace(key, translated)

func _release(request):
    var key = active[request]
    active.erase(request)
    available.append(request)
    # Re-read current text before applying any result or dispatching more.
    for id in waiting:
        dirty[id] = true
    return key

func _retry():
    retry_at = OS.get_ticks_msec() + 2000
    print("[SFTranslator] Godot | servidor indisponível, mantendo original")

func _complete(result, status, _headers, body, request):
    var key: String = _release(request)
    if result != HTTPRequest.RESULT_SUCCESS or status != 200:
        _retry()
        return
    var data = parse_json(body.get_string_from_utf8())
    if typeof(data) != TYPE_DICTIONARY or typeof(data.get("translatedText")) != TYPE_STRING or data.translatedText.empty():
        _retry()
        return
    var value: String = data.translatedText
    if separator.search(value):
        value = key
    cache[key] = value
    if not folder.empty() and value != key:
        var path = folder.plus_file(key.sha256_text() + ".txt")
        var f = File.new()
        if f.open(path + ".tmp", File.WRITE) == OK:
            f.store_string(value)
            f.close()
            Directory.new().rename(path + ".tmp", path)
            _remember_source(key)


func _remember_source(key):
    var path = folder.plus_file(key.sha256_text() + ".src")
    var f = File.new()
    if not f.file_exists(path) and f.open(path, File.WRITE) == OK:
        f.store_string(key)
        f.close()
