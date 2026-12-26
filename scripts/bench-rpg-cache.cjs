// Run with node scripts/bench-rpg-cache.cjs [plugin.js]
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sft-bench-'));
const cacheFile = path.join(temp, 'translations.json');
let writes = 0, flush;
const disk = { ...fs, writeFileSync(...args) { writes++; fs.writeFileSync(...args); } };
const context = {
    Game_Message: class {}, Window_Message: class {}, Window_Base: class {},
    PluginManager: { parameters: () => ({ cacheFile }) },
    require(name) {
        if (name === 'fs') return disk;
        if (name === 'http') throw Error('use mock fetch');
        return require(name);
    },
    addEventListener(name, fn) { if (name === 'pagehide') flush = fn; },
    console: {warn() {}, info() {}}, setTimeout, clearTimeout,
    fetch: async (_, options) => ({ok: true, json: async () => ({translatedText: 'PB '+JSON.parse(options.body).q})})
};
context.window = context;
vm.runInNewContext(fs.readFileSync(process.argv[2] || 'engines/rpgmaker/js/SFTranslator.js','utf8'), context);
(async () => {
    const start = performance.now();
    for (let i=0; i<100; i++) {
        assert.equal(await context.SFTranslatorRPGMaker.translateText('Item '+i), 'PB Item '+i);
    }
    if (flush) flush();
    const ms = performance.now()-start;
    assert.equal(JSON.parse(fs.readFileSync(cacheFile,'utf8')).length,100);
    console.log({writes,ms});
})().finally(() => fs.rmSync(temp,{recursive:true}));
