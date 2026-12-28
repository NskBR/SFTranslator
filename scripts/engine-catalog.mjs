// Local publisher. The encrypted Ed25519 secret never goes into git.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../engines/", import.meta.url));
const pub = join(root, "catalog.pub"),
  manifest = join(root, "manifest.json");
const mode = process.argv[2];
const layout = {
  godot: ["godot/translator.gd", "godot/translator3.gd"],
  rpgmaker: ["rpgmaker/js/SFTranslator.js"],
  unreal: ["unreal/observer.lua"],
  renpy: [
    "uat-renpy/game/uat_hook.rpy",
    "uat-renpy/uat/uat_hook.py",
    "uat-renpy/uat/uat_hook_legacy.py",
    "uat-renpy/uat/uat_log.py",
    "uat-renpy/uat/uat_lt.py",
  ],
  unity: ["uat-unity/loaders.json"],
};
function dpapi(operation, input) {
  const cmd =
    "Add-Type -AssemblyName System.Security; $data=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::" +
    operation +
    "($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))";
  return Buffer.from(
    execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", cmd],
      { input: input.toString("base64"), windowsHide: true },
    )
      .toString()
      .trim(),
    "base64",
  );
}
let secret;
if (mode === "init" || mode === "sign" || mode === "component") {
  const dir = join(process.env.LOCALAPPDATA, "SFTranslator", "publisher");
  const path = join(dir, "engines.ed25519.dpapi");
  if (mode === "init") {
    assert(
      !existsSync(pub) && !existsSync(path),
      "Já existe uma chave. Rotação automática bloqueada.",
    );
    mkdirSync(dir, { recursive: true });
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    writeFileSync(
      path,
      dpapi("Protect", privateKey.export({ type: "pkcs8", format: "der" })),
      { flag: "wx" },
    );
    writeFileSync(
      pub,
      publicKey
        .export({ type: "spki", format: "der" })
        .subarray(-32)
        .toString("base64") + "\n",
      { flag: "wx" },
    );
    console.log("Chave de publicação protegida pelo Windows em", path);
    process.exit(0);
  }
  secret = createPrivateKey({
    key: dpapi("Unprotect", readFileSync(path)),
    format: "der",
    type: "pkcs8",
  });
}
assert(
  ["check", "sign", "notes", "component"].includes(mode),
  "Use init, sign, notes ou check.",
);
const key = createPublicKey({
  format: "der",
  type: "spki",
  key: Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"),
    Buffer.from(readFileSync(pub, "utf8").trim(), "base64"),
  ]),
});
const previous = existsSync(manifest)
  ? JSON.parse(readFileSync(manifest, "utf8"))
  : { modules: [] };
