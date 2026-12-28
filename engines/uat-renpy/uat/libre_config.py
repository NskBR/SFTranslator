"""Pure configuration for the Ren'Py LibreTranslate server."""
from urllib.parse import urlparse


def _argos_code(code):
    value = str(code or "").strip().lower().replace("_", "-")
    if value in ("pt-br", "pb"):
        return "pb"
    if value in ("pt-pt", "pt"):
        return "pt"
    return value.split("-")[0]


def _config_code(code):
    return "pt-BR" if code == "pb" else code


def endpoint(cfg):
    local = cfg.get("local")
    url = local.get("endpoint") if isinstance(local, dict) else None
    return url if isinstance(url, str) and url else "http://127.0.0.1:5000/translate"


def server_port(cfg, override=None):
    try:
        port = int(override)
        if 1 <= port <= 65535:
            return port
    except (TypeError, ValueError):
        pass
    try:
        return urlparse(endpoint(cfg)).port or 5000
    except ValueError:
        return 5000


def languages(cfg):
    codes = {cfg.get("source_language") or "en", cfg.get("target_language") or "pt-BR"}
    if cfg.get("flow_mode") == "chain":
        codes.add(cfg.get("intermediate_language") or "en")
    return ",".join(sorted({_argos_code(code) for code in codes}))


def server_args(cfg, port_override=None):
    return [
        "libretranslate", "--host", "127.0.0.1",
        "--port", str(server_port(cfg, port_override)),
        "--load-only", languages(cfg),
    ]
