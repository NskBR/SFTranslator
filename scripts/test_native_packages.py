import tempfile
import shutil
import subprocess
import unittest
from pathlib import Path
from native_packages import REQUIRED, stage, verify, digest, sync_catalog


class NativePackages(unittest.TestCase):
    def test_independent_minisbd(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "minisbd").mkdir()
            (root / "minisbd/en.onnx").write_bytes(b"fixture")
            out = root / "out"
            data = stage(root, out, "1.0.1", "minisbd")
            self.assertEqual(list(data["packages"]), ["minisbd"])
            verify(out, "1.0.1", "minisbd")
            with self.assertRaises(ValueError):
                verify(out, "1.0.1", "argos")
            next(out.glob("*.zip")).write_bytes(b"bad")
            with self.assertRaises(ValueError):
                verify(out, "1.0.1", "minisbd")

    def test_shared_catalog_rejects_drift(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            embedded = root / "embedded.json"
            manifest = root / "native.json"
            manifest.write_text('{"packages":{"argos":{"size":123}}}')
            sync_catalog(root, embedded, prepare=True)
            sync_catalog(root, embedded)
            manifest.write_text('{"packages":{"argos":{"size":321}}}')
            with self.assertRaises(ValueError):
                sync_catalog(root, embedded)
            self.assertIn("123", embedded.read_text())


    @unittest.skipUnless(shutil.which("pwsh"), "requires PowerShell")
    def test_publication_preflight(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "package.json").write_text('{"version":"1.1.0"}')
            scripts = root / "scripts"
            scripts.mkdir()
            for file in ("publish-filebase.ps1", "filebase-distribution.json"):
                shutil.copyfile(Path(__file__).with_name(file), scripts / file)
            source, out = root / "fixtures", root / "release/native"
            for name in REQUIRED:
                path = source / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"test")
            stage(source, out, "1.1.0")
            setup = root / "release/SFTranslator_1.1.0_x64-setup.exe"
            setup.write_bytes(b"mock")
            (out / "setup.sha256").write_text(digest(setup)+" "+digest(out / "native.json"))
            command = ["pwsh", "-NoProfile", "-File", str(scripts / "publish-filebase.ps1"), "-DryRun"]
            result = subprocess.run(command, capture_output=True, check=True)
            self.assertIn(digest(setup).encode(),result.stdout)
            setup.write_bytes(b"mismatch")
            self.assertNotEqual(subprocess.run(command,capture_output=True).returncode,0)

    def test_shared_and_independent(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            src, out = root / "fixtures", root / "output"
            for name in REQUIRED:
                path = src / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"fixture")
            first = stage(src, out, "1.1.0")["packages"]
            verify(out, "1.1.0")
            (src / "unity/lt.exe").write_bytes(b"updated fixture")
            second = stage(src, out, "1.1.1")["packages"]
            self.assertEqual([key for key in first if first[key]!=second[key]], ["argos"])
            with self.assertRaises(ValueError):
                verify(out, "1.1.0")
            archive = out / (second["argos"]["sha256"]+".zip")
            archive.write_bytes(b"x"*archive.stat().st_size)
            with self.assertRaises(ValueError):
                verify(out, "1.1.1")
            (src / "minisbd/en.onnx").unlink()
            with self.assertRaises(ValueError):
                stage(src, out, "1.1.1")


if __name__ == "__main__":
    unittest.main()
