// Optional, explicitly requested local inference. No delivery to a remote service.
import assert from 'node:assert/strict'
import {basename,join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {pathToFileURL} from 'node:url'
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {python,harness,pinned,inference} from '../config.mjs'
import {checkHarness,hashFile,infer,parse,promptId,sha} from '../spark.mjs'
import {measure,request,sentences} from './math.mjs'

const options=Object.fromEntries(['live','replay','check','out','input','trace'].map(k=>
  [k,{type:['live','replay','check'].includes(k)?'boolean':'string'}]))
const {values:flags}=parseArgs({options})
if([flags.live,flags.replay,flags.check].filter(Boolean).length!==1 || !flags.out ||
   (flags.trace&&!flags.replay)||(flags.check&&flags.input))
  throw Error('Use exactly one of --live, --replay or --check and a new --out DIR. Only --replay accepts --trace.')
checkHarness()
const core=name=>import(pathToFileURL(join(harness,'packages/core/src',name)))
const {StructuredSkillExecutor}=await core('skills/structured-executor.js')
const {deliverableProblem,recentDeliverables}=await core('policy/delivery-check.js')
const here=import.meta.dirname, skill=join(here,'skill'), engine=join(harness,'resources/python')
const executor=new StructuredSkillExecutor({directory:engine})
const reads=['request.json','spark.json'], writes=['queue.csv','review.json']
const parameters={source:reads[0],readings:reads[1],queue:writes[0],report:writes[1]}
const config={skill:{id:'paired-times',executor:'operations.json'},baseDirectory:skill,
  operation:'paired',parameters,python,environment:{PATH:process.env.PATH,LANG:'en_US.UTF-8'}}
const json=async path=>JSON.parse(await readFile(path,'utf8'))
const save=(dir,f,v)=>writeFile(join(dir,f),JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600})
const dest=resolve(flags.out)
function validateTrace(trace,source) {
  for(const [k,v] of Object.entries(pinned)) assert.equal(trace.info[k],v,k)
  assert.deepEqual(trace.info.inference,inference)
  assert.equal(trace.info.promptId,promptId(),'Different prompt or settings')
  const rows=sentences(source)
  assert.equal(trace.records.length,rows.length)
  for(const [i,t] of trace.records.entries()){
    assert.equal(t.id,rows[i].id)
    assert.equal(t.http,200)
    assert.equal(t.textSha,sha(rows[i].text),'Changed claim '+rows[i].id)
    assert.deepEqual(t.parsed,parse(t.raw,t.finish),'Incorrect extraction '+rows[i].id)
  }
}
async function execute(directory) {
  const events=[]
  const authorize=async({tool,targets})=>{
    const allowed=tool==='read'?reads:tool==='write'?writes:[]
    assert(targets.length&&targets.every(p=>allowed.includes(basename(p))&&join(directory,basename(p))===p))
    events.push({tool,files:targets.map(p=>basename(p))})
  }
  const {result,receipt}=await executor.execute({...config,directory,authorize,signal:AbortSignal.timeout(60000)})
  for(const group of [receipt.inputs,receipt.outputs,receipt.executor])
    for(const entry of group) entry.path=basename(entry.path)
  const {artifacts,...summary}=result
  assert.deepEqual(artifacts.map(p=>basename(p)),writes)
  return {events,summary,receipt}
}
async function verify(dir) {
  const source=await json(join(dir,reads[0]))
  const stats=measure(request(source))
  const trace=await json(join(dir,reads[1]))
  validateTrace(trace,source)
  const {receipt,summary,events,mode,csvFound}=await json(join(dir,'harness.json'))
  assert(['live','replay'].includes(mode)&&csvFound===true)
  assert.equal(receipt.operation,config.operation)
  assert.deepEqual(receipt.parameters,parameters)
  assert.deepEqual(receipt.mutations,[])
  const check=async(items,paths)=>{
    assert.deepEqual(items.map(i=>i.path),paths.map(p=>basename(p)))
    for(const [i,p] of paths.entries()) assert.equal(await hashFile(p),items[i].sha256,'Digest mismatch for '+basename(p))
  }
  await check(receipt.inputs,reads.map(f=>join(dir,f)))
  await check(receipt.outputs,writes.map(f=>join(dir,f)))
  await check(receipt.executor,[join(skill,'operations.json'),join(skill,'timing.py'),
    join(engine,'execute.py'),join(engine,'tabular.py')])
  const problem=deliverableProblem(join(dir,writes[0]))
  if(problem) throw Error(problem)
  const report=await json(join(dir,writes[1]))
  assert.deepEqual(report.stats,stats,'Python and JS disagree on durations or pairing')
  assert.deepEqual(report.rows.map(t=>t.text),source.claims)
  assert.equal(summary.pairs,stats.n)
  assert.equal(summary.sentences,source.claims.length)
  assert.deepEqual(summary.counts,report.counts)
  // Re-run the exact operation on fresh inputs. This avoids trusting an edited queue or receipt.
  const scratch=await mkdtemp(join(tmpdir(),'counterrun-paired-'))
  try{
    const temp=await realpath(scratch)
    for(const name of reads) await writeFile(join(temp,name),await readFile(join(dir,name)),{flag:'wx'})
    const rerun=await execute(temp)
    assert.deepEqual(rerun.events,events)
    assert.deepEqual(rerun.summary,summary)
    for(const name of writes) assert.deepEqual(await readFile(join(temp,name)),await readFile(join(dir,name)),name)
  } finally { await rm(scratch,{recursive:true,force:true}) }
  console.log({mode,...summary,independentArithmetic:true,byteReplay:true})
}
if(!flags.check){
  const source=await json(resolve(flags.input||join(here,'example.json')))
  request(source)
  await mkdir(dest,{recursive:false,mode:0o700})
  const dir=await realpath(dest)
  await save(dir,reads[0],source)
  const trace=flags.live?await infer(sentences(source)):await json(resolve(flags.trace||join(here,'example-run/spark.json')))
  validateTrace(trace,source)
  await save(dir,reads[1],trace)
  const start=Date.now(),record=await execute(dir)
  const csvFound=recentDeliverables(dir,start-1000).includes(join(dir,writes[0]))
  assert(csvFound)
  await save(dir,'harness.json',{mode:flags.live?'live':'replay',...record,csvFound,elapsedMs:Date.now()-start})
}
await verify(await realpath(dest))
