#!/usr/bin/env python
# -*- coding: utf-8 -*-
#
# uat_unity.py - UAT-Unity (Universal Auto Translator for Unity) - MODULO UNIFICADO.
#
# Pasta UAT-UNITY colada DENTRO da pasta do jogo:
#   Jogo/UAT-UNITY/
#       uat_unity.py            <- este arquivo (servidor + assistente + menu)
#       models/                 <- modelos Argos (baixados sob demanda)
#       unity_uat_config.json   <- config por jogo (source/target, porta)
#       Logs/                   <- logs do servidor
#
# Fluxo (plug-and-play):
#   1. Primeira execucao (sem BepInEx no jogo):
#        - detecta runtime (Mono/IL2CPP)
#        - baixa BepInEx (5 Mono ou 6 IL2CPP) + XUnity AutoTranslator do GitHub
#        - extrai no jogo e gera AutoTranslatorConfig.ini (CustomTranslate -> nosso server)
#        - wizard: pergunta idioma origem/destino -> baixa modelo Argos
#   2. Execucoes seguintes:
#        - menu: [ENTER] iniciar (sobe server + abre jogo)
#                [C] Configurar idiomas / baixar modelo
#                [M] Ver modelos instalados
#                [S] Subir/parar server
#                [Q] Sair
#
# Server: argostranslate DIRETAMENTE (um processo so, sem libretranslate separado).
# Fala o protocolo do XUnity AutoTranslator:
#   GET  /translate?text=...&from=...&to=...  -> texto traduzido (plain text)
#   POST /translate  (JSON {q/source, target}) -> {translatedText}  (compat LibreTranslate)
#   GET  /health  -> 200 (healthcheck)
#   GET  /?text=...&from=...&to=... -> compatibilidade com configs antigas
#
# Uso:
#   python uat_unity.py            # menu assistente (dev)
#   python uat_unity.py __server__ # sobe o server (bloqueia) - usado pelo .exe buildado
#
import os
import sys
import json
import time
import socket
import threading
import shutil
import subprocess
import zipfile
import hashlib
import struct
import tempfile
import urllib.request
import urllib.parse
import urllib.error
import http.server
import re as _re
import regex as _regex
from functools import lru_cache
import unicodedata

# Jogos japoneses/chineses frequentemente vivem em caminhos que nao cabem na
# pagina de codigo legada do CMD. Nunca deixe um print derrubar o launcher.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding='utf-8', errors='backslashreplace')
    except (AttributeError, OSError):
        pass

# =========================================================================
# PATHS  (UAT-UNITY vive DENTRO do jogo -> GAME_DIR = pai de UAT_DIR)
# =========================================================================
FROZEN = bool(getattr(sys, 'frozen', False))
if FROZEN:
    SELF_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:
    SELF_DIR = os.path.dirname(os.path.abspath(__file__))
UAT_DIR = os.path.abspath(os.environ.get('UAT_STATE_DIR') or SELF_DIR)

_LAUNCHER_EXES = {
    'lt.exe', 'uat-unity.exe', 'uat_unity.exe', 'python.exe', 'pythonw.exe',
    'unitycrashhandler32.exe', 'unitycrashhandler64.exe', 'bepinex.preloader.exe',
    'steam.exe', 'steamservice.exe', 'unins000.exe', 'uninstall.exe',
}

def _unity_root_score(path):
    """Pontua uma pasta sem alterar nada; evita confundir a pasta do pack com o jogo."""
    try:
        names = os.listdir(path)
    except OSError:
        return 0
    lowered = {name.lower(): name for name in names}
    data_dirs = [name for name in names
                 if name.lower().endswith('_data') and os.path.isdir(os.path.join(path, name))]
    game_exes = [name for name in names
                 if name.lower().endswith('.exe') and name.lower() not in _LAUNCHER_EXES]
    score = 0
    if data_dirs:
        score += 5
    if game_exes:
        score += 2
    if 'unityplayer.dll' in lowered:
        score += 4
    if 'gameassembly.dll' in lowered:
        score += 3
    if 'monobleedingedge' in lowered:
        score += 2
    for exe in game_exes:
        if any(d.lower() == os.path.splitext(exe)[0].lower() + '_data' for d in data_dirs):
            score += 5
            break
    return score

def _find_game_dir(base):
    override = os.environ.get('UAT_GAME_DIR', '').strip()
    if override:
        return os.path.abspath(override)
    candidates = []
    current = os.path.abspath(base)
    for _ in range(5):
        if current not in candidates:
            candidates.append(current)
        parent = os.path.dirname(current)
        if parent == current:
            break
        current = parent
    ranked = sorted(((_unity_root_score(path), -index, path)
                     for index, path in enumerate(candidates)), reverse=True)
    if ranked and ranked[0][0] >= 7:
        return ranked[0][2]
    # Layout documentado: <jogo>/uat-unity/lt.exe. Sem marcadores, nao inventa
    # um jogo acima de uma distribuicao colocada em outro lugar.
    if os.path.basename(base).lower().replace('_', '-') in ('uat-unity', 'uatunity'):
        return os.path.dirname(base)
    return base

GAME_DIR = _find_game_dir(UAT_DIR)
# O desktop usa uma biblioteca universal compartilhada entre Unity e Ren'Py.
# O pack portátil continua usando sua própria pasta quando a variável não existe.
PORTABLE_MODELS_DIR = os.path.abspath(
    os.environ.get('UAT_MODELS_DIR', '').strip() or os.path.join(UAT_DIR, 'models'))

def _is_ascii_path(path):
    try:
        os.path.abspath(path).encode('ascii')
        return True
    except UnicodeEncodeError:
        return False

def _runtime_models_dir(portable_dir):
    """Da aos componentes nativos do Argos um caminho ASCII no Windows.

    SentencePiece/CTranslate2 podem relatar NOT_FOUND para um arquivo existente
    quando qualquer pasta ancestral contem caracteres japoneses/chineses. Uma
    junction ASCII preserva os modelos dentro do pack sem duplicar dezenas de MB.
    """
    os.makedirs(portable_dir, exist_ok=True)
    if os.name != 'nt' or _is_ascii_path(portable_dir):
        return portable_dir

    digest = hashlib.sha256(os.path.normcase(os.path.abspath(portable_dir)).encode('utf-8')).hexdigest()[:16]
    roots = [os.environ.get('LOCALAPPDATA'), tempfile.gettempdir()]
    for root in roots:
        if not root or not _is_ascii_path(root):
            continue
        alias_parent = os.path.join(root, 'UAT-Unity', 'model-links', digest)
        alias = os.path.join(alias_parent, 'models')
        try:
            os.makedirs(alias_parent, exist_ok=True)
            if os.path.isdir(alias):
                try:
                    if os.path.samefile(alias, portable_dir):
                        return alias
                except OSError:
                    pass
                continue
            result = subprocess.run(
                ['cmd.exe', '/d', '/c', 'mklink', '/J', alias, portable_dir],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                check=False,
            )
            if result.returncode == 0 and os.path.isdir(alias):
                return alias
        except OSError:
            continue
    # Ultimo recurso: manter o caminho portatil. O validador do modelo exibira
    # um erro acionavel caso a biblioteca nativa dessa maquina rejeite Unicode.
    return portable_dir

MODELS_DIR = _runtime_models_dir(PORTABLE_MODELS_DIR)
PACKAGES_DIR = os.path.join(MODELS_DIR, 'argos-translate', 'packages')
LOGS_DIR = os.path.join(UAT_DIR, 'Logs')
CACHE_ZIP_DIR = os.path.join(UAT_DIR, '_cache_downloads')
CONFIG_PATH = os.path.join(UAT_DIR, 'unity_uat_config.json')
SERVER_LOG = os.path.join(LOGS_DIR, 'uat_server.log')
DEFAULT_PORT = 5001                            # XUnity aponta aqui (CustomTranslate)

os.makedirs(PACKAGES_DIR, exist_ok=True)
os.makedirs(LOGS_DIR, exist_ok=True)
os.makedirs(CACHE_ZIP_DIR, exist_ok=True)
# argostranslate le modelos desses env vars -> setar ANTES do import
os.environ['XDG_DATA_HOME'] = MODELS_DIR
os.environ['XDG_CONFIG_HOME'] = os.path.join(MODELS_DIR, 'config')
os.environ['XDG_CACHE_HOME'] = os.path.join(MODELS_DIR, 'cache')
os.environ['ARGOS_PACKAGES_DIR'] = PACKAGES_DIR
os.environ.setdefault('ARGOS_DEVICE_TYPE', 'cpu')
try:
    from minisbd import models as _msbd
    _msbd.cache_dir = os.environ.get('UAT_SBD_DIR') or os.path.join(MODELS_DIR, 'minisbd')
except Exception:
    pass
import argostranslate.package as _apackage
import argostranslate.translate as _atranslate
try:
    from langdetect import DetectorFactory as _DetectorFactory
    from langdetect import detect_langs as _detect_langs
    _DetectorFactory.seed = 0
except Exception:
    _detect_langs = None

# =========================================================================
# DOWNLOADS DO GITHUB (BepInEx + XUnity)
# =========================================================================
DEPENDENCIES = {
    ('Mono', 'x64'): {
        'bepinex': ('BepInEx 5.4.23.5 Mono x64',
            'https://github.com/BepInEx/BepInEx/releases/download/v5.4.23.5/BepInEx_win_x64_5.4.23.5.zip',
            '82f9878551030f54657792c0740d9d51a09500eeae1fba21106b0c441e6732c4'),
        'xunity': ('XUnity AutoTranslator 5.6.1 Mono',
            'https://github.com/bbepis/XUnity.AutoTranslator/releases/download/v5.6.1/XUnity.AutoTranslator-BepInEx-5.6.1.zip',
            'fbb7d1bbe2c7cc168da6dccbc500fb74786a85a548f52495c8a1592ac46407f5'),
    },
    ('Mono', 'x86'): {
        'bepinex': ('BepInEx 5.4.23.5 Mono x86',
            'https://github.com/BepInEx/BepInEx/releases/download/v5.4.23.5/BepInEx_win_x86_5.4.23.5.zip',
            '37651c79e40d6f909572a4f461ac25350bb3ef8fe7fbd29f1aa8791a33b84c82'),
        'xunity': ('XUnity AutoTranslator 5.6.1 Mono',
            'https://github.com/bbepis/XUnity.AutoTranslator/releases/download/v5.6.1/XUnity.AutoTranslator-BepInEx-5.6.1.zip',
            'fbb7d1bbe2c7cc168da6dccbc500fb74786a85a548f52495c8a1592ac46407f5'),
    },
    ('IL2CPP', 'x64'): {
        'bepinex': ('BepInEx 6.0.0-be.793 IL2CPP x64',
            'https://builds.bepinex.dev/projects/bepinex_be/793/BepInEx-Unity.IL2CPP-win-x64-6.0.0-be.793%2Bdbc82f0.zip',
            '5b63d7d0e92a2448ccd13b738ff95ff1cc1026c6d718555d4df8e6c824953ac4'),
        'xunity': ('XUnity AutoTranslator 5.6.1 IL2CPP',
            'https://github.com/bbepis/XUnity.AutoTranslator/releases/download/v5.6.1/XUnity.AutoTranslator-BepInEx-IL2CPP-5.6.1.zip',
            '9d6b26e9d4957459bdb64b6d4852edb39cd5e8d31c28e0a157cefd6510ada811'),
    },
    ('IL2CPP', 'x86'): {
        'bepinex': ('BepInEx 6.0.0-be.793 IL2CPP x86',
            'https://builds.bepinex.dev/projects/bepinex_be/793/BepInEx-Unity.IL2CPP-win-x86-6.0.0-be.793%2Bdbc82f0.zip',
            '6eb35cec828f16836674231b2ab4ab1db6c9953b7a11b34b8c8badba14218ed2'),
        'xunity': ('XUnity AutoTranslator 5.6.1 IL2CPP',
            'https://github.com/bbepis/XUnity.AutoTranslator/releases/download/v5.6.1/XUnity.AutoTranslator-BepInEx-IL2CPP-5.6.1.zip',
            '9d6b26e9d4957459bdb64b6d4852edb39cd5e8d31c28e0a157cefd6510ada811'),
    },
}

