"""Offline checks for the server modules, without starting a server or game."""
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

engines = Path(__file__).resolve().parents[1] / "engines"
sys.path[:0] = [str(engines / "uat-unity"), str(engines / "uat-renpy/uat")]
import argos_text
import libre_config


class ServerTests(unittest.TestCase):
    def test_chain(self):
        steps = []

        def pair(text, src, dst):
            steps.append((src, dst))
            return True, text.replace("Hello", "Olá").replace("こんにちは", "Hello")

        config = {"flow_mode": "chain", "sft_terms": {"Moon": "Lua"}}
        result = argos_text.translate_content("こんにちは ❤️ Moon", "ja", "pb", config, pair)
        self.assertEqual(result, (True, "Olá ❤️ Lua"))
        self.assertEqual(steps, [("ja", "en"), ("en", "pb")])

    def test_second_stage_failure(self):
        result = argos_text.translate_content(
            "こんにちは", "ja", "pb", {"flow_mode": "chain"},
            lambda text, src, dst: (dst == "en", "Hello"))
        self.assertEqual(result, (False, "こんにちは"))

    def test_direct_dropped_marker(self):
        result = argos_text.translate_content(
            "Hello ❤️", "en", "pb", {}, lambda *_: (True, "Olá"))
        self.assertEqual(result, (True, "Olá ❤️"))

    def test_renpy(self):
        cfg = {"source_language": "ja", "target_language": "pt_BR",
               "flow_mode": "chain", "intermediate_language": None,
               "local": {"endpoint": "http://127.0.0.1:57880/translate"}}
        self.assertEqual(libre_config.languages(cfg), "en,ja,pb")
        self.assertEqual(libre_config.server_port(cfg, "invalid"), 57880)
        self.assertEqual(libre_config.server_args(cfg, "5001"),
                         ["libretranslate", "--host", "127.0.0.1", "--port", "5001",
                          "--load-only", "en,ja,pb"])
        self.assertEqual(libre_config.languages({"target_language": "pt-PT"}), "en,pt")
        self.assertEqual(libre_config.languages({"flow_mode": "chain"}), "en,pb")

    @unittest.skipUnless(os.getenv("SFT_TEST_MODELS") == "1", "requires local models")
    @patch("socket.socket.connect", side_effect=AssertionError("network unavailable"))
    def test_installed_models(self, connect):
        from minisbd import models
        import argostranslate.translate as translate
        models.cache_dir = os.environ["UAT_SBD_DIR"]
        langs = {lang.code: lang for lang in translate.get_installed_languages()}

        def pair(text, src, dst):
            return True, langs[src].get_translation(langs[dst]).translate(text)

        for text, source, config in [("Good morning.", "en", {}),
                                     ("おはようございます。", "ja", {"flow_mode": "chain"})]:
            ok, out = argos_text.translate_content(text, source, "pb", config, pair)
            print(text, "->", out)
            self.assertTrue(ok)
            self.assertIn("bom dia", out.lower())
        connect.assert_not_called()


if __name__ == "__main__":
    unittest.main()
