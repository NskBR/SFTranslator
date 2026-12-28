"""Argos text processing for game adapters. No model loading, HTTP or game I/O."""
from functools import lru_cache
import unicodedata

import regex as _regex


def _argos_code(code):
    '''Codigo Argos/argostranslate. pt-BR/pb -> pb ; pt-PT/pt -> pt.'''
    v = str(code or '').strip().lower()
    if v in ('pt-br', 'pt_br', 'pb', 'brasil', 'br'):
        return 'pb'
    if v in ('pt-pt', 'pt_pt'):
        return 'pt'
    if v == 'pt':
        return 'pt'
    return v.split('-')[0] if v else 'en'

def _config_code(code):
    '''Codigo pro config do XUnity: pb -> pt-BR ; pt -> pt.'''
    if code == 'pb':
        return 'pt-BR'
    if code == 'pt':
        return 'pt'
    return code

_inline_image = r'(?i:<(?:sprite|quad|img)\b[^<>]*>)'
_emoji_grapheme = _regex.compile(_inline_image + r'|\X')
_emoji_codepoint = _regex.compile(
    _inline_image + r'|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Co}\u20e3\u2300-\u23ff\u2600-\u27bf]'
)


@lru_cache(maxsize=4)
def _term_pattern(keys):
    def literal(key):
        left = r'(?<!\w)' if key[0].isascii() and key[0].isalnum() else ''
        right = r'(?!\w)' if key[-1].isascii() and key[-1].isalnum() else ''
        return left + _regex.escape(key) + right
    return _regex.compile(_inline_image + '|' + '|'.join(literal(k) for k in sorted(keys, key=len, reverse=True)) + r'|\X')


def _translate_preserving_emoji(text, translate, terms=None):
    """Protect game symbols and longest matching literal terms across both stages."""
    terms = terms or {}
    if not terms and not _emoji_codepoint.search(text):
        return translate(text)
    matcher = _term_pattern(tuple(terms)) if terms else _emoji_grapheme
    graphemes = matcher.findall(text)
    def protected(part):
        return part in terms or _emoji_codepoint.search(part)
    def render(part):
        return part if _emoji_codepoint.search(part) else terms.get(part, part)
    emoji = [render(part) for part in graphemes if protected(part)]
    if not emoji:
        return translate(text)
    if all(protected(part) or part.isspace() for part in graphemes):
        return True, ''.join(map(render, graphemes))

    marker_prefix = 'UATEMOJI'
    while marker_prefix in text:
        marker_prefix += 'X'
    markers = [f'{marker_prefix}{index}' for index in range(len(emoji))]
    parts = []
    index = 0
    for part in graphemes:
        if protected(part):
            parts.append(markers[index])
            index += 1
        else:
            parts.append(part)
    ok, translated = translate(''.join(parts))
    if not ok:
        return False, text
    pattern = _regex.compile(marker_prefix + r'[0-9]+')
    if pattern.findall(translated) == markers:
        originals = dict(zip(markers, emoji))
        return True, pattern.sub(lambda m: originals[m.group()], translated)

    # Some models drop placeholders. Translate the text spans separately so
    # the original emoji and their order cannot be lost in that case.
    result = []
    span = []
    for part in graphemes + ['']:
        if part and not protected(part):
            span.append(part)
            continue
        if span:
            original = ''.join(span)
            if original.strip():
                leading = len(original) - len(original.lstrip())
                trailing = len(original) - len(original.rstrip())
                core = original[leading:len(original) - trailing if trailing else None]
                span_ok, rendered = translate(core)
                if not span_ok:
                    return False, text
                result.append(original[:leading] + rendered +
                              (original[-trailing:] if trailing else ''))
            else:
                result.append(original)
            span.clear()
        if part:
            result.append(render(part))
    return True, ''.join(result)

def _source_script_mismatch(text, source):
    """Não envie texto CJK a um modelo configurado como inglês."""
    if source != 'en':
        return False
    return any('\u3400' <= char <= '\u9fff' or '\u3040' <= char <= '\u30ff'
               or '\uac00' <= char <= '\ud7af' for char in text)


# Keep list markers and rich text syntax out of both translation stages.
_numbered = _regex.compile(r'^([ \t]*(?:\d{1,4}[.)、]|\(\d{1,4}\))[ \t]+)(.*)$')
_control = _regex.compile(r'(?i:shift|ctrl|alt|esc|tab|f(?:[1-9]|1[012]))')
_shortcut = _regex.compile(
    r'(?i)^([ \t]*)((?:(?:ctrl|alt|shift)\s*\+\s*)*)'
    r'(F(?:[1-9]|1[0-9]|2[0-4])|(?:double )?(?:left|right|middle) (?:mouse|click)(?: button)?|right click with items picked up|click|press \d+(?:-\d+)?)'
    r'( \(hold\))?([ \t]*:[ \t]*)(.+)$')