# =========================================================================
# CONFIG POR JOGO  (unity_uat_config.json dentro de UAT-UNITY/)
# =========================================================================
def load_config():
    try:
        with open(CONFIG_PATH, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except Exception:
        cfg = {}
    cfg.setdefault('source_language', 'en')
    cfg.setdefault('target_language', 'pt-BR')
    cfg.setdefault('languages_configured', False)
    cfg.setdefault('server', {'port': DEFAULT_PORT})
    return cfg

def save_config(cfg):
    cfg = dict(cfg)
    cfg.setdefault('server', {'port': DEFAULT_PORT})
    with open(CONFIG_PATH, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)

def server_port():
    return int(load_config().get('server', {}).get('port', DEFAULT_PORT))

# =========================================================================
# GERENCIAMENTO DE MODELOS ARGOS
# =========================================================================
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

def installed_models():
    '''dict {(src,tgt): {from,to,version}} dos pacotes Argos instalados.'''
    out = {}
    try:
        for pkg in _apackage.get_installed_packages():
            s = _argos_code(getattr(pkg, 'from_code', ''))
            t = _argos_code(getattr(pkg, 'to_code', ''))
            if s and t and _package_complete(pkg):
                out[(s, t)] = {'from': getattr(pkg, 'from_name', s),
                               'to': getattr(pkg, 'to_name', t),
                               'version': str(getattr(pkg, 'package_version', '?'))}
    except Exception:
        pass
    return out

def _package_complete(pkg):
    """Valida os componentes comuns aos formatos Argos antigos e atuais."""
    root = str(getattr(pkg, 'package_path', '') or '')
    if not root or not os.path.isdir(root):
        return False
    required = (
        os.path.join(root, 'metadata.json'),
        os.path.join(root, 'model', 'model.bin'),
    )
    tokenizer = (
        os.path.join(root, 'sentencepiece.model'),
        os.path.join(root, 'bpe.model'),
    )
    return (all(os.path.isfile(path) and os.path.getsize(path) > 0 for path in required)
            and any(os.path.isfile(path) and os.path.getsize(path) > 0
                    for path in tokenizer))

def _quarantine_incomplete_pair(src, tgt):
    """Move pacote quebrado para backup antes de reinstalar pelo Argos."""
    moved = False
    for pkg in list(_apackage.get_installed_packages()):
        if (_argos_code(getattr(pkg, 'from_code', '')),
                _argos_code(getattr(pkg, 'to_code', ''))) != (src, tgt):
            continue
        if _package_complete(pkg):
            continue
        root = str(getattr(pkg, 'package_path', '') or '')
        if not root or not os.path.isdir(root):
            continue
        backup_dir = os.path.join(UAT_DIR, 'Backups', 'models')
        os.makedirs(backup_dir, exist_ok=True)
        name = '{}-incompleto-{}'.format(os.path.basename(root), time.strftime('%Y%m%d-%H%M%S'))
        destination = os.path.join(backup_dir, name)
        suffix = 1
        while os.path.exists(destination):
            destination = os.path.join(backup_dir, name + '-{}'.format(suffix))
            suffix += 1
        shutil.move(root, destination)
        print('[AVISO] Modelo incompleto movido para: {}'.format(destination), flush=True)
        moved = True
    if moved:
        _refresh_argos()
    return moved

_session_pairs = {}

def _refresh_argos():
    '''Força recarregar a lista de idiomas instalados no argostranslate.'''
    _session_pairs.clear()
    try:
        _atranslate.installed_languages = _atranslate.get_installed_languages()
    except Exception:
        pass

def available_models(refresh=True):
    '''dict {(src,tgt): pkg} de pares diretos no catalogo Argos.'''
    out = {}
    try:
        if refresh and not os.environ.get('SFTRANSLATOR_MANAGED_RUNTIME'):
            _apackage.update_package_index()
        packages = (_apackage.get_installed_packages() if os.environ.get('SFTRANSLATOR_MANAGED_RUNTIME') else _apackage.get_available_packages())
        for pkg in packages:
            s = _argos_code(getattr(pkg, 'from_code', ''))
            t = _argos_code(getattr(pkg, 'to_code', ''))
            if s and t and s != t:
                out[(s, t)] = pkg
    except Exception:
        pass
    return out

def _language_names(packages):
    names = {'en': 'English', 'pt': 'Portugues', 'es': 'Spanish', 'fr': 'French',
             'de': 'German', 'ja': 'Japanese', 'ko': 'Korean', 'zh': 'Chinese',
             'it': 'Italian', 'ru': 'Russian'}
    for (s, t), pkg in packages.items():
        names[s] = getattr(pkg, 'from_name', None) or names.get(s, s)
        names[t] = getattr(pkg, 'to_name', None) or names.get(t, t)
    return names

def install_pair(src, tgt):
    '''Baixa + instala modelo Argos para o par (argos codes).'''
    src, tgt = _argos_code(src), _argos_code(tgt)
    if (src, tgt) in installed_models():
        return True
    _quarantine_incomplete_pair(src, tgt)
    av = available_models(refresh=True)
    pkg = av.get((src, tgt))
    if pkg is None:
        print('[ERRO] Nenhum modelo direto disponivel para {} -> {}.'.format(src, tgt), flush=True)
        return False
    print('[1/2] Baixando modelo {} -> {}...'.format(src, tgt), flush=True)
    try:
        downloaded = pkg.download()
    except TypeError:
        downloaded = pkg.download(None)
    except Exception as e:
        print('[ERRO] download: {}'.format(e), flush=True)
        return False
    print('[2/2] Instalando modelo...', flush=True)
    try:
        _apackage.install_from_path(downloaded)
    except Exception as e:
        print('[ERRO] install: {}'.format(e), flush=True)
        return False
    _refresh_argos()
    ok = (src, tgt) in installed_models()
    print(('OK' if ok else 'FALHOU') + ' instalar modelo.', flush=True)
    return ok

def validate_pair(src, tgt):
    """Carrega o modelo e aquece o segmentador; baixa recursos auxiliares se faltarem."""
    src, tgt = _argos_code(src), _argos_code(tgt)
    if (src, tgt) not in installed_models():
        return False
    print('[validacao] Preparando motor {} -> {}...'.format(src, tgt), flush=True)
    try:
        _refresh_argos()
        languages = {language.code: language for language in _atranslate.get_installed_languages()}
        source = languages.get(src)
        target = languages.get(tgt)
        translation = source.get_translation(target) if source and target else None
        if translation is None:
            raise RuntimeError('Argos nao criou o tradutor para o par')
        translation.translate('UAT translation test')
        print('[OK] Modelo e recursos auxiliares prontos.', flush=True)
        return True
    except Exception as error:
        print('[ERRO] Falha ao validar {} -> {}: {}'.format(src, tgt, error), flush=True)
        return False

def cache_size():
    total = 0
    for dp, _d, fs in os.walk(MODELS_DIR):
        for f in fs:
            try:
                total += os.path.getsize(os.path.join(dp, f))
            except Exception:
                pass
    return total

def cache_path():
    return MODELS_DIR

# =========================================================================
# TRADUCAO (backend Argos direto)
# =========================================================================
_translate_lock = threading.Lock()
_language_mismatch_warnings = set()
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

def _ensure_pair_loaded(src, tgt):
    src, tgt = _argos_code(src), _argos_code(tgt)
    if (src, tgt) not in installed_models():
        if os.environ.get('SFTRANSLATOR_MANAGED_RUNTIME'):
            return False
        install_pair(src, tgt)
        _refresh_argos()
    return (src, tgt) in installed_models()

def _translate_pair(text, source, target):
    """Traduz um par Argos já selecionado; informa se a etapa foi concluída."""
    # The managed server runs for one game. Reuse the exact same model per pair.
    managed = os.environ.get("SFTRANSLATOR_UNITY_SESSION") == "1"
    key = (source, target)
    translation = _session_pairs.get(key) if managed else None
    if translation is None:
        if not _ensure_pair_loaded(source, target):
            _log('[translate] modelo ausente: {} -> {}'.format(source, target))
            return False, text
        langs = {language.code: language for language in _atranslate.get_installed_languages()}
        translation = langs[source].get_translation(langs[target]) if source in langs and target in langs else None
        if translation is None:
            _log('[translate] par indisponível: {} -> {}'.format(source, target))
            return False, text
        if managed:
            _session_pairs[key] = translation
    return True, translation.translate(text)

def translate_text(text, from_code, to_code, *, warmup=False):
    '''Traduz diretamente ou em cadeia, sempre no mesmo processo Argos.'''
    if not text:
        return ''
    text = unicodedata.normalize('NFC', text)
    cfg = load_config()
    source = _argos_code(cfg.get('source_language', 'en') if from_code in ('auto', '', None) else from_code)
    target = _argos_code(to_code)
    try:
        with _translate_lock:
            if _source_script_mismatch(text, source):
                key = text[:80]
                if key not in _language_mismatch_warnings and len(_language_mismatch_warnings) < 10:
                    _language_mismatch_warnings.add(key)
                    _log('[translate] texto CJK recebido no fluxo EN -> {}. Corrija o idioma original no editor; texto preservado.'.format(target))
                return text
            def translate_span(span):
                if cfg.get('flow_mode') == 'chain':
                    middle = _argos_code(cfg.get('intermediate_language', 'en'))
                    first_ok, intermediate = _translate_pair(span, source, middle)
                    if not first_ok:
                        return False, span
                    return _translate_pair(intermediate, middle, target)
                return _translate_pair(span, source, target)

            ok, translated = _translate_preserving_emoji(text, translate_span, None if warmup else cfg.get("sft_terms"))
            if ok:
                return unicodedata.normalize('NFC', translated)
            if not warmup:
                _log('[METRIC] failed_words={}'.format(len(text.split())))
            return text
    except Exception as error:
        if not warmup:
            _log('[METRIC] failed_words={}'.format(len(text.split())))
        _log('[translate] erro: {}'.format(error))
        return text

# =========================================================================
# LOG
# =========================================================================
def _log(msg):
    try:
        ts = time.strftime('%H:%M:%S')
        line = '[{}] {}'.format(ts, msg)
        with open(SERVER_LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except Exception:
        pass
    print(msg, flush=True)

# =========================================================================
# SERVIDOR HTTP (XUnity CustomTranslate + compat LibreTranslate)
# =========================================================================
class _Handler(http.server.BaseHTTPRequestHandler):
    server_version = 'UAT-Unity/1.0'

    def log_message(self, fmt, *args):
        pass

    def _send(self, code, body, ctype='text/plain; charset=utf-8'):
        data = body.encode('utf-8') if isinstance(body, str) else body
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        try:
            self.wfile.write(data)
        except Exception:
            pass

    def do_OPTIONS(self):
        self._send(204, b'')

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in ('/', '/translate'):
            q = urllib.parse.parse_qs(parsed.query)
            text = q.get('text', [None])[0]
            frm = q.get('from', ['auto'])[0]
            to = q.get('to', [None])[0]
            # O XUnity CustomTranslate acrescenta os parametros GET diretamente
            # a URL configurada. Aceitar a raiz com parametros corrige instalacoes
            # antigas que receberam apenas http://127.0.0.1:PORT como Url.
            if parsed.path == '/' and not text and not to:
                self._send(200, 'ok')
                return
            if not text or not to:
                self._send(400, 'Missing text or target language')
                return
            started = time.perf_counter()
            translated = translate_text(text, frm, to)
            _log('[METRIC] latency_ms={}'.format(round((time.perf_counter() - started) * 1000)))
            _log('[TRAD] {} -> {} | {} => {}'.format(
                frm, to, str(text).replace('\n', ' ')[:180],
                str(translated).replace('\n', ' ')[:180]))
            if translated and translated != text:
                _log('[METRIC] words={}'.format(len(str(translated).split())))
            self._send(200, translated)
            return
        if parsed.path == '/health':
            self._send(200, 'ok')
            return
        self._send(404, 'Not Found')

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != '/translate':
            self._send(404, 'Not Found')
            return
        length = int(self.headers.get('Content-Length', 0) or 0)
        raw = self.rfile.read(length) if length else b''
        try:
            payload = json.loads(raw.decode('utf-8')) if raw else {}
        except Exception:
            payload = {}
        if not payload:
            ctype = self.headers.get('Content-Type', '')
            if 'application/x-www-form-urlencoded' in ctype:
                payload = urllib.parse.parse_qs(raw.decode('utf-8'))
                payload = {k: v[0] for k, v in payload.items()}
        text = payload.get('q') or payload.get('text')
        frm = payload.get('source') or payload.get('from') or 'auto'
        to = payload.get('target') or payload.get('to')
        if not text or not to:
            self._send(400, json.dumps({'error': 'Missing text or target language'}), ctype='application/json')
            return
        started = time.perf_counter()
        translated = translate_text(text, frm, to)
        _log('[METRIC] latency_ms={}'.format(round((time.perf_counter() - started) * 1000)))
        _log('[TRAD] {} -> {} | {} => {}'.format(
            frm, to, str(text).replace('\n', ' ')[:180],
            str(translated).replace('\n', ' ')[:180]))
        if translated and translated != text:
            _log('[METRIC] words={}'.format(len(str(translated).split())))
        self._send(200, json.dumps({'translatedText': translated}), ctype='application/json')

class _Srv(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def handle_error(self, request, client_address):
        # NW.js fecha conexões ao trocar de cena ou encerrar o jogo. Isso não é
        # falha do motor de tradução e não precisa de traceback no console.
        if isinstance(sys.exc_info()[1], (ConnectionResetError, ConnectionAbortedError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)

_server = None
_server_lock = threading.Lock()

def _port_in_use(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(1)
        return s.connect_ex(('127.0.0.1', port)) == 0

def server_ready(timeout=1.5):
    port = server_port()
    try:
        urllib.request.urlopen('http://127.0.0.1:{}/health'.format(port), timeout=timeout).close()
        return True
    except Exception:
        return False

def start_server(cb=None):
    global _server
    port = server_port()
    with _server_lock:
        if _server is not None:
            return True
        if _port_in_use(port):
            if server_ready():
                _log('Servidor UAT ja responde na porta {}.'.format(port))
                if cb:
                    cb()
                return True
            _log('ERRO: porta {} ocupada por outro processo.'.format(port))
            return False
        _server = _Srv(('127.0.0.1', port), _Handler)
        threading.Thread(target=_server.serve_forever, daemon=True).start()
        _log('Servidor UAT ouvindo em 127.0.0.1:{}.'.format(port))
        if cb:
            threading.Thread(target=cb, daemon=True).start()
        return True

def stop_server():
    global _server
    with _server_lock:
        if _server is not None:
            try:
                _server.shutdown()
            except Exception:
                pass
            try:
                _server.server_close()
            except Exception:
                pass
            _server = None
            _log('Servidor parado.')

def _run_server_forever():
    '''Modo __server__: sobe e fica de pe (para build exe / isolado).'''
    start_server()
    _log('[METRIC] failed_words=0')
    if os.environ.get("SFTRANSLATOR_UNITY_SESSION") == "1":
        cfg = load_config()
        source = cfg.get("source_language", "en")
        example = "おはようございます。" if source == "ja" else "Good morning."
        translate_text(example, source, cfg.get("target_language", "pb"), warmup=True)
    _log('Modo servidor. Ctrl+C para parar. Porta {}.'.format(server_port()))
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        stop_server()

# =========================================================================
# DETECCAO DE JOGO / RUNTIME
# =========================================================================
def game_name():
    return os.path.basename(GAME_DIR.rstrip(os.sep)) or 'jogo'

def _candidate_game_exes():
    try:
        exes = [os.path.join(GAME_DIR, name) for name in os.listdir(GAME_DIR)
                if name.lower().endswith('.exe') and name.lower() not in _LAUNCHER_EXES]
    except OSError:
        return []
    def rank(path):
        stem = os.path.splitext(os.path.basename(path))[0]
        matching_data = os.path.isdir(os.path.join(GAME_DIR, stem + '_Data'))
        suspicious = any(word in stem.lower() for word in
                         ('crash', 'unins', 'uninstall', 'launcher', 'reporter', 'server'))
        return (not matching_data, suspicious, len(stem), stem.lower())
    return sorted(exes, key=rank)

def find_game_exe():
    exes = _candidate_game_exes()
    return exes[0] if exes else None

def _data_dir_for_exe(exe):
    if exe:
        exact = os.path.join(GAME_DIR, os.path.splitext(os.path.basename(exe))[0] + '_Data')
        if os.path.isdir(exact):
            return exact
    try:
        candidates = [os.path.join(GAME_DIR, name) for name in os.listdir(GAME_DIR)
                      if name.lower().endswith('_data') and os.path.isdir(os.path.join(GAME_DIR, name))]
    except OSError:
        candidates = []
    return sorted(candidates)[0] if candidates else None

def _pe_arch(path):
    """Le somente o cabecalho PE; retorna x86, x64 ou Unknown."""
    if not path or not os.path.isfile(path):
        return 'Unknown'
    try:
        with open(path, 'rb') as f:
            if f.read(2) != b'MZ':
                return 'Unknown'
            f.seek(0x3c)
            pe_offset = struct.unpack('<I', f.read(4))[0]
            f.seek(pe_offset)
            if f.read(4) != b'PE\x00\x00':
                return 'Unknown'
            machine = struct.unpack('<H', f.read(2))[0]
        return {0x014c: 'x86', 0x8664: 'x64', 0xaa64: 'arm64'}.get(machine, 'Unknown')
    except (OSError, EOFError, struct.error):
        return 'Unknown'

_UNITY_VERSION_PATTERN = _re.compile(rb'(?<!\d)(?:6000|20\d{2}|[3-9])\.\d+\.\d+[abfp]\d+(?!\d)')

def _unity_version(data_dir):
    if not data_dir:
        return None
    for name in ('globalgamemanagers', 'data.unity3d'):
        path = os.path.join(data_dir, name)
        try:
            with open(path, 'rb') as f:
                sample = f.read(2 * 1024 * 1024)
            match = _UNITY_VERSION_PATTERN.search(sample)
            if match:
                return match.group(0).decode('ascii')
        except OSError:
            continue
    # Some builds omit the editor version from globalgamemanagers. The managed
    # assembly can still contain it; avoid guessing from the game's file name.
    path = os.path.join(data_dir, 'Managed', 'UnityEngine.CoreModule.dll')
    try:
        with open(path, 'rb') as f:
            match = _UNITY_VERSION_PATTERN.search(f.read(8 * 1024 * 1024))
        if match:
            return match.group(0).decode('ascii')
    except OSError:
        pass
    return None

def _bepinex_cfg_encoding(raw):
    if raw.startswith(b'\xef\xbb\xbf'):
        return 'utf-8-sig'
    if raw.startswith(b'\xff\xfe'):
        return 'utf-16'
    if raw.startswith(b'\xfe\xff'):
        return 'utf-16'
    try:
        raw.decode('utf-8')
        return 'utf-8'
    except UnicodeDecodeError:
        return 'cp1252'

def _patch_bepinex_entrypoint(text, entrypoint):
    newline = '\r\n' if '\r\n' in text else '\n'
    lines = text.splitlines(keepends=True)
    section = _re.compile(r'^\s*\[\s*Preloader\.Entrypoint\s*\]\s*(?:[;#].*)?$', _re.I)
    section_header = _re.compile(r'^\s*\[[^]]+\]')
    values = {'assembly': 'UnityEngine.CoreModule.dll', 'type': entrypoint, 'method': '.cctor'}
    first = next((i for i, line in enumerate(lines) if section.match(line.rstrip('\r\n'))), None)
    if first is None:
        prefix = '' if not text or text.endswith(('\n', '\r')) else newline
        return text + prefix + '[Preloader.Entrypoint]' + newline + ''.join(
            '{} = {}{}'.format(key.title(), value, newline) for key, value in values.items())
    end = next((i for i in range(first + 1, len(lines)) if section_header.match(lines[i])), len(lines))
    seen = set()
    for i in range(first + 1, end):
        match = _re.match(r'^(\s*)(Assembly|Type|Method)(\s*=\s*)([^\r\n;#]*)(.*)$', lines[i], _re.I)
        if not match:
            continue
        key = match.group(2).lower()
        if key in seen:
            continue
        seen.add(key)
        ending = '\r\n' if lines[i].endswith('\r\n') else '\n' if lines[i].endswith('\n') else ''
        suffix = match.group(4)[len(match.group(4).rstrip()):] + match.group(5).rstrip('\r\n')
        lines[i] = '{}{}{}{}{}{}'.format(match.group(1), match.group(2), match.group(3), values[key], suffix, ending)
    missing = [key for key in values if key not in seen]
    if missing:
        if end and not lines[end - 1].endswith(('\n', '\r')):
            lines[end - 1] += newline
        lines[end:end] = ['{} = {}{}'.format(key.title(), values[key], newline) for key in missing]
    return ''.join(lines)

def ensure_mono_entrypoint(game_dir, info=None, override=None):
    """Use the later BepInEx 5 entrypoint for Unity 6 Mono only."""
    info = info or detect_game()
    if info.get('runtime') != 'Mono':
        return None
    version = info.get('unity_version')
    forced = (override or os.environ.get('UAT_MONO_ENTRYPOINT') or '').strip().lower()
    if forced and forced not in ('application', 'monobehaviour'):
        raise ValueError('mono-entrypoint deve ser application ou monobehaviour')
    entrypoint = 'MonoBehaviour' if forced == 'monobehaviour' else 'Application' if forced else (
        'MonoBehaviour' if version and int(version.split('.', 1)[0]) >= 6000 else None)
    if not entrypoint:
        print('[INFO] Unity {}: entrypoint existente mantido.'.format(version or 'desconhecido'), flush=True)
        return None
    cfg_path = os.path.join(game_dir, 'BepInEx', 'config', 'BepInEx.cfg')
    if not os.path.isdir(os.path.join(game_dir, 'BepInEx')):
        return None
    try:
        with open(cfg_path, 'rb') as file:
            raw = file.read()
    except FileNotFoundError:
        raw = b''
    encoding = _bepinex_cfg_encoding(raw)
    updated = _patch_bepinex_entrypoint(raw.decode(encoding), entrypoint).encode(encoding)
    if updated != raw:
        os.makedirs(os.path.dirname(cfg_path), exist_ok=True)
        # Replace atomically so an interrupted launch cannot truncate the config.
        temp_path = cfg_path + '.uat.tmp'
        try:
            with open(temp_path, 'wb') as file:
                file.write(updated)
            os.replace(temp_path, cfg_path)
        finally:
            if os.path.exists(temp_path):
                os.remove(temp_path)
    print('[INFO] Unity {} | BepInEx Mono entrypoint: {} | {}'.format(
        version or 'desconhecido', entrypoint, cfg_path), flush=True)
    return cfg_path

def detect_game():
    exe = find_game_exe()
    data_dir = _data_dir_for_exe(exe)
    managed = os.path.join(data_dir, 'Managed') if data_dir else ''
    assembly = os.path.join(managed, 'Assembly-CSharp.dll') if managed else ''
    metadata = os.path.join(data_dir, 'il2cpp_data', 'Metadata', 'global-metadata.dat') if data_dir else ''
    gameassembly = os.path.join(GAME_DIR, 'GameAssembly.dll')
    mono_dir = os.path.join(GAME_DIR, 'MonoBleedingEdge')

    mono_signals = [os.path.isfile(assembly), os.path.isdir(mono_dir)]
    il2cpp_signals = [os.path.isfile(gameassembly), os.path.isfile(metadata)]
    if all(il2cpp_signals):
        runtime = 'IL2CPP'
        confidence = 'alta'
    elif all(mono_signals):
        runtime = 'Mono'
        confidence = 'alta'
    elif any(il2cpp_signals) and not any(mono_signals):
        runtime = 'IL2CPP'
        confidence = 'media'
    elif any(mono_signals) and not any(il2cpp_signals):
        runtime = 'Mono'
        confidence = 'media'
    else:
        runtime = 'Unknown'
        confidence = 'baixa'

    arch_target = gameassembly if runtime == 'IL2CPP' and os.path.isfile(gameassembly) else exe
    return {
        'valid': bool(exe and data_dir and _unity_root_score(GAME_DIR) >= 7),
        'game_dir': GAME_DIR,
        'exe': exe,
        'data_dir': data_dir,
        'runtime': runtime,
        'architecture': _pe_arch(arch_target),
        'unity_version': _unity_version(data_dir),
        'confidence': confidence,
        'signals': {
            'assembly_csharp': bool(assembly and os.path.isfile(assembly)),
            'mono_bleeding_edge': os.path.isdir(mono_dir),
            'game_assembly': os.path.isfile(gameassembly),
            'global_metadata': bool(metadata and os.path.isfile(metadata)),
        },
    }

def detect_runtime():
    info = detect_game()
    return info['runtime'], info['signals']['mono_bleeding_edge']

def _xunity_dlls():
    # Nao usar glob: nomes de jogos frequentemente contem [] e outros caracteres
    # que glob interpreta como metacaracteres.
    found = []
    root_dir = os.path.join(GAME_DIR, 'BepInEx')
    try:
        for root, _dirs, files in os.walk(root_dir):
            for name in files:
                lowered = name.lower()
                if lowered.endswith('.dll') and 'autotranslator' in lowered:
                    found.append(os.path.join(root, name))
    except OSError:
        pass
    return found

def _existing_bepinex_runtime():
    core = os.path.join(GAME_DIR, 'BepInEx', 'core')
    variants = []
    for name, runtime, generation in (
        ('BepInEx.dll', 'Mono', 5),
        ('BepInEx.Unity.Mono.dll', 'Mono', 6),
        ('BepInEx.Unity.IL2CPP.dll', 'IL2CPP', 6),
    ):
        if os.path.isfile(os.path.join(core, name)):
            variants.append((runtime, generation))
    return variants[0] if len(variants) == 1 else ('Ambiguo', 0) if variants else (None, None)


def _xunity_runtime():
    plugin = os.path.join(GAME_DIR, 'BepInEx', 'plugins', 'XUnity.AutoTranslator')
    core = os.path.join(plugin, 'XUnity.AutoTranslator.Plugin.Core.dll')
    mono = os.path.join(plugin, 'XUnity.AutoTranslator.Plugin.BepInEx.dll')
    il2cpp = os.path.join(plugin, 'XUnity.AutoTranslator.Plugin.BepInEx-IL2CPP.dll')
    common = os.path.join(GAME_DIR, 'BepInEx', 'core', 'XUnity.Common.dll')
    custom = os.path.join(plugin, 'Translators', 'CustomTranslate.dll')
    redirector = os.path.join(GAME_DIR, 'BepInEx', 'plugins', 'XUnity.ResourceRedirector')
    if not all(os.path.isfile(path) for path in (core, common, custom)):
        return None
    if os.path.isfile(mono) and not os.path.isfile(il2cpp) and os.path.isfile(
            os.path.join(redirector, 'XUnity.ResourceRedirector.BepInEx.dll')):
        return 'Mono'
    if os.path.isfile(il2cpp) and not os.path.isfile(mono) and os.path.isfile(
            os.path.join(redirector, 'XUnity.ResourceRedirector.BepInEx-IL2CPP.dll')):
        return 'IL2CPP'
    return None

def installation_status(info=None):
    info = info or detect_game()
    runtime = info.get('runtime')
    existing, generation = _existing_bepinex_runtime()
    xunity_runtime = _xunity_runtime()
    return {
        'bepinex': existing in ('Mono', 'IL2CPP'),
        'bepinex_runtime': existing,
        'bepinex_generation': generation,
        'bepinex_present': os.path.exists(os.path.join(GAME_DIR, 'BepInEx')),
        'runtime_match': not existing or runtime == 'Unknown' or existing == runtime,
        'xunity': bool(xunity_runtime),
        'xunity_runtime': xunity_runtime,
        'xunity_present': bool(_xunity_dlls()) or os.path.exists(os.path.join(GAME_DIR, 'BepInEx', 'plugins', 'XUnity.AutoTranslator')),
        'config': os.path.isfile(os.path.join(GAME_DIR, 'BepInEx', 'config', 'AutoTranslatorConfig.ini')),
    }

def is_first_run():
    status = installation_status()
    return not (status['bepinex'] and status['xunity'] and status['runtime_match']
                and status['bepinex_runtime'] == status['xunity_runtime']
                and status['bepinex_generation'] == (5 if status['bepinex_runtime'] == 'Mono' else 6))

# =========================================================================
# DOWNLOAD + EXTRACAO
# =========================================================================
def _sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        while True:
            block = f.read(1024 * 1024)
            if not block:
                break
            digest.update(block)
    return digest.hexdigest()

def _valid_download(path, expected_sha256=None):
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        return False
    try:
        with zipfile.ZipFile(path, 'r') as z:
            if z.testzip() is not None:
                return False
    except (OSError, zipfile.BadZipFile):
        return False
    return not expected_sha256 or _sha256(path).lower() == expected_sha256.lower()

def download_file(url, dest, label='arquivo', expected_sha256=None):
    if _valid_download(dest, expected_sha256):
        print('[cache] {} ja baixado e valido.'.format(label), flush=True)
        return dest
    part = dest + '.part'
    last_error = None
    for attempt in range(1, 4):
        try:
            if os.path.exists(part):
                os.remove(part)
            req = urllib.request.Request(url, headers={'User-Agent': 'UAT-Unity/2.0'})
            print('[download {}/3] {} ...'.format(attempt, label), flush=True)
            with urllib.request.urlopen(req, timeout=600) as response:
                total = int(response.headers.get('Content-Length', 0) or 0)
                got = 0
                last_percent = -5
                with open(part, 'wb') as f:
                    while True:
                        block = response.read(131072)
                        if not block:
                            break
                        f.write(block)
                        got += len(block)
                        if total:
                            percent = got * 100 // total
                            if percent >= last_percent + 5 or percent == 100:
                                sys.stdout.write('\r  {} {}%'.format(label, percent))
                                sys.stdout.flush()
                                last_percent = percent
            if total and got != total:
                raise IOError('download incompleto: {} de {} bytes'.format(got, total))
            if expected_sha256 and _sha256(part).lower() != expected_sha256.lower():
                raise IOError('SHA-256 invalido para {}'.format(label))
            if not _valid_download(part, expected_sha256):
                raise IOError('ZIP invalido para {}'.format(label))
            os.replace(part, dest)
            print('\n[OK] {} ({})'.format(label, _fmt_size(got)), flush=True)
            return dest
        except Exception as error:
            last_error = error
            try:
                os.remove(part)
            except OSError:
                pass
            if attempt < 3:
                print('[AVISO] {}. Tentando novamente...'.format(error), flush=True)
                time.sleep(attempt)
    raise RuntimeError('falha ao baixar {}: {}'.format(label, last_error))

def _extract_safe(zip_path, dest):
    """Extrai ZIP impedindo caminhos que escapem do destino."""
    root = os.path.abspath(dest)
    with zipfile.ZipFile(zip_path, 'r') as z:
        for member in z.infolist():
            target = os.path.abspath(os.path.join(root, member.filename))
            try:
                safe = os.path.commonpath([root, target]) == root
            except ValueError:
                safe = False
            if not safe:
                raise RuntimeError('caminho inseguro no ZIP: {}'.format(member.filename))
        z.extractall(root)

def _copy_missing_only(stages, destination):
    """Preflight all files before copying; never replace an existing mod or loader."""
    planned = []
    seen = {}
    destination_real = os.path.realpath(destination)
    for stage in stages:
        for root, _dirs, files in os.walk(stage):
            for name in files:
                source = os.path.join(root, name)
                relative = os.path.relpath(source, stage)
                target = os.path.join(destination, relative)
                if os.path.commonpath((destination_real, os.path.realpath(target))) != destination_real:
                    raise RuntimeError('destino fora da pasta do jogo: {}'.format(target))
                key = os.path.normcase(os.path.abspath(target))
                if key in seen:
                    if _sha256(source) != _sha256(seen[key]):
                        raise RuntimeError('pacotes fornecem versoes diferentes de {}'.format(relative))
                    continue
                seen[key] = source
                parent = os.path.dirname(target)
                while os.path.normcase(parent) != os.path.normcase(destination):
                    if os.path.lexists(parent) and not os.path.isdir(parent):
                        raise RuntimeError('pasta de destino ocupada por arquivo: {}'.format(parent))
                    parent = os.path.dirname(parent)
                if os.path.lexists(target):
                    if not os.path.isfile(target) or _sha256(source) != _sha256(target):
                        raise RuntimeError('arquivo existente diferente: {}. Nenhum arquivo foi substituido; '
                                           'repare a instalacao manualmente antes de continuar.'.format(target))
                else:
                    planned.append((source, target))
    created = []
    created_dirs = []
    try:
        for source, target in planned:
            parent = os.path.dirname(target)
            missing_dirs = []
            while not os.path.isdir(parent):
                missing_dirs.append(parent)
                parent = os.path.dirname(parent)
            for directory in reversed(missing_dirs):
                os.mkdir(directory)
                created_dirs.append(directory)
            created.append(target)
            shutil.copy2(source, target)
    except OSError:
        for target in reversed(created):
            try:
                os.remove(target)
            except OSError:
                pass
        for directory in reversed(created_dirs):
            try:
                os.rmdir(directory)
            except OSError:
                pass
        raise
    return len(planned)

_PRE2_LIBCPP2IL_SHA256 = 'ce7841d374afe0138d337c366a9d63900f0f767d9e0bfd24b8fdfc48af3eecd5'

def _il2cpp_metadata_version(info):
    path = os.path.join(info.get('data_dir') or '', 'il2cpp_data', 'Metadata', 'global-metadata.dat')
    try:
        with open(path, 'rb') as file:
            header = file.read(8)
        magic, version = struct.unpack('<II', header)
        return version if magic == 0xFAB11BAF else None
    except (OSError, struct.error):
        return None

# be.793 rejects metadata above 106. Upgrade the entire interop stack together.
_BE794_SHA256 = {
    'x64': '0db23e255f957d8c8e1eb5fa4c3a02487b14b9440eb2864abf30e9ec76ca1f60',
    'x86': '926a28ee84976c8c26a45a3dbc706f5ae8abdd019dd0ed6bd3f1beafc1e6bfdc',
}
_BE793_LIB = 'dd3bd5417cac3fd203b906a90dbae6719136e61f43c2b4eed55f56242bb10a14'

def _requires_794(metadata, unity_version):
    import re
    match = re.match(r'^(\d+)\.(\d+)', unity_version or '')
    # 793 generates duplicate <>O types on 6000.4 / v39 (UnityEngine.CoreModule).
    version = tuple(map(int, match.groups())) if match else (0, 0)
    return (metadata or 0) > 106 or version >= (6000, 6) or (metadata == 39 and version == (6000, 4))

def _loader_manifest(runtime, architecture, metadata, unity_version):
    base = DEPENDENCIES[runtime, architecture]
    hashes = _BE794_SHA256
    # Only the desktop's install command supplies the verified dependency table.
    if os.environ.get("SFT_VERIFIED_LOADERS"):
        catalog = json.loads(os.environ["SFT_VERIFIED_LOADERS"])
        packages = catalog["packages"][runtime + "-" + architecture]
        base = {key: tuple(packages[key]) for key in ("bepinex", "xunity")}
        hashes = catalog["be794"]
    if runtime != 'IL2CPP' or not _requires_794(metadata, unity_version):
        return base
    return dict(base, bepinex=(
        'BepInEx 6.0.0-be.794 IL2CPP ' + architecture,
        'https://builds.bepinex.dev/projects/bepinex_be/794/'
        'BepInEx-Unity.IL2CPP-win-' + architecture + '-6.0.0-be.794%2B54792c7.zip',
        hashes[architecture]))

def _managed_il2cpp_upgrade_needed(runtime, status, cfg, metadata_version, unity_version=None):
    installed = cfg.get('installation', {})
    label = installed.get('bepinex', '')
    if runtime != 'IL2CPP' or not status['bepinex'] or not status['runtime_match']:
        return False
    modern = _requires_794(metadata_version, unity_version)
    if modern:
        lib = os.path.join(GAME_DIR, 'BepInEx', 'core', 'LibCpp2IL.dll')
        if os.path.isfile(lib) and _sha256(lib) == _BE793_LIB:
            if installed.get('runtime') != 'IL2CPP' or not label.startswith('BepInEx 6.0.0-be.793 IL2CPP'):
                raise RuntimeError('BepInEx 793 externo incompatível com este Unity. Atualize para 794. Arquivos preservados.')
            return True
    if not modern and (metadata_version is None or metadata_version <= 29):
        return False
    if installed.get('runtime') == 'IL2CPP' and label.startswith('BepInEx 6.0.0-pre.2 IL2CPP'):
        return True
    # A previous SFTranslator version may have installed the loader before a
    # per-game installation record existed. Match the exact old bundled DLL.
    old_lib = os.path.join(GAME_DIR, 'BepInEx', 'core', 'LibCpp2IL.dll')
    return os.path.isfile(old_lib) and _sha256(old_lib) == _PRE2_LIBCPP2IL_SHA256

def _upgrade_managed_il2cpp(stage):
    """Replace only loader-owned files, keeping game plugins, configs and translations."""
    core = os.path.join(stage, 'BepInEx', 'core')
    if not os.path.isfile(os.path.join(core, 'BepInEx.Unity.IL2CPP.dll')) or not os.path.isfile(os.path.join(stage, 'winhttp.dll')):
        raise RuntimeError('pacote BepInEx IL2CPP incompleto; jogo preservado')
    relative_files = []
    for owned_dir in (core, os.path.join(stage, 'dotnet')):
        for root, _dirs, files in os.walk(owned_dir):
            for name in files:
                relative_files.append(os.path.relpath(os.path.join(root, name), stage))
    relative_files += ['winhttp.dll', '.doorstop_version']
    backup = os.path.join(UAT_DIR, 'Backups', 'BepInEx-IL2CPP-' + time.strftime('%Y%m%d-%H%M%S'))
    os.makedirs(backup, exist_ok=False)
    replaced = []
    try:
        for relative in relative_files:
            source = os.path.join(stage, relative)
            if not os.path.isfile(source):
                continue
            target = os.path.join(GAME_DIR, relative)
            if os.path.lexists(target) and not os.path.isfile(target):
                raise RuntimeError('arquivo do loader ocupado por pasta: {}'.format(target))
            previous = os.path.join(backup, relative)
            if os.path.isfile(target):
                os.makedirs(os.path.dirname(previous), exist_ok=True)
                shutil.copy2(target, previous)
            os.makedirs(os.path.dirname(target), exist_ok=True)
            replaced.append((target, previous))
            shutil.copy2(source, target)
    except Exception:
        for target, previous in reversed(replaced):
            if os.path.isfile(previous):
                shutil.copy2(previous, target)
            else:
                os.remove(target)
        raise
    print('[INFO] BepInEx IL2CPP atualizado; backup em {}. Plugins e configuracoes preservados.'.format(backup), flush=True)
    return backup

# =========================================================================
# AutoTranslatorConfig.ini  (minimal -> XUnity expande no primeiro run)
# =========================================================================
MINIMAL_AT_INI = (
    '[Service]\n'
    'Endpoint=CustomTranslate\n'
    'FallbackEndpoint=GoogleTranslateV2\n'
    '\n'
    '[General]\n'
    'Language=pt-BR\n'
    'FromLanguage=en\n'
    '\n'
    '[Custom]\n'
    'Url=http://127.0.0.1:5001/translate\n'
    'EnableShortDelay=False\n'
    'DisableSpamChecks=False\n'
    '\n'
    '[Migrations]\n'
    'Enable=True\n'
    'Tag=5.6.1\n'
)

def _set_ini(content, section, key, value):
    lines = content.splitlines()
    start = None
    end = len(lines)
    for index, line in enumerate(lines):
        heading = line.strip()
        if heading.startswith('[') and heading.endswith(']'):
            if start is not None:
                end = index
                break
            if heading[1:-1].casefold() == section.casefold():
                start = index
    if start is None:
        lines.extend(['', '[{}]'.format(section), '{}={}'.format(key, value)])
    else:
        for index in range(start + 1, end):
            current = lines[index].strip()
            if '=' in current and current.split('=', 1)[0].strip().casefold() == key.casefold():
                lines[index] = '{}={}'.format(key, value)
                break
        else:
            lines.insert(end, '{}={}'.format(key, value))
    return '\n'.join(lines).rstrip() + '\n'

def patch_autotranslator_ini(src, tgt):
    cfg_dir = os.path.join(GAME_DIR, 'BepInEx', 'config')
    os.makedirs(cfg_dir, exist_ok=True)
    ini = os.path.join(cfg_dir, 'AutoTranslatorConfig.ini')
    original = MINIMAL_AT_INI
    if os.path.isfile(ini):
        with open(ini, 'r', encoding='utf-8-sig') as file:
            original = file.read()
    content = original
    content = _set_ini(content, 'General', 'Language', _config_code(_argos_code(tgt)))
    content = _set_ini(content, 'General', 'FromLanguage', _config_code(_argos_code(src)))
    content = _set_ini(content, 'Service', 'Endpoint', 'CustomTranslate')
    if _argos_code(tgt) == 'pb':
        # The bundled Google fallback rejects pt-BR. Preserve other user-selected services.
        content = _re.sub(r'(?im)^([ \t]*FallbackEndpoint[ \t]*=)[ \t]*GoogleTranslateV2[ \t]*(?=\r?$)', r'\1', content)
    else:
        content = _set_ini(content, 'Service', 'FallbackEndpoint', 'GoogleTranslateV2')
    content = _set_ini(content, 'Custom', 'Url', 'http://127.0.0.1:{}/translate'.format(server_port()))
    cfg = load_config()
    flow = [_argos_code(src)]
    if cfg.get('flow_mode') == 'chain':
        flow.append(_argos_code(cfg.get('intermediate_language', 'en')))
    flow.append(_argos_code(tgt))
    output = r'Translation\SFTranslator\{}\Text\_AutoGeneratedTranslations.txt'.format('_'.join(flow))
    content = _set_ini(content, 'Files', 'OutputFile', output)
    if content != original or not os.path.isfile(ini):
        if os.path.isfile(ini):
            backup_dir = os.path.join(UAT_DIR, 'Backups')
            os.makedirs(backup_dir, exist_ok=True)
            digest = hashlib.sha256(original.encode('utf-8')).hexdigest()[:16]
            backup = os.path.join(backup_dir, 'AutoTranslatorConfig-{}.ini'.format(digest))
            if not os.path.exists(backup):
                shutil.copy2(ini, backup)
        with open(ini, 'w', encoding='utf-8') as f:
            f.write(content)
    return ini

def write_start_bat():
    '''Cria start_translation.bat na raiz do jogo, com layout plano ou em subpasta.'''
    bat = os.path.join(GAME_DIR, 'start_translation.bat')
    try:
        exe_rel = os.path.relpath(os.path.join(UAT_DIR, 'lt.exe'), GAME_DIR).replace('/', '\\')
        script_rel = os.path.relpath(os.path.join(UAT_DIR, 'uat_unity.py'), GAME_DIR).replace('/', '\\')
        exe_cmd = '%~dp0' + exe_rel
        script_cmd = '%~dp0' + script_rel
    except ValueError:
        # Modo de desenvolvimento com UAT_GAME_DIR em outra unidade.
        exe_cmd = os.path.join(UAT_DIR, 'lt.exe')
        script_cmd = os.path.join(UAT_DIR, 'uat_unity.py')
    lines = [
        '@echo off',
        'cd /d "%~dp0"',
        'if exist "' + exe_cmd + '" (',
        '    "' + exe_cmd + '"',
        ') else (',
        '    python "' + script_cmd + '"',
        ')',
        '',
    ]
    with open(bat, 'w', encoding='utf-8') as f:
        f.write('\r\n'.join(lines))
    return bat

def install_bepinex_xunity(runtime=None, architecture=None, on_step=None):
    info = detect_game()
    detected_runtime = info['runtime']
    detected_architecture = info['architecture']
    runtime = runtime or detected_runtime
    architecture = architecture or detected_architecture
    if not info['valid']:
        raise RuntimeError('a pasta detectada nao parece ser a raiz de um jogo Unity: ' + GAME_DIR)
    if runtime not in ('Mono', 'IL2CPP'):
        raise RuntimeError('runtime Unity ambiguo; use o diagnostico antes de instalar')
    if architecture not in ('x86', 'x64'):
        raise RuntimeError('arquitetura nao suportada/detectada: {}'.format(architecture))
    if detected_runtime != 'Unknown' and runtime != detected_runtime:
        raise RuntimeError('runtime pedido ({}) difere do detectado ({})'.format(
            runtime, detected_runtime))
    if detected_architecture in ('x86', 'x64') and architecture != detected_architecture:
        raise RuntimeError('arquitetura pedida ({}) difere da detectada ({})'.format(
            architecture, detected_architecture))
    if (runtime, architecture) not in DEPENDENCIES:
        raise RuntimeError('sem modulo para {} {}'.format(runtime, architecture))
    status = installation_status(info)
    cfg = load_config()
    metadata_version = _il2cpp_metadata_version(info) if runtime == 'IL2CPP' else None
    unity_version = info.get('unity_version')
    manifest = _loader_manifest(runtime, architecture, metadata_version, unity_version)
    upgrade_bepinex = _managed_il2cpp_upgrade_needed(runtime, status, cfg, metadata_version, unity_version)
    if runtime == 'IL2CPP':
        print('[INFO] Unity {} | IL2CPP metadata {} | BepInEx upgrade: {}'.format(
            info.get('unity_version') or 'desconhecido',
            metadata_version if metadata_version is not None else 'desconhecido',
            'necessario' if upgrade_bepinex else 'nao'), flush=True)
    if status['bepinex_present'] and not status['bepinex']:
        raise RuntimeError('BepInEx ja existe, mas o core esta incompleto ou ambiguo. '
                           'O instalador nao vai substituir os arquivos existentes.')
    if status['bepinex'] and not status['runtime_match']:
        raise RuntimeError('BepInEx {} ja instalado, mas o jogo foi detectado como {}. '
                           'Remova/repare conscientemente antes de continuar.'.format(
                               status['bepinex_runtime'], runtime))
    if status['bepinex'] and status['bepinex_generation'] != (5 if runtime == 'Mono' else 6):
        raise RuntimeError('BepInEx {} encontrado, mas o XUnity empacotado requer BepInEx {}. '
                           'A instalacao existente foi preservada.'.format(
                               status['bepinex_generation'], 5 if runtime == 'Mono' else 6))
    if status['bepinex']:
        proxy = os.path.join(GAME_DIR, 'winhttp.dll')
        proxy_architecture = _pe_arch(proxy) if os.path.isfile(proxy) else 'Unknown'
        if proxy_architecture in ('x86', 'x64') and proxy_architecture != architecture:
            raise RuntimeError('BepInEx existente usa proxy {} mas o jogo foi detectado como {}. '
                               'Arquivos preservados.'.format(proxy_architecture, architecture))
    if status['xunity_present'] and not status['xunity']:
        raise RuntimeError('XUnity AutoTranslator ja existe, mas esta incompleto ou ambiguo. '
                           'O instalador nao vai substituir o plugin existente.')
    if status['xunity'] and status['xunity_runtime'] != runtime:
        raise RuntimeError('XUnity {} ja instalado para jogo {}. '
                           'O plugin existente foi preservado.'.format(status['xunity_runtime'], runtime))
    if on_step:
        on_step(1, 'Jogo detectado: {} {}'.format(runtime, architecture))
    bep_label, bep_url, bep_hash = manifest['bepinex']
    xu_label, xu_url, xu_hash = manifest['xunity']
    bep_zip = os.path.join(CACHE_ZIP_DIR, os.path.basename(bep_url))
    xu_zip = os.path.join(CACHE_ZIP_DIR, os.path.basename(xu_url))
    missing_bepinex = not status['bepinex']
    missing_xunity = not status['xunity']
    if missing_bepinex or upgrade_bepinex:
        if on_step:
            on_step(2, 'Baixando BepInEx...')
        download_file(bep_url, bep_zip, bep_label, bep_hash)
    else:
        print('[INFO] BepInEx existente preservado; nenhuma DLL do core sera substituida.', flush=True)
    if missing_xunity:
        if on_step:
            on_step(3, 'Baixando XUnity AutoTranslator...')
        download_file(xu_url, xu_zip, xu_label, xu_hash)
    else:
        print('[INFO] XUnity existente preservado; plugin nao sera reinstalado.', flush=True)
    if on_step:
        on_step(4, 'Validando e instalando somente arquivos ausentes...')
    stage = tempfile.mkdtemp(prefix='uat-install-', dir=CACHE_ZIP_DIR) if (missing_bepinex or missing_xunity or upgrade_bepinex) else None
    try:
        stages = []
        if missing_bepinex or upgrade_bepinex:
            bep_stage = os.path.join(stage, 'bepinex')
            os.makedirs(bep_stage)
            _extract_safe(bep_zip, bep_stage)
            if missing_bepinex:
                stages.append(bep_stage)
        if missing_xunity:
            xu_stage = os.path.join(stage, 'xunity')
            os.makedirs(xu_stage)
            _extract_safe(xu_zip, xu_stage)
            stages.append(xu_stage)
        copied = _copy_missing_only(stages, GAME_DIR)
        if upgrade_bepinex:
            _upgrade_managed_il2cpp(bep_stage)
        print('[INFO] {} arquivo(s) novo(s) copiado(s); existentes preservados.'.format(copied), flush=True)
    finally:
        if stage:
            shutil.rmtree(stage, ignore_errors=True)
    if runtime == 'Mono':
        ensure_mono_entrypoint(GAME_DIR, info)
    cfg['installation'] = {
        'runtime': runtime,
        'architecture': architecture,
        'bepinex': bep_label if (missing_bepinex or upgrade_bepinex) else cfg.get('installation', {}).get('bepinex', 'existente preservado'),
        'xunity': xu_label if missing_xunity else 'existente preservado',
        'installed_at': time.strftime('%Y-%m-%dT%H:%M:%S'),
    }
    save_config(cfg)
    ini = patch_autotranslator_ini(cfg.get('source_language', 'en'), cfg.get('target_language', 'pt-BR'))
    _log('AutoTranslatorConfig.ini: {}'.format(ini))
    if not os.path.exists(os.path.join(GAME_DIR, 'start_translation.bat')):
        write_start_bat()
    final_status = installation_status(info)
    if not final_status['bepinex'] or not final_status['xunity']:
        raise RuntimeError('arquivos extraidos, mas a validacao BepInEx/XUnity falhou')
    if on_step:
        on_step(5, 'Configurado AutoTranslatorConfig.ini + start_translation.bat')
    return True

# =========================================================================
# DETECCAO DO IDIOMA ORIGINAL DO JOGO
# =========================================================================
_LANGUAGE_ALIASES = {
    'arabic': 'ar', 'arabe': 'ar', 'chinese': 'zh', 'chinese simplified': 'zh',
    'simplified chinese': 'zh', 'schinese': 'zh', 'sc': 'zh',
    'chinese traditional': 'zt', 'traditional chinese': 'zt', 'tchinese': 'zt', 'tc': 'zt',
    'english': 'en', 'ingles': 'en', 'french': 'fr', 'francais': 'fr',
    'german': 'de', 'deutsch': 'de', 'italian': 'it', 'italiano': 'it',
    'japanese': 'ja', 'japones': 'ja', 'nihongo': 'ja',
    'korean': 'ko', 'coreano': 'ko', 'portuguese': 'pt', 'portugues': 'pt',
    'brazilian portuguese': 'pb', 'portugues brasileiro': 'pb',
    'russian': 'ru', 'russo': 'ru', 'spanish': 'es', 'espanol': 'es',
}

_DETECTION_EXCLUDED_DIRS = {
    'bepinex', 'mono', 'monobleedingedge', 'uat-unity', 'uat_unity', 'uatunity',
    'models', 'dist', 'build', '_internal', '_cache_downloads', 'backups',
    'translation', '__pycache__',
}

_TEXT_EXTENSIONS = {
    '.cfg', '.config', '.csv', '.ini', '.json', '.loc', '.po', '.properties',
    '.txt', '.xml', '.yaml', '.yml',
}

def _detected_code(value, allowed=None):
    value = str(value or '').strip().strip('"\'').lower().replace('_', '-')
    code = _LANGUAGE_ALIASES.get(value, value)
    aliases = {
        'zh-cn': 'zh', 'zh-hans': 'zh', 'chs': 'zh',
        'zh-tw': 'zt', 'zh-hant': 'zt', 'cht': 'zt',
        'pt-br': 'pb', 'ptb': 'pb', 'br': 'pb',
        'jp': 'ja', 'kr': 'ko', 'ua': 'uk',
    }
    code = aliases.get(code, code.split('-')[0])
    allowed = set(allowed or ())
    if allowed:
        if code == 'pt' and code not in allowed and 'pb' in allowed:
            code = 'pb'
        if code == 'zt' and code not in allowed and 'zh' in allowed:
            code = 'zh'
        if code not in allowed:
            return None
    return code if _re.match(r'^[a-z]{2,3}$', code or '') else None

def _read_text_sample(path, limit=512 * 1024):
    try:
        with open(path, 'rb') as f:
            raw = f.read(limit)
    except OSError:
        return ''
    if not raw:
        return ''
    encodings = ['utf-8-sig']
    if raw.startswith((b'\xff\xfe', b'\xfe\xff')) or raw.count(b'\x00') > len(raw) // 8:
        encodings += ['utf-16', 'utf-16-le', 'utf-16-be']
    encodings += ['cp932', 'latin-1']
    for encoding in encodings:
        try:
            text = raw.decode(encoding)
            if text:
                return text
        except (UnicodeDecodeError, LookupError):
            continue
    return ''

def _script_language(text):
    counts = {
        'ja': len(_re.findall(r'[\u3040-\u30ff]', text)),
        'ko': len(_re.findall(r'[\uac00-\ud7af]', text)),
        'zh': len(_re.findall(r'[\u3400-\u4dbf\u4e00-\u9fff]', text)),
    }
    if counts['ja'] >= 3:
        return 'ja', min(0.99, 0.82 + counts['ja'] / 500.0)
    if counts['ko'] >= 3:
        return 'ko', min(0.99, 0.82 + counts['ko'] / 500.0)
    if counts['zh'] >= 6:
        return 'zh', min(0.94, 0.72 + counts['zh'] / 800.0)
    return None, 0.0

def _detect_text_language(text, allowed=None):
    text = _re.sub(r'https?://\S+|[A-Za-z]:\\\S+', ' ', str(text or ''))
    text = _re.sub(r'[_{}<>\[\]\\/|=]+', ' ', text)
    if len(_re.findall(r'[^\W\d_]', text, flags=_re.UNICODE)) < 12:
        return None, 0.0
    script_code, script_confidence = _script_language(text)
    script_code = _detected_code(script_code, allowed)
    if script_code:
        return script_code, script_confidence
    if _detect_langs is None:
        return None, 0.0
    try:
        results = _detect_langs(text[:30000])
    except Exception:
        return None, 0.0
    for result in results:
        code = _detected_code(getattr(result, 'lang', ''), allowed)
        if code:
            return code, float(getattr(result, 'prob', 0.0))
    return None, 0.0

def _candidate_game_text_files(limit=100):
    found = []
    for root, dirs, files in os.walk(GAME_DIR):
        dirs[:] = [name for name in dirs if name.lower() not in _DETECTION_EXCLUDED_DIRS]
        for name in files:
            path = os.path.join(root, name)
            if name.lower() in {
                'autotranslatorconfig.ini', 'doorstop_config.ini', 'instalar.txt',
                'unity_uat_config.json', 'uat_config.json',
            }:
                continue
            if os.path.splitext(name)[1].lower() not in _TEXT_EXTENSIONS:
                continue
            try:
                if os.path.getsize(path) > 2 * 1024 * 1024:
                    continue
            except OSError:
                continue
            lowered = name.lower()
            priority = 0 if any(token in lowered for token in
                                ('lang', 'locale', 'localiz', 'dialog', 'string', 'scenario', 'text')) else 1
            found.append((priority, path))
            if len(found) >= limit * 2:
                break
        if len(found) >= limit * 2:
            break
    return [path for _, path in sorted(found)[:limit]]

def _explicit_language_setting(paths, allowed=None):
    key = r'(?<![A-Za-z0-9_])(?:current[_ .-]*)?(?:language|locale|lang(?:uage)?[_ .-]*code)'
    pattern = _re.compile(key + r'\s*["\']?\s*[:=]\s*["\']?([A-Za-z]{2,16}(?:[-_ ][A-Za-z]{2,16})?)', _re.I)
    ignored_values = {'c', 'cs', 'csharp', 'neutral', 'auto', 'system', 'default'}
    for path in paths:
        text = _read_text_sample(path, 256 * 1024)
        for value in pattern.findall(text):
            if value.strip().lower() in ignored_values:
                continue
            code = _detected_code(value, allowed)
            if code:
                return code, os.path.relpath(path, GAME_DIR)
    return None, None

def _xunity_displayed_text_sample():
    root = os.path.join(GAME_DIR, 'BepInEx', 'Translation')
    if not os.path.isdir(root):
        return '', 0
    sources = []
    for current, _, files in os.walk(root):
        for name in files:
            if name.lower() != '_autogeneratedtranslations.txt':
                continue
            text = _read_text_sample(os.path.join(current, name), 1024 * 1024)
            for line in text.splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith(('#', ';', '//')) or '=' not in stripped:
                    continue
                source = stripped.split('=', 1)[0].strip()
                if len(source) >= 2:
                    sources.append(source)
                if len(sources) >= 1200:
                    break
            if len(sources) >= 1200:
                break
        if len(sources) >= 1200:
            break
    return '\n'.join(sources), len(sources)

def _binary_script_sample(limit_bytes=12 * 1024 * 1024):
    info = detect_game()
    data_dir = info.get('data_dir') or ''
    if not os.path.isdir(data_dir):
        return ''
    chunks = []
    consumed = 0
    extensions = {'.assets', '.ress', '.bundle', '.resource', '.resources'}
    for root, _, files in os.walk(data_dir):
        for name in files:
            if os.path.splitext(name)[1].lower() not in extensions:
                continue
            path = os.path.join(root, name)
            try:
                with open(path, 'rb') as f:
                    raw = f.read(min(2 * 1024 * 1024, limit_bytes - consumed))
            except OSError:
                continue
            decoded = raw.decode('utf-8', errors='ignore')
            runs = _re.findall(r'[^\x00-\x1f]{4,}', decoded)
            chunks.extend(run for run in runs if _script_language(run)[0])
            consumed += len(raw)
            if consumed >= limit_bytes:
                return '\n'.join(chunks)
    return '\n'.join(chunks)

def detect_game_language(allowed=None):
    """Sugere o idioma realmente exibido e informa confianca/evidencia."""
    allowed = set(allowed or ())
    paths = _candidate_game_text_files()
    code, relative = _explicit_language_setting(paths, allowed)
    if code:
        return {'code': code, 'confidence': 0.98, 'level': 'alta',
                'evidence': 'configuracao do jogo: {}'.format(relative), 'samples': 1}

    displayed, count = _xunity_displayed_text_sample()
    code, confidence = _detect_text_language(displayed, allowed)
    if code and count >= 3:
        confidence = min(0.99, max(0.78, confidence))
        return {'code': code, 'confidence': confidence,
                'level': 'alta' if confidence >= 0.85 else 'media',
                'evidence': 'textos exibidos capturados pelo XUnity', 'samples': count}

    text_parts = []
    for path in paths:
        sample = _read_text_sample(path)
        if sample:
            text_parts.append(sample[:12000])
        if sum(map(len, text_parts)) >= 60000:
            break
    code, confidence = _detect_text_language('\n'.join(text_parts), allowed)
    if code:
        confidence = min(0.82, max(0.58, confidence))
        return {'code': code, 'confidence': confidence,
                'level': 'media' if confidence >= 0.65 else 'baixa',
                'evidence': 'arquivos de texto e localizacao do jogo', 'samples': len(text_parts)}

    binary = _binary_script_sample()
    code, confidence = _detect_text_language(binary, allowed)
    if code:
        confidence = min(0.76, max(0.58, confidence))
        return {'code': code, 'confidence': confidence,
                'level': 'media' if confidence >= 0.65 else 'baixa',
                'evidence': 'textos encontrados nos assets do Unity', 'samples': 1}

    code, _ = _script_language(game_name() + ' ' + GAME_DIR)
    code = _detected_code(code, allowed)
    if code:
        return {'code': code, 'confidence': 0.52, 'level': 'baixa',
                'evidence': 'nome do jogo/pasta (apenas indicio)', 'samples': 1}
    return None

# =========================================================================
# ASSISTENTE / MENU (launcher interativo)
# =========================================================================
def _prompt(text, default=''):
    try:
        return input(text).strip()
    except EOFError:
        return default

def _fmt_size(n):
    x = float(n)
    for u in ('B', 'KB', 'MB', 'GB', 'TB'):
        if x < 1024 or u == 'TB':
            return '{:.1f} {}'.format(x, u)
        x /= 1024

def _choose_language_grid(title, available, default=None):
    """Seletor paginado em grade para o console interativo do Windows."""
    import msvcrt

    original = list(available)
    filtered = list(available)
    selected = next((index for index, item in enumerate(filtered)
                     if item[0] == default), 0)
    query = ''

    def label(item):
        code, name = item
        suffix = ' *' if code == default else ''
        return '{} ({}){}'.format(name, code, suffix)

    while True:
        width = shutil.get_terminal_size((100, 30)).columns
        columns = 3 if width >= 84 else (2 if width >= 52 else 1)
        cell_width = max(24, min(36, max(24, (width - 4) // columns)))
        rows = 8
        page_size = columns * rows
        if filtered:
            selected = max(0, min(selected, len(filtered) - 1))
        else:
            selected = 0
        page = selected // page_size if filtered else 0
        start = page * page_size
        visible = filtered[start:start + page_size]
        total_pages = max(1, (len(filtered) + page_size - 1) // page_size)

        print('\x1b[2J\x1b[H', end='')
        print('=' * min(width, 100))
        print('  ' + title)
        print('=' * min(width, 100))
        print('  Setas/WASD: navegar   ENTER: selecionar   /: buscar   ESC/Q: voltar')
        if query:
            print("  Filtro: {!r}   Resultados: {}".format(query, len(filtered)))
        else:
            print('  Pagina {}/{}   Opcoes: {}'.format(page + 1, total_pages, len(filtered)))
        print()

        for row in range(rows):
            cells = []
            for column in range(columns):
                local = row * columns + column
                absolute = start + local
                if local >= len(visible):
                    cells.append(' ' * cell_width)
                    continue
                text = label(visible[local]).replace('\n', ' ')[:cell_width - 4]
                marker = '>' if absolute == selected else ' '
                cells.append((' {} {:<{}}'.format(marker, text, cell_width - 3))[:cell_width])
            print(''.join(cells).rstrip())

        if not filtered:
            print('  Nenhum idioma encontrado. Pressione / para buscar novamente.')

        key = msvcrt.getwch()
        if key in ('\x00', '\xe0'):
            extended = msvcrt.getwch()
            key = {'H': 'up', 'P': 'down', 'K': 'left', 'M': 'right',
                   'I': 'pageup', 'Q': 'pagedown'}.get(extended, '')
        else:
            key = key.lower()

        if key in ('\r', '\n') and filtered:
            print()
            return _argos_code(filtered[selected][0])
        if key in ('\x1b', 'q'):
            print()
            return None
        if key in ('/', 'f'):
            print('\nBuscar idioma (nome ou codigo): ', end='', flush=True)
            query = input().strip().lower()
            filtered = [item for item in original if query in label(item).lower()]
            selected = 0
            continue
        if key in ('up', 'w'):
            selected -= columns
        elif key in ('down', 's'):
            selected += columns
        elif key in ('left', 'a'):
            selected -= 1
        elif key in ('right', 'd'):
            selected += 1
        elif key == 'pageup':
            selected -= page_size
        elif key == 'pagedown':
            selected += page_size

def _choose_language_numbered(title, available, default=None):
    """Fallback para pipes, testes e terminais sem leitura de tecla no Windows."""
    print('\n  ' + title)
    for index, (code, name) in enumerate(available, 1):
        marker = ' (atual)' if default == code else ''
        print('    [{:>2}] {} ({}){}'.format(index, name, code, marker))
    print('    [ 0] Voltar')
    default_idx = next((index for index, item in enumerate(available, 1)
                        if item[0] == default), 0)
    while True:
        raw = _prompt('  Escolha (ENTER={:02d}): '.format(default_idx), str(default_idx))
        if raw == '0':
            return None
        try:
            value = int(raw) if raw else default_idx
            if 1 <= value <= len(available):
                return _argos_code(available[value - 1][0])
        except (ValueError, IndexError):
            pass
        print('  Invalido.')

def choose_language(title, available, default=None):
    if os.name == 'nt' and sys.stdin.isatty():
        return _choose_language_grid(title, available, default)
    return _choose_language_numbered(title, available, default)

def configure_languages(source_code=None, target_code=None, flow_mode='direct', intermediate_language=None):
    scripted = bool(source_code or target_code)
    cfg = load_config()
    src_default = _argos_code(cfg.get('source_language', 'en'))
    tgt_default = _argos_code(cfg.get('target_language', 'pt-BR'))
    print('\n' + '=' * 60)
    print('  Configuracao de idiomas')
    print('=' * 60)
    try:
        available = available_models(refresh=True)
    except Exception:
        available = {}
    if not available:
        print('\n[ERRO] Nao foi possivel carregar o catalogo Argos (sem internet?).')
        if not scripted:
            _prompt('\nENTER para voltar...')
        return False
    names = _language_names(available)
    sources = sorted({s for s, _ in available}, key=lambda c: names.get(c, c).lower())
    if source_code:
        src = _argos_code(source_code)
        if src not in sources:
            print('[ERRO] Idioma de origem indisponivel: {}'.format(source_code))
            return False
    else:
        try:
            detected = detect_game_language(sources)
        except Exception as exc:
            _log('[idioma] deteccao automatica falhou: {}'.format(exc))
            detected = None
        src = None
        suggested = src_default
        if detected:
            suggested = detected['code']
            print('\n  Idioma original detectado: {} ({})'.format(
                names.get(suggested, suggested), _config_code(suggested)))
            print('  Confianca: {} ({:.0%})'.format(
                detected['level'], detected['confidence']))
            print('  Evidencia: {}'.format(detected['evidence']))
            answer = _prompt('\n  ENTER: confirmar   C: escolher outro   Q: voltar\n  > ', '')
            if answer.lower() in ('', 's', 'sim', 'y', 'yes'):
                src = suggested
            elif answer.lower() in ('q', '0', 'voltar'):
                return False
        if src is None:
            src = choose_language('Idioma original do jogo:',
                                  [(c, names.get(c, c)) for c in sources], default=suggested)
        if src is None:
            return False
    chained = flow_mode == 'chain'
    middle = _argos_code(intermediate_language or 'en')
    targets = sorted(
        ({t for s, t in available if s == middle and t != middle}
         if chained and (src, middle) in available else
         {t for s, t in available if s == src}),
        key=lambda c: names.get(c, c).lower())
    if not targets:
        print('\n[ERRO] Nenhum destino disponivel para {}.'.format(src))
        if not scripted:
            _prompt('\nENTER para voltar...')
        return False
    if target_code:
        tgt = _argos_code(target_code)
        if tgt not in targets:
            print('[ERRO] Fluxo indisponivel: {}{} -> {}'.format(src, ' -> ' + middle if chained else '', target_code))
            return False
    else:
        tgt = choose_language('Traduzir para:',
                              [(c, names.get(c, c)) for c in targets], default=tgt_default)
        if tgt is None:
            return False
    pairs = [(src, middle), (middle, tgt)] if chained else [(src, tgt)]
    print('\n  Fluxo: {}'.format(' -> '.join([source for source, _ in pairs] + [pairs[-1][1]])))
    for pair_source, pair_target in pairs:
        if (pair_source, pair_target) not in installed_models():
            ans = ('s' if scripted else _prompt('\nModelo {} -> {} nao instalado. Baixar agora? [S/n]: '.format(pair_source, pair_target), 's'))
            if ans.lower() not in ('s', '', 'y', 'sim', 'yes') or not install_pair(pair_source, pair_target):
                print('[ERRO] O modelo nao foi instalado; a configuracao anterior foi mantida.')
                if not scripted: _prompt('\nENTER para voltar...')
                return False
        if not validate_pair(pair_source, pair_target):
            print('[ERRO] O par {} -> {} nao ficou operacional.'.format(pair_source, pair_target))
            if not scripted: _prompt('\nENTER para voltar...')
            return False
    cfg['source_language'] = _config_code(src)
    cfg['target_language'] = _config_code(tgt)
    cfg['flow_mode'] = 'chain' if chained else 'direct'
    cfg['intermediate_language'] = _config_code(middle) if chained else None
    cfg['languages_configured'] = True
    save_config(cfg)
    patch_autotranslator_ini(src, tgt)
    if not scripted:
        _prompt('\nENTER para voltar...')
    return True

def show_installed_models():
    im = installed_models()
    print('\nMODELOS INSTALADOS')
    print('-' * 60)
    if not im:
        print('Nenhum modelo instalado.')
    for (s, t), info in sorted(im.items()):
        print('  {} -> {}  v{}'.format(info['from'], info['to'], info['version']))
    print('\n  Uso de disco: {} ({})'.format(_fmt_size(cache_size()), cache_path()))
    _prompt('\nENTER para voltar...')

def _do_install_wizard(pause=True):
    print('\n' + '=' * 60)
    print('  Instalacao: BepInEx + XUnity AutoTranslator')
    print('=' * 60)
    info = detect_game()
    if not info['valid']:
        print('[ERRO] Esta pasta nao foi reconhecida como jogo Unity: {}'.format(GAME_DIR))
        _prompt('\nENTER para voltar...')
        return False
    rt = info['runtime']
    arch = info['architecture']
    if rt == 'Unknown' or arch not in ('x86', 'x64'):
        print('[ERRO] Nao foi possivel determinar runtime/arquitetura com seguranca.')
        show_diagnostics(wait=False)
        _prompt('\nENTER para voltar...')
        return False
    print('  Runtime: {} {} (confianca {})'.format(rt, arch, info['confidence']))
    def on_step(n, msg):
        print('  passo {}: {}'.format(n, msg))
    try:
        if not install_bepinex_xunity(runtime=rt, architecture=arch, on_step=on_step):
            print('[ERRO] Falha na instalacao.')
            _prompt('\nENTER para voltar...')
            return False
    except Exception as e:
        print('[ERRO] {}'.format(e))
        _prompt('\nENTER para voltar...')
        return False
    print('[OK] Instalacao concluida. Configure idiomas antes de iniciar.')
    if pause:
        _prompt('\nENTER para voltar...')
    return True

def show_diagnostics(wait=True):
    info = detect_game()
    status = installation_status(info)
    print('\nDIAGNOSTICO UAT-UNITY')
    print('-' * 60)
    print('  Pasta do UAT:       {}'.format(UAT_DIR))
    print('  Pasta do jogo:      {}'.format(GAME_DIR))
    if MODELS_DIR != PORTABLE_MODELS_DIR:
        print('  Modelos (alias):    {}'.format(MODELS_DIR))
    print('  Jogo Unity valido:  {}'.format('sim' if info['valid'] else 'NAO'))
    print('  Executavel:         {}'.format(info['exe'] or 'nao encontrado'))
    print('  Data:               {}'.format(info['data_dir'] or 'nao encontrada'))
    print('  Unity:              {}'.format(info['unity_version'] or 'desconhecida'))
    print('  Runtime:            {} (confianca {})'.format(info['runtime'], info['confidence']))
    print('  Arquitetura:        {}'.format(info['architecture']))
    print('  Sinais:             {}'.format(', '.join(
        key for key, value in info['signals'].items() if value) or 'nenhum'))
    print('  BepInEx:            {}'.format(status['bepinex_runtime'] or 'nao instalado'))
    cfg_path = os.path.join(GAME_DIR, 'BepInEx', 'config', 'BepInEx.cfg')
    try:
        with open(cfg_path, 'rb') as file:
            raw = file.read()
        text = raw.decode(_bepinex_cfg_encoding(raw))
        section = _re.search(r'(?ims)^\s*\[Preloader\.Entrypoint\]\s*$((?:(?!^\s*\[).)*)', text)
        selected = _re.search(r'(?im)^\s*Type\s*=\s*([^;#\r\n]+)', section.group(1)) if section else None
        current = selected.group(1).strip() if selected else 'padrão do BepInEx'
    except (OSError, UnicodeError):
        current = 'config não encontrado'
    print('  Entrypoint Mono:    {} ({})'.format(current, cfg_path))
    print('  XUnity:             {}'.format('instalado' if status['xunity'] else 'nao instalado'))
    print('  Compatibilidade:    {}'.format('OK' if status['runtime_match'] else 'CONFLITO'))
    if wait:
        _prompt('\nENTER para voltar...')
    return info

def _do_start():
    cfg = load_config()
    ensure_mono_entrypoint(GAME_DIR, detect_game())
    src = _argos_code(cfg.get('source_language', 'en'))
    tgt = _argos_code(cfg.get('target_language', 'pt-BR'))
    if (src, tgt) not in installed_models():
        print('\n[ERRO] Modelo {} -> {} nao instalado. Instale via [C].'.format(src, tgt))
        _prompt('\nENTER para voltar ao menu...')
        return
    exe = find_game_exe()
    if not exe:
        print('\n[ERRO] .exe do jogo nao encontrado em: {}'.format(GAME_DIR))
        _prompt('\nENTER para volar ao menu...')
        return
    print('\n  Subindo servidor UAT...', flush=True)
    patch_autotranslator_ini(cfg.get('source_language', 'en'), cfg.get('target_language', 'pt-BR'))
    start_server()
    waited = 0
    while not server_ready() and waited < 30:
        time.sleep(1)
        waited += 1
    if not server_ready():
        print('[ERRO] Server nao respondeu. Veja Logs/uat_server.log')
        _prompt('\nENTER para volar ao menu...')
        return
    print('[OK] Server online. Abrindo jogo: {}'.format(os.path.basename(exe)))
    try:
        proc = subprocess.Popen([exe], cwd=GAME_DIR)
        proc.wait()
    except Exception as e:
        print('[ERRO] abrir jogo: {}'.format(e))
        _prompt('\nENTER para volar ao menu...')
        return
    print('[OK] Jogo fechado. Parando servidor...')
    stop_server()
    _prompt('\nENTER para volar ao menu...')

def menu():
    cfg = load_config()
    src = _argos_code(cfg.get('source_language', 'en'))
    tgt = _argos_code(cfg.get('target_language', 'pt-BR'))
    has = (src, tgt) in installed_models()
    print('\n' + '=' * 60)
    print('  UAT-Unity - Universal Auto Translator for Unity')
    print('=' * 60)
    print('  Jogo: {}  ({})'.format(game_name(), GAME_DIR))
    info = detect_game()
    rt = info['runtime']
    print('  Runtime: {} {}  | Unity: {}'.format(
        rt, info['architecture'], info['unity_version'] or 'desconhecida'))
    print('  Configuracao atual: {} -> {}'.format(_config_code(src), _config_code(tgt)))
    print('  Modelo: {}'.format('instalado e pronto' if has else 'NAO INSTALADO'))
    print('  Servidor: {}'.format('online' if server_ready() else 'offline'))
    print('  Uso de disco modelos: {}'.format(_fmt_size(cache_size())))
    if is_first_run():
        print('\n  [AVISO] BepInEx/XUnity nao encontrados. Rode [I] para instalar.')
    print('\n  [ENTER] Iniciar tradutor e abrir o jogo')
    print('  [C]     Configurar idiomas / baixar modelo')
    print('  [I]     Instalar BepInEx + XUnity (GitHub)')
    print('  [R]     Reparar/validar instalacao')
    print('  [M]     Ver modelos instalados')
    print('  [D]     Diagnostico do jogo')
    print('  [S]     Subir/parar servidor')
    print('  [Q]     Sair')
    return _prompt('\n  > ').strip().lower()

def main():
    args = sys.argv[1:]
    entrypoint_flags = [arg for arg in args if arg.startswith('--mono-entrypoint=')]
    if len(entrypoint_flags) > 1:
        raise SystemExit('Use apenas um --mono-entrypoint.')
    if entrypoint_flags:
        value = entrypoint_flags[0].split('=', 1)[1].lower()
        if value not in ('application', 'monobehaviour'):
            raise SystemExit('--mono-entrypoint deve ser application ou monobehaviour')
        os.environ['UAT_MONO_ENTRYPOINT'] = value
        args.remove(entrypoint_flags[0])
    command = args[0].lower() if args else ''
    if command == '__rpgmaker_ocr__':
        if not getattr(sys, 'frozen', False):
            sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'rpgmaker', 'ocr')))
        from sftranslator_ocr import main as ocr_main
        if len(args) != 5:
            raise SystemExit('OCR requer PID, porta, origem e destino')
        raise SystemExit(ocr_main(int(args[1]), int(args[2]), args[3], args[4]))
    if command in ('__server__', 'server'):
        _run_server_forever()
        return
    if command in ('__diagnose__', 'diagnose', 'diagnostico'):
        show_diagnostics(wait=False)
        return
    if command in ('__install__', 'install', 'instalar', 'repair', 'reparar'):
        rt = args[1] if len(args) > 1 else None
        arch = args[2] if len(args) > 2 else None
        try:
            install_bepinex_xunity(runtime=rt, architecture=arch)
        except RuntimeError as error:
            print('[ERRO] Instalacao Unity interrompida: {}'.format(error), file=sys.stderr, flush=True)
            raise SystemExit(1)
        return
    if command in ('config', 'configure', 'idiomas', 'languages'):
        info = detect_game()
        if not info['valid']:
            print('[ERRO] Configuracao recusada: jogo Unity nao encontrado em {}'.format(GAME_DIR))
            return
        ensure_mono_entrypoint(GAME_DIR, info)
        source = args[1] if len(args) > 1 else None
        target = args[2] if len(args) > 2 else None
        flow_mode = args[3] if len(args) > 3 else 'direct'
        intermediate = args[4] if len(args) > 4 else None
        if not configure_languages(source, target, flow_mode, intermediate):
            raise SystemExit(1)
        return
    if command in ('models', 'modelos'):
        show_installed_models()
        return
    info = detect_game()
    if not info['valid']:
        print('\n[ERRO] O UAT nao encontrou um jogo Unity valido.')
        show_diagnostics(wait=False)
        print('\nCopie a pasta uat-unity para dentro da raiz do jogo, ou copie o pack')
        print('inteiro na raiz. Para desenvolvimento, defina UAT_GAME_DIR.')
        _prompt('\nENTER para sair...')
        return
    # Primeira vez (sem BepInEx): assistente automatico
    if is_first_run():
        print('\n' + '=' * 60)
        print('  Primeira execucao - assistente de instalacao')
        print('=' * 60)
        if _do_install_wizard(pause=False):
            print('\n  Agora escolha os idiomas (modelo sera baixado):')
            configure_languages()
    elif not load_config().get('languages_configured', False):
        print('\n  Instalacao encontrada. Confirme agora os idiomas do jogo:')
        configure_languages()
    while True:
        choice = menu()
        if choice == '':
            _do_start()
        elif choice == 'c':
            configure_languages()
        elif choice == 'i':
            _do_install_wizard()
        elif choice == 'r':
            _do_install_wizard()
        elif choice == 'm':
            show_installed_models()
        elif choice == 'd':
            show_diagnostics()
        elif choice == 's':
            if server_ready():
                stop_server()
                print('Servidor parado.')
            else:
                start_server()
                w = 0
                while not server_ready() and w < 15:
                    time.sleep(1)
                    w += 1
                print('Server online' if server_ready() else 'Server nao respondeu')
            _prompt('\nENTER para volar ao menu...')
        elif choice in ('q', 'esc'):
            stop_server()
            print('Saiu.')
            return
        else:
            print('Invalido.')

if __name__ == '__main__':
    main()
