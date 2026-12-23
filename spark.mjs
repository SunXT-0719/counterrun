import {execFileSync} from 'node:child_process'
import {createReadStream} from 'node:fs'
import {readFile, mkdtemp, rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {harness, inference, model, modelFile, pinned, settings} from './config.mjs'
import {instruction, messages, schema} from './prompt.mjs'

const core = name => import(pathToFileURL(join(harness,'packages/core/src',name)))
export const sha = data => createHash('sha256').update(data).digest('hex')
export const promptId = () => sha(JSON.stringify({instruction, schema, inference, messages:messages('')}))
export async function hashFile(file) {
  const hasher = createHash('sha256')
  for await (const chunk of createReadStream(file)) hasher.update(chunk)
  return hasher.digest('hex')
}
export function checkHarness() {
  const commit = execFileSync('git',['-C',harness,'rev-parse','HEAD'],{encoding:'utf8'}).trim()
  if (commit !== pinned.harness) throw Error('Use the harness checkout pinned in config.mjs')
  execFileSync('git',['-C',harness,'diff','--quiet','HEAD','--','packages/core/src','resources/python','resources/local-model/runtime.json'])
  return commit
}
export function parse(raw,finish) {
  if (finish !== 'stop') return null
  let item
  try { item=JSON.parse(raw) } catch { return null }
  if (!item || Object.keys(item).length !== 2) return null
  if (schema.required.some(k=>!schema.properties[k].enum.includes(item[k]))) return null
  return item
}
const duration = start => Math.round((performance.now()-start)*10)/10
export async function infer(sentences) {
  checkHarness()
  console.log('Verifying the local GGUF before launch')
  if (await hashFile(modelFile) !== pinned.sha256) throw Error('Unexpected GGUF hash')
  const {LlamaRuntime} = await core('model/llama-runtime.js')
  const {LocalModelGateway} = await core('model/local-gateway.js')
  const base=join(harness,'resources/local-model')
  const pin=JSON.parse(await readFile(join(base,'runtime.json'),'utf8'))
  if(pin.commit !== pinned.runtime) throw Error('Unexpected llama.cpp runtime')
  const target=process.platform+'-'+process.arch
  const runtimeRoot=await mkdtemp(join(tmpdir(),'counterrun-'))
  const rt=new LlamaRuntime({directory:join(base,'runtime',target),root:runtimeRoot,pin})
  let lease
  const gate=new LocalModelGateway({acquire:async id=>{
    if(id!==model) throw Error('Unexpected model ID')
    return {runtime:lease,release:()=>{}}
  }})
  const start=performance.now()
  try {
    lease=await rt.start({model:{id:model},settings,filename:modelFile,extra:['--log-verbosity','4'],
      signal:AbortSignal.timeout(90000),cacheRamMiB:64})
    const ep=await gate.start()
    const endpoint=new URL(ep.baseURL+'/chat/completions')
    if(!['127.0.0.1','[::1]','localhost'].includes(endpoint.hostname)) throw Error('Non-loopback endpoint')
    const info={...pinned, target, device:lease.device, status:lease.status, settings, inference,
      node:process.version, promptId:promptId(), path:endpoint.pathname,
      loopback:endpoint.hostname, started:new Date().toISOString(), startupMs:duration(start),
      log:lease.logs.split('\n').map(s=>s.trim()).filter(s=>/using device |offloaded .*layers|KV buffer size/.test(s)
        && !/\/Users\/|\btoken\b|[A-Za-z]:\\|\/home\//i.test(s))}
    console.log(JSON.stringify({model,device:info.device,loopback:info.loopback,startupMs:info.startupMs}))
    const records=[]
    for(const {id,text} of sentences){
      const t=performance.now()
      const body={model,...inference,messages:messages(text),response_format:{type:'json_schema',
        json_schema:{name:'proposition',strict:true,schema}}}
      const response=await fetch(endpoint,{method:'POST',redirect:'error',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+ep.token},
        body:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
      if(!response.ok) throw Error('Local inference HTTP '+response.status+' for '+id)
      const data=await response.json()
      const choice=data.choices?.[0]
      const raw=choice?.message?.content??''
      const finish=choice?.finish_reason??'missing'
      const row={id,textSha:sha(text),http:response.status,raw,finish,
        tokens:[data.usage?.prompt_tokens??null,data.usage?.completion_tokens??null],
        ms:duration(t),parsed:parse(raw,finish)}
      console.log(id,raw,row.ms+'ms')
      records.push(row)
    }
    info.totalMs=duration(start)
    return {info,records}
  } finally {
    try { await gate.stop() } finally {
      try { await rt.stop() } finally { await rm(runtimeRoot,{recursive:true,force:true}) }
    }
  }
}
