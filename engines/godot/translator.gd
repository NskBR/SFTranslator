extends Node

# Only active in sessions launched by SFTranslator.
const MENU_PT = {
    "axe": "Machado", "abilities": "Habilidades", "changelog": "Histórico de alterações",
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
    separator.compile(images.get_pattern() + "|\\([+-]\\d+(?:[a-z]+)?\\)|\\[[^\\]\\n]+\\]|\\{[^{}\\n]*\\}|%(?:\\([^)]+\\))?[-+0-9.]*[sdif%]|\\r?\\n")
    tags.compile("\\[[^\\]\\n]+\\]")
    letters.compile("\\p{L}")
    process_mode = Node.PROCESS_MODE_ALWAYS
    for slot in range(MAX_REQUESTS):
        var request = HTTPRequest.new()
        request.timeout = 60
        request.use_threads = true
        add_child(request)
        request.request_completed.connect(_complete.bind(request))
        available.append(request)
    get_tree().node_added.connect(_watch)
    get_tree().node_removed.connect(_forget)
    _visit(get_tree().root)
    set_process(true)
    print("[SFTranslator] Godot ", Engine.get_version_info().string, " | controles iniciais: ", controls.size())

func _visit(node):
    _watch(node)
    for child in node.get_children():
        _visit(child)

func _watch(node):
    if node is Label or node is Button or node is RichTextLabel or node is Label3D:
        if String(node.name).to_snake_case() in ["speaker_label", "player_name", "name_tag_inner", "name_tag_outer", "nametag_inner", "nametag_outer"]:
            return
        var id = node.get_instance_id()
        controls[id] = {"last": "", "ready_at": 0, "output": detached.get(id, "")}
        detached.erase(id)
        dirty[id] = true
        if node is CanvasItem:
            node.draw.connect(_mark.bind(id))

func _mark(id):
    # Never modify a control inside its draw callback.
    dirty[id] = true

func _forget(node):
    var id = node.get_instance_id()
    if controls.has(id):
        # Reparenting emits removed + added for the same translated control.
        if not controls[id].output.is_empty():
            detached[id] = controls[id].output
        controls.erase(id)
        dirty.erase(id)
        waiting.erase(id)
        if node is CanvasItem:
            node.draw.disconnect(_mark.bind(id))

func _process(delta):
    detached.clear()
    elapsed += delta
    # Also cover Label3D, clipped controls and updates without redraw signals.
    var scan = elapsed >= 0.10
    if scan:
        elapsed = 0
    elif dirty.is_empty():
        return
    var ids = controls.keys() if scan else dirty.keys()
    dirty.clear()
    var now = Time.get_ticks_msec()
    pending.clear()
    for id in ids:
        waiting.erase(id)
        var node = instance_from_id(id)
        if is_instance_valid(node) and node.is_visible_in_tree() and controls.has(id):
            _inspect(node, controls[id], now)
    if now < retry_at:
        return
    for key in pending:
        if available.is_empty():
            break
        var request = available.pop_back()
        active[request] = key
        var payload = JSON.stringify({"q": key, "source": source, "target": target})
        if request.request(endpoint, ["Content-Type: application/json"], HTTPClient.METHOD_POST, payload) != OK:
            _release(request)
            _retry()
            break

# add_text() and push_* can populate the display without setting text.
# A plain label may keep a nonempty editor placeholder after clear()/add_text().
# Read the displayed page, never the placeholder. Preserve known layout tags.
func _dynamic(node):
    if not node is RichTextLabel:
        return false
    if not node.bbcode_enabled:
        return node.text != node.get_parsed_text()
    return node.text in ["", "[center]", "[left]", "[right]", "[fill]"]

func _read(node) -> String:
    if _dynamic(node):
        var line = node.get_parsed_text()
        if "\ufffc" in line or node.get_total_character_count() != line.length():
            return ""
        return line
    return node.text

func _inspect(node, state, now):
    var raw: String = _read(node)
    if raw == state.output or raw.is_empty() or raw.length() > 4096:
        state.last = raw
        return
    if raw != state.last:
        # Debounce games that append characters, without delaying whole pages.
        var growing = not state.last.is_empty() and state.last != state.output and raw.begins_with(state.last)
        state.last = raw
        var partial = not node is Button and raw.rstrip(" \t\r\n").right(1) not in [".", "!", "?", "。", "！", "？", "]", ")"]
        state.ready_at = now + 100 if growing or partial else now
    if now < state.ready_at:
        dirty[node.get_instance_id()] = true
        return
    # A tag stack created by add_text/push_* can disagree with the text property.
    if node is RichTextLabel and not _dynamic(node):
        var plain = raw
        if node.bbcode_enabled:
            plain = tags.sub(images.sub(raw, " ", true), "", true)
        if plain != node.get_parsed_text():
            return
    var menu = raw.strip_edges().to_lower()
    if source == "en" and target == "pb" and MENU_PT.has(menu) and not node is RichTextLabel:
        var mapped: String = MENU_PT[menu]
        if raw == raw.to_upper():
            mapped = mapped.to_upper()
        _apply(node, state, raw.replace(raw.strip_edges(), mapped))
        return
    var out := ""
    var offset := 0
    var ready := true
    for token in separator.search_all(raw):
        var part = _piece(raw.substr(offset, token.get_start() - offset))
        if part == null:
            ready = false
        else:
            out += part
        out += token.get_string()
        offset = token.get_end()
    var tail = _piece(raw.substr(offset))
    if not ready or tail == null:
        waiting[node.get_instance_id()] = true
        return
    out += tail
    if raw != _read(node):
        return
    _apply(node, state, out)

func _apply(node, state, out):
    # A game may animate the source length directly. Wait for the last
    # character before changing the length, but translate during the reveal.
    if (node is Label or node is RichTextLabel) and node.visible_ratio < 1.0 and node.visible_characters >= 0:
        return
    state.output = out
    if out == _read(node):
        return
    var reveal = (node is Label or node is RichTextLabel) and node.visible_characters >= 0
    if _dynamic(node):
        var layout: String = node.text if node.bbcode_enabled else ""
        node.clear()
        if not layout.is_empty():
            # Reassigning the same text after clear() does not rebuild the tag stack.
            node.text = ""
            node.text = layout
        node.add_text(out)
    else:
        node.text = out
    if is_instance_valid(node) and reveal:
        node.visible_ratio = 1.0
    if not is_instance_valid(node) or _read(node) != out:
        return
    applied += 1
    if applied <= 5 or applied % 25 == 0:
        print("[SFTranslator] Godot | aplicados: ", applied, " | cache: ", hits, " | ",node.get_class())

func _piece(piece: String):
    var key = piece.strip_edges()
    if key.length() < 2 or not letters.search(key) or "://" in key or ".com/" in key or key.to_lower().begins_with("version ") or (key.count(".") >= 2 and key[0].is_valid_int()):
        return piece
    if source == "en" and target == "pb" and key.begins_with("CRAFT ") and key == key.to_upper():
        var noun = key.substr(6).capitalize()
        var item = MENU_PT.get(noun.to_lower())
        if item == null:
            item = _piece(noun)
        return null if item == null else piece.replace(key, "FABRICAR " + item.to_upper().trim_suffix("."))
    if not cache.has(key):
        if not checked.has(key) and not folder.is_empty():
            checked[key] = true
            var path = folder.path_join(key.sha256_text() + ".txt")
            if FileAccess.file_exists(path):
                var saved = FileAccess.get_file_as_string(path)
                if not saved.is_empty():
                    cache[key] = saved
                    hits += 1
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
    dirty.merge(waiting)
    return key

func _retry():
    retry_at = Time.get_ticks_msec() + 2000
    print("[SFTranslator] Godot | servidor indisponível, mantendo original")

func _complete(result, status, _headers, body, request):
    var key: String = _release(request)
    if result != HTTPRequest.RESULT_SUCCESS or status != 200:
        _retry()
        return
    var data = JSON.parse_string(body.get_string_from_utf8())
    if not data is Dictionary or not data.get("translatedText") is String or data.translatedText.is_empty():
        _retry()
        return
    var value: String = data.translatedText
    if separator.search(value):
        value = key
    cache[key] = value
    if not folder.is_empty() and value != key:
        var path = folder.path_join(key.sha256_text() + ".txt")
        var f = FileAccess.open(path + ".tmp", FileAccess.WRITE)
        if f:
            f.store_string(value)
            f.close()
            DirAccess.rename_absolute(path + ".tmp", path)