function message(m) {
  return Buffer.from(
    [
      "SFTranslator/1",
      m.id,
      m.version,
      m.minApp,
      ...m.files.map((f) => f.path + " " + f.size + " " + f.sha256),
    ].join("\n"),
  );
}
const modules = Object.entries(layout).map(([id, paths]) => {
  const cfg = JSON.parse(
    readFileSync(join(root, paths[0].split("/")[0], "engine.json"), "utf8"),
  );
  for (const n of [cfg.version, cfg.minApp])
    assert(
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(n),
      "Versão inválida",
    );
  const files = paths.map((path) => {
    const bytes = Buffer.from(
      readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n"),
    );
    assert(bytes.length > 0 && bytes.length <= 2 * 1024 * 1024);
    return {
      path,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  });
  const m = { id, version: cfg.version, minApp: cfg.minApp, files };
  const old = previous.modules.find((x) => x.id === id);
  if (old && !message(old).equals(message(m))) {
    assert(
      m.version.localeCompare(old.version, "en", { numeric: true }) > 0,
      "Aumente a versão de " + id + " em engine.json antes de assinar.",
    );
  }
  m.signature =
    mode === "sign"
      ? sign(null, message(m), secret).toString("base64")
      : old?.signature;
  assert(
    m.signature &&
      verify(null, message(m), key, Buffer.from(m.signature, "base64")),
    "Assinatura inválida para " + id,
  );
  return m;
});
const changelogs = {};
for (const { id, version } of modules) {
  const path = join(root, layout[id][0].split("/")[0], "changelog.json");
  const notes = JSON.parse(readFileSync(path, "utf8"));
  assert(
    Array.isArray(notes) && notes[0]?.version === version,
    "Faltam notas para " + id + " " + version,
  );
  for (const [i, entry] of notes.entries()) {
    assert(
      typeof entry.version === "string" &&
        /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(entry.version),
      path,
    );
    if (i)
      assert(
        notes[i - 1].version.localeCompare(entry.version, "en", {
          numeric: true,
        }) > 0,
        "Ordene as versões da mais nova para a mais antiga em " + path,
      );
    assert(Object.keys(entry).length > 1, path);
    for (const [kind, items] of Object.entries(entry)) {
      if (kind === "version") continue;
      assert(
        ["additions", "improvements", "fixes"].includes(kind) &&
          Array.isArray(items) &&
          items.length &&
          items.every(
            (t) => typeof t === "string" && t.trim() && t.length <= 500,
          ),
        path,
      );
    }
  }
  changelogs[id] = notes;
}
const ids = ["argos", "renpy", "minisbd", "ue4ss"];
const components = [...(previous.components ?? [])];
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function nativeMessage({ id, version, minApp, package: p, notes }) {
  assert(ids.includes(id) && semver.test(version) && semver.test(minApp));
  assert(typeof notes === "string" && Buffer.byteLength(notes) <= 2048);
  for (const digest of [p.sha256, p.tree])
    assert(/^[a-f0-9]{64}$/.test(digest));
  for (const [v, limit] of [
    [p.size, 536870912],
    [p.unpacked, 2147483648],
    [p.files, 50000],
  ])
    assert(Number.isSafeInteger(v) && v > 0 && v <= limit);
  return Buffer.from(
    [
      "SFTranslator/native/windows-x64/1",
      id,
      version,
      minApp,
      p.sha256,
      p.tree,
      p.size,
      p.unpacked,
      p.files,
      notes,
    ].join("\n"),
  );
}
function checkNative(c) {
  assert(
    verify(null, nativeMessage(c), key, Buffer.from(c.signature, "base64")),
    "Assinatura inválida para " + c.id,
  );
}
assert.equal(new Set(components.map((c) => c.id)).size, components.length);
components.forEach(checkNative);
if (mode === "component") {
  const [id, version, minApp, notes] = process.argv.slice(3);
  assert(
    ids.includes(id) &&
      semver.test(version) &&
      semver.test(minApp) &&
      notes?.trim(),
  );
  const index = components.findIndex((c) => c.id === id);
  const old = components[index];
  assert(
    version.localeCompare(old?.version ?? "1.0.0", "en", { numeric: true }) > 0,
    "Incremente a versão da dependência.",
  );
  execFileSync(
    "py",
    [
      "-3.12",
      join(root, "../scripts/native_packages.py"),
      "check-component",
      id,
      version,
    ],
    { stdio: "inherit" },
  );
  const data = JSON.parse(
    readFileSync(
      join(root, "../release/components", id, "native.json"),
      "utf8",
    ),
  );
  const entry = { id, version, minApp, notes, package: data.packages[id] };
  assert(
    data.version === version && entry.package.sha256 !== old?.package.sha256,
  );
  entry.signature = sign(null, nativeMessage(entry), secret).toString("base64");
  checkNative(entry);
  if (old) components[index] = entry;
  else components.push(entry);
}
const catalog = { schema: 1, modules, changelogs };
if (components.length) catalog.components = components;
assert(
  Buffer.byteLength(JSON.stringify(catalog, null, 2)) + 1 <= 65536,
  "Catálogo excede 64 KiB",
);
const latest = join(root, "latest.json");
if (secret || mode === "notes") {
  const body = JSON.stringify(catalog, null, 2) + "\n";
  writeFileSync(manifest, body);
  writeFileSync(latest, body);
} else {
  assert.deepEqual(previous, catalog);
  assert.deepEqual(JSON.parse(readFileSync(latest, "utf8")), catalog);
}
console.log(
  "Catálogo assinado e conferido:",
  modules.map((m) => m.id + " " + m.version).join(", "),
);
