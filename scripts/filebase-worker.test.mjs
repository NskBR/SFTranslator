import test from "node:test";
import assert from "node:assert/strict";
import worker from "./filebase-worker.mjs";

test("only canonical ZIP names reach Filebase configuration checks",async()=>{
  const root="https://example.test/sftranslator/desktop/native/";
  const filename="a".repeat(64)+".zip";
  const status=async(name,method="GET")=>(await worker.fetch(new Request(root+name,{method}),{})).status;
  for(const name of [filename,filename.toUpperCase(),filename.slice(1),"arbitrary.zip",filename+"?x=1",filename+".exe"]){
    assert.equal(await status(name),name===filename?503:404);
  }
  assert.equal(await status(filename,"HEAD"),503);
  assert.equal(await status(filename,"POST"),405);
});