_mouse_pb = {
    "right click with items picked up": "Clique direito com itens na mão",
    "middle mouse": "Botão do meio", "right mouse": "Botão direito", "left mouse": "Botão esquerdo",
    "right click": "Clique direito", "left click": "Clique esquerdo", "click": "Clique",
    "double left click": "Clique duplo esquerdo", "double right click": "Clique duplo direito",
}
_labels = {
    "cheat menu": "Menu de trapaças", "screenshot mode": "Modo de captura de tela",
    "drop": "Soltar", "possess": "Possuir", "swap": "Trocar",
    "grab half stack": "Pegar metade da pilha", "fill stack": "Completar pilha",
    "switch slot with hotbar": "Trocar espaço na barra de atalhos",
    "attack": "Atacar", "melee": "Ataque corpo a corpo", "dash": "Arrancada",
    "dodge": "Esquiva", "dash/dodge": "Arrancada/Esquiva", "sneak": "Esgueirar-se",
    "constitution": "Constituição", "strength": "Força", "agility": "Agilidade",
    "wisdom": "Sabedoria", "back": "Voltar", "demonstrate": "Demonstrar",
}
_rich = _regex.compile(r'(?i:</?(?:sprite|img|quad|color|size|b|i|u|font|style|link|align|br|space|voffset|material|mark|alpha|s|sub|sup)\b[^<>]*>)')


def _label(text, source, target):
    if _control.fullmatch(text):
        return text
    if source == "en" and target in ("pb", "pt"):
        return _labels.get(text.casefold())
    return None


def _ui_text(text, source, target, terms, translate):
    def segment(raw):
        value = raw.strip()
        if not value or not any(c.isalpha() for c in value):
            return True, raw
        start = len(raw) - len(raw.lstrip())
        exact = terms.get(value) or _label(value, source, target)
        if exact is None:
            ok, exact = _translate_preserving_emoji(value, translate, terms)
            if not ok or not exact.strip():
                return False, raw
        return True, raw[:start] + exact + raw[start+len(value):]

    parts = []
    for line in _regex.split(r'(\r\n|\r|\n)', text):
        match = _numbered.match(line)
        if match:
            parts.append(match[1])
            line = match[2]
        shortcut = _shortcut.match(line) if source == "en" and line.strip() not in terms else None
        if shortcut:
            indent, modifiers, key, hold, separator, line = shortcut.groups('')
            if target in ("pb", "pt"):
                key = _mouse_pb.get(key.lower(), key)
                key = _regex.sub(r'(?i)^press ', 'Pressione ', key)
                hold = ' (segurar)' if hold else ''
            parts.extend((indent, modifiers, key, hold, separator))
            count = _regex.fullmatch(r'(.+?)([ \t]+\d+[ \t]*)', line)
            if count and line.strip() not in terms and not _rich.search(line):
                ok, rendered = segment(count[1])
                if not ok:
                    return False, text
                parts.extend((rendered, count[2]))
                continue
        offset = 0
        for token in _rich.finditer(line):
            ok, rendered = segment(line[offset:token.start()])
            if not ok:
                return False, text
            parts.extend((rendered, token[0]))
            offset = token.end()
        ok, rendered = segment(line[offset:])
        if not ok:
            return False, text
        parts.append(rendered)
    return True, ''.join(parts)


def repair_unity_cache(path, source, target):
    """One-time repair of known malformed auto entries. Keep a byte-exact backup."""
    import os
    import tempfile
    from pathlib import Path
    path = Path(path)
    backup = path.with_suffix(".pre-ui-v1.bak")
    if not path.is_file() or backup.exists() or path.is_symlink():
        return 0
    data = path.read_bytes()
    lines = data.decode("utf-8").splitlines(keepends=True)
    changes = 0
    for i, line in enumerate(lines):
        body = line.rstrip("\r\n")
        row = body.lstrip("\ufeff")
        if row.startswith(("//", "r:", "sr:")):
            continue
        pair = _regex.split(r"(?<!\\)=", row, maxsplit=1)
        if len(pair) != 2:
            continue
        key, old = pair
        prefix = _numbered.match(key)
        new = None
        if _rich.fullmatch(key) and key != old:
            new = key
        elif prefix:
            marker, label = prefix.groups()
            if not old.startswith(marker) or not old[len(marker):].strip():
                fixed = _label(label, source, target)
                if fixed:
                    new = marker + fixed
                elif old and not _regex.match(r"^\s*\d", old) and any(c.isalpha() for c in old):
                    new = marker + old
                else:
                    # Only invalidate the damaged entry. The next request regenerates it.
                    lines[i] = ""
                    changes += 1
                    continue
        elif old.rstrip(".").casefold() == key.casefold() or (key, old) == ("Shift", "Deslocar."):
            new = _label(key, source, target)
        if new is not None and new != old:
            lines[i] = body[:len(body)-len(old)] + new + line[len(body):]
            changes += 1
    if changes:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            tmp.write("".join(lines).encode("utf-8"))
        try:
            if path.read_bytes() != data:
                raise RuntimeError("O cache mudou durante a conferência.")
            with backup.open("xb") as f:
                f.write(data)
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    return changes


def translate_content(text, source, target, cfg, translate_pair, *, warmup=False):
    """Apply the configured stages atomically. Never expose an intermediate translation."""
    text = unicodedata.normalize("NFC", text)
    def translate_span(span):
        if cfg.get('flow_mode') == 'chain':
            middle = _argos_code(cfg.get('intermediate_language', 'en'))
            first_ok, intermediate = translate_pair(span, source, middle)
            if not first_ok:
                return False, span
            return translate_pair(intermediate, middle, target)
        return translate_pair(span, source, target)

    terms = {} if warmup else cfg.get("sft_terms") or {}
    if warmup:
        return translate_span(text)
    ok, translated = _ui_text(text, source, target, terms, translate_span)
    if ok:
        return True, unicodedata.normalize('NFC', translated)
    return False, text
