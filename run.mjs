import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {basename, join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {mkdir, mkdtemp, writeFile, readFile, realpath, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {root, harness, pinned, python} from './config.mjs'
import {checkHarness, hashFile, infer, parse, promptId, sha} from './spark.mjs'

const options = Object.fromEntries(['live','replay','check','out','trials','claims','trace'].map(k=>
  [k,{type:['live','replay','check'].includes(k)?'boolean':'string'}]))
const {values:flags} = parseArgs({options})
if([flags.live,flags.replay,flags.check].filter(Boolean).length!==1 || !flags.out ||
  ((flags.live||flags.check)&&flags.trace)) {
  throw Error('Choose --live, --replay or --check and supply --out DIR. Only --replay takes --trace FILE.')
}
checkHarness()
const core = name=>import(pathToFileURL(join(harness,'packages/core/src',name)))
const {StructuredSkillExecutor}=await core('skills/structured-executor.js')
const {deliverableProblem,recentDeliverables}=await core('policy/delivery-check.js')
const skill=join(root,'skill')
const engine=join(harness,'resources/python')
const executor = new StructuredSkillExecutor({directory:engine})
const inputs=['trials.jsonl','claims.json','spark.json']
const outputs=['review.csv','review.json']
const params={trials:inputs[0],sentences:inputs[1],interpretations:inputs[2],queue:outputs[0],report:outputs[1]}
const config={skill:{id:'counterrun',executor:'operations.json'},baseDirectory:skill,
  operation:'review',parameters:params,python,environment:{PATH:process.env.PATH,LANG:'en_US.UTF-8'}}
const file=async f=>readFile(f,'utf8')
const json=async f=>JSON.parse(await file(f))
const add=(f,s)=>writeFile(f,s,{flag:'wx'})
const save=(f,obj)=>add(f,JSON.stringify(obj,null,2)+'\n')
const checkName = s=>typeof s==='string' && /^[A-Za-z][\w-]{0,30}$/.test(s)
const validate = (sentences,source)=>{
  assert(Array.isArray(sentences)&&sentences.length>0&&sentences.length<=500,'Use 1..500 sentences')
  const ids=new Set()
  const shapes=new Set(source.trim().split('\n').map(line=>{
    const row=JSON.parse(line)
    return row.history+'+'+row.chunk
  }))
  for(const s of sentences){
    assert.deepEqual(Object.keys(s).sort(),['id','shape','text'])
    assert(checkName(s.id)&&!ids.has(s.id),'Use unique letter-led IDs')
    ids.add(s.id)
    assert(shapes.has(s.shape),'Unmeasured shape for '+s.id)
    assert(typeof s.text==='string' && s.text.trim() && s.text.length<=360 && !/[\u0000-\u001f]/.test(s.text),
      'Use one short sentence for '+s.id)
  }
}
function verifyTrace(trace, sentences) {
  for(const [k,v] of Object.entries(pinned)) assert.equal(trace.info[k],v,k)
  assert.equal(trace.info.promptId,promptId(),'Prompt or settings changed. Run live again.')
  assert.equal(trace.records.length,sentences.length)
  trace.records.forEach((t,i)=>{
    const s=sentences[i]
    assert.equal(t.id,s.id)
    assert.equal(t.http,200)
    assert.equal(t.textSha,sha(s.text),'Sentence changed for '+s.id)
    assert.deepEqual(t.parsed,parse(t.raw,t.finish),'Incorrect extraction for '+s.id)
  })
}
async function execute(directory, hook=null){
  const events=[]
  const authorize=async ({tool,targets})=>{
    const known=tool==='read'?inputs:tool==='write'?outputs:[]
    assert(targets.length>0 && targets.every(f=>known.includes(basename(f)) && join(directory,basename(f))===f),
      'Unlisted path or operation')
    events.push({tool,files:targets.map(t=>basename(t))})
    if(hook&&tool==='write') await hook()
  }
  const {result,receipt}=await executor.execute({...config,directory,authorize,signal:AbortSignal.timeout(60000)})
  for (const list of [receipt.inputs,receipt.outputs,receipt.executor]) {
    for(const entry of list) entry.path=basename(entry.path)
  }
  const {artifacts,...summary}=result
  assert.deepEqual(artifacts.map(x=>basename(x)),outputs)
  return {events,summary,receipt}
}
async function inspect(d){
  const trace=await json(join(d,'spark.json'))
  const sentences=await json(join(d,'claims.json'))
  validate(sentences,await file(join(d,'trials.jsonl')))
  verifyTrace(trace,sentences)
  const {receipt}=await json(join(d,'harness.json'))
  assert.equal(receipt.operation,'review')
  assert.deepEqual(receipt.parameters,params)
  assert.deepEqual(receipt.mutations,[])
  const check=async (items,files)=>{
    assert.deepEqual(items.map(i=>i.path),files.map(f=>basename(f)))
    for(const [i,f] of files.entries()) assert.equal(await hashFile(f),items[i].sha256,'Digest mismatch for '+basename(f))
  }
  await check(receipt.inputs,inputs.map(f=>join(d,f)))
  await check(receipt.outputs,outputs.map(f=>join(d,f)))
  await check(receipt.executor,[join(skill,'operations.json'),join(skill,'judge.py'),join(engine,'execute.py'),join(engine,'tabular.py')])
  const problem=deliverableProblem(join(d,outputs[0]))
  if(problem) throw Error(problem)
  const verification=execFileSync(python,['-I','-B',join(root,'analysis/verify.py'),d],{encoding:'utf8'})
  return JSON.parse(verification)
}
async function controls(d){
  // Inject faults in an isolated copy. The real output directory is read-only here.
  const scratch=await realpath(await mkdtemp(join(tmpdir(),'counterrun-check-')))
  try {
    const empty=join(scratch,'blank.csv')
    await add(empty,'')
    const blank=deliverableProblem(empty)
    assert(blank && blank.includes('blank.csv'))
    for(const name of inputs) await add(join(scratch,name),await file(join(d,name)))
    const f=join(scratch,'claims.json')
    let changed
    try {
      await execute(scratch, async ()=>writeFile(f,(await file(f))+' '))
    } catch (e) {
      if(!e.message.includes('changed while awaiting approval')) throw e
      changed=JSON.parse(e.message).message
    }
    assert(changed,'Modified input not caught')
    await writeFile(f,await file(join(d,'claims.json')))
    for(const name of [...outputs,'harness.json']) await add(join(scratch,name),await file(join(d,name)))
    await writeFile(join(scratch,outputs[0]),'valid UTF-8 but incomplete\n')
    const passesTextCheck=deliverableProblem(join(scratch,outputs[0]))===null
    await assert.rejects(inspect(scratch),/Digest mismatch for review.csv/)
    return {empty:blank,changed,passesTextCheck,edited:'Digest mismatch for review.csv'}
  } finally { await rm(scratch,{recursive:true,force:true}) }
}
const dest = resolve(flags.out)
if(flags.check){
  console.log(await inspect(await realpath(dest)))
} else {
  const sentences=await json(resolve(flags.claims||join(root,'cases/claims.json')))
  const source=await file(resolve(flags.trials||join(root,'cases/trials.jsonl')))
  validate(sentences,source)
  await mkdir(dest,{recursive:false}) // fail if anything already exists here
  const d=await realpath(dest)
  await add(join(d,inputs[0]),source)
  await save(join(d,inputs[1]),sentences)
  const trace=flags.live?await infer(sentences):await json(resolve(flags.trace||join(root,'proof/reference/spark.json')))
  verifyTrace(trace,sentences)
  await save(join(d,inputs[2]),trace)
  const start=Date.now()
  const record=await execute(d)
  const csvFound=recentDeliverables(d,start-1000).includes(join(d,outputs[0]))
  assert(csvFound)
  await save(join(d,'harness.json'),{mode:flags.live?'live':'replay',...record,csvFound,
    elapsedMs:Date.now()-start})
  const checks=await inspect(d)
  const faults=await controls(d)
  await save(join(d,'checks.json'),{checks,faults})
  console.log(record.events,record.summary,checks,faults)
}
