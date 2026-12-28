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

    ok, translated = _translate_preserving_emoji(text, translate_span, None if warmup else cfg.get("sft_terms"))
    if ok:
        return True, unicodedata.normalize('NFC', translated)
    return False, text
