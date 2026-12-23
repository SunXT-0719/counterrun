import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile,cp} from 'node:fs/promises'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {request,pairs,decimal,measure,reduction} from './math.mjs'

const home=import.meta.dirname, normal=[]
let state=681729
const rand=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n}
const ms=x=>Math.floor(x/1e6)+'.'+String(x%1e6).padStart(6,'0')
function record(csv){
  const stats=measure(pairs(csv))
  normal.push({csv,stats,reduction:reduction(stats),a:decimal(stats.twiceA),
    b:decimal(stats.twiceB),delta_us:decimal(stats.twiceDelta,true)})
}
for(let t=0;t<270;t++){
  const n=t===269?2000:1+rand(75)
  const rows=['pair,first,a_ms,b_ms']
  for(let i=0;i<n;i++){
    const a=1+rand(999999)*1000000+rand(999999)
    const b=[a,a+1,a-1||1,1+rand(10000000),a,999999999999][rand(6)]
    rows.push(['x'+(i+1),'AB?'[rand(3)],ms(a),ms(b)].join(','))
  }
  record((t%3?'':'\ufeff')+rows.join(t%2?'\r\n':'\n').replaceAll(',',t%4?',':'\t'))
}
for(const t of ['p1,A,0.000001,999999.999999','p1,?,999999.999999,0.000001',
     'p1,B,200,199.99','p1,?,3,4\np2,B,4,3','p1,B,0.000001,0.000002\np2,A,1.012312,0.000003'])
  record('pair,first,a_ms,b_ms\n'+t+'\n')
const broken=['','a_ms,b_ms','a_ms,b_ms\n'+('1,2\n'.repeat(2001)),
 'a_ms,b_ms\n1,3\n\n1,1','a_ms,b_ms\n2,3,4','a_ms,b_ms\n1,','a_ms\tb_ms\n1\t2\t',
 'pair,first,a_ms,b_ms\na,A,1,1\na,B,2,2','pair,first,a_ms,b_ms\na,first,1,1',
 'pair,first,a_ms,b_ms\n=1,A,1,1','pair,first,a_ms,b_ms\nz.A-1,AB,1,2',
 ...['0.000000','-1','1.1111111','0000001','1e2','NaN','0','Infinity','+1','"1"','1.'].map(x=>'a_ms,b_ms\n1,'+x)]
for(const csv of broken)assert.throws(()=>pairs(csv))
for(const x of [{scope:'auto'},{version:2},{claims:[]},{claims:['\u0000']},{claims:['a'.repeat(361)]},{note:'bad'}])
  assert.throws(()=>request({version:1,scope:'layer',csv:'a_ms,b_ms\n1,2',claims:['Ok'],...x}))
const output=execFileSync(process.env.PYTHON||'python3',['-IB',path.join(home,'parity.py')],
  {input:JSON.stringify({normal,broken}),encoding:'utf8'})
console.log(output.trim())
const folder=await mkdtemp(path.join(tmpdir(),'counterrun-desk-test-'))
try{
  const fresh=path.join(folder,'fresh.html'), copy=path.join(folder,'copy')
  const build=(...flags)=>execFileSync(process.execPath,[path.join(home,'build.mjs'),...flags],{stdio:'pipe'})
  build('--out',fresh)
  assert.deepEqual(await readFile(fresh),await readFile(path.join(home,'../docs/pairs.html')))
  await cp(path.join(home,'example-run'),copy,{recursive:true})
  await writeFile(path.join(copy,'queue.csv'),'wrong\n',{flag:'a'})
  assert.throws(()=>build('--run',copy,'--out',path.join(folder,'fail.html')),/Changed queue.csv/)
  console.log('Rebuilt the desk byte-for-byte and detected an altered CSV.')
}finally{await rm(folder,{recursive:true,force:true})}
