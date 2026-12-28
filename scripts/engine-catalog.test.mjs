import { test } from "node:test";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
  appendFileSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

test("accepts a clean checkout and rejects changes to the payload, version or signature", (t) => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const dest = mkdtempSync(join(tmpdir(), "sft-catalog-"));
  t.after(() => rmSync(dest, { force: true, recursive: true }));
  const copy = (name) => {
    mkdirSync(dirname(join(dest, name)), { recursive: true });
    copyFileSync(join(root, name), join(dest, name));
  };
  const script = "scripts/engine-catalog.mjs";
  const manifest = "engines/manifest.json";
  [script, manifest, "engines/latest.json", "engines/catalog.pub"].forEach(copy);
  const catalog = JSON.parse(readFileSync(join(root, manifest), "utf8"));
  for (const m of catalog.modules) {
    const dir = "engines/" + m.files[0].path.split("/")[0];
    copy(dir + "/engine.json");
    copy(dir + "/changelog.json");
    for (const f of m.files) copy("engines/" + f.path);
  }
  function check(ok) {
    const r = spawnSync(process.execPath, [script, "check"], {
      cwd: dest,
      encoding: "utf8",
    });
    assert.equal(r.status, ok ? 0 : 1, r.stderr);
  }
  check(true);
  writeFileSync(join(dest, "engines/latest.json"), "{}");
  check(false);
  copy("engines/latest.json");
  const notes = "engines/" + catalog.modules[0].files[0].path.split("/")[0] + "/changelog.json";
  writeFileSync(join(dest, notes), JSON.stringify([{version:catalog.modules[0].version,additions:["Texto divergente"]}]));
  check(false);
  copy(notes);
  const file = "engines/" + catalog.modules[0].files[0].path;
  appendFileSync(join(dest, file), "!");
  check(false);
  copy(file);
  const m = catalog.modules[0];
  m.version = "99.0.0";
  writeFileSync(join(dest, manifest), JSON.stringify(catalog));
  check(false);
  m.version = JSON.parse(
    readFileSync(join(root, manifest), "utf8"),
  ).modules[0].version;
  m.signature = catalog.modules[1].signature;
  writeFileSync(join(dest, manifest), JSON.stringify(catalog));
  check(false);
});
