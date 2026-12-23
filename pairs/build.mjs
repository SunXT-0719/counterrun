// Make a portable, offline review desk. The optional CLI check re-runs the operation itself.
import {readFile, writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {request,measure,sentences} from './math.mjs'
import {sha,parse,promptId} from '../spark.mjs'
import {pinned} from '../config.mjs'
import assert from 'node:assert/strict'

const {values:{run,out}}=parseArgs({options:{run:{type:'string'},out:{type:'string'}}})
if(!out) throw Error('Use --out NEW.html and optionally --run DIR')
const here=import.meta.dirname, dir=run?resolve(run):join(here,'example-run')
const read=(path,file)=>readFile(join(path,file),'utf8')
const record=JSON.parse(await read(dir,'harness.json'))
const {receipt}=record
assert.equal(receipt.operation,'paired')
assert.deepEqual(receipt.mutations,[])
assert.deepEqual(receipt.parameters,{source:'request.json',readings:'spark.json',queue:'queue.csv',report:'review.json'})
assert(record.csvFound&&['live','replay'].includes(record.mode))
const contents={}
for(const [group,keys,from] of [
  ['inputs',['request.json','spark.json'],dir],
  ['outputs',['queue.csv','review.json'],dir],
  ['executor',['operations.json','timing.py'],join(here,'skill')]]){
  const files=group==='executor'?receipt.executor.slice(0,2):receipt[group]
  assert.deepEqual(files.map(f=>f.path),keys)
  for(const entry of files) {
    const body=await read(from,entry.path)
    assert.equal(sha(body),entry.sha256,'Changed '+entry.path)
    contents[entry.path]=body
  }
}
const source=JSON.parse(contents['request.json']),trace=JSON.parse(contents['spark.json'])
const report=JSON.parse(contents['review.json']), csv=contents['queue.csv']
assert.deepEqual(report.stats,measure(request(source)))
assert.deepEqual(report.rows.map(t=>t.text),source.claims)
for(const [k,v] of Object.entries(pinned)) assert.equal(trace.info[k],v,k)
assert.equal(trace.info.promptId,promptId())
assert.equal(trace.records.length,source.claims.length)
for(const [i,s] of sentences(source).entries()){
  const t=trace.records[i]
  assert.equal(t.id,s.id)
  assert.equal(report.rows[i].id,s.id)
  assert.equal(t.textSha,sha(s.text))
  assert.deepEqual(t.parsed,parse(t.raw,t.finish))
}
const isExample = !run
if(isExample){
  assert.deepEqual(source,JSON.parse(await read(here,'example.json')))
  assert.equal(source.csv,await read(here,'example.csv'))
  assert.equal(record.mode,'live')
}
const data=JSON.stringify({isExample,source,record,trace,report,csv})
  .replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
const math=(await read(here,'math.mjs')).replace(/^export /gm,'')
const app=await read(here,'desk.js'),style=await read(here,'desk.css')
assert(!/<\/script\b/i.test(math+app)&&!/<\/style\b/i.test(style))
const html=`<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="color-scheme" content="light">
<title>Counterrun · 配对计时</title>
<style>${style}</style>
<body>
<header id="head"></header>
<main id="app"></main>
<footer id="foot"></footer>
<script id="proof" type="application/json">${data}</script>
<script>
'use strict'
${math}
${app}
</script>
</body>
</html>
`
await writeFile(resolve(out),html,{flag:'wx',mode:0o600})
console.log('Verified inputs, outputs, skill, model readings and paired counts.',out)
