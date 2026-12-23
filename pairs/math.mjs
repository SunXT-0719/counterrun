// The browser and the CLI use identical, integer-nanosecond arithmetic.
// The Python Harness operation parses and calculates a second time independently.
function fail(code,line=0) {
  throw Object.assign(new Error(code+(line?' (line '+line+')':'')), {code,line})
}
function duration(ns,line) {
  if(!/^\d{1,6}(?:\.\d{1,6})?$/.test(ns)) fail('DURATION',line)
  const [whole,fraction='']=ns.split('.')
  const value=Number(whole)*1000000+Number(fraction.padEnd(6,'0'))
  if(value<=0) fail('DURATION',line)
  return value
}
export function pairs(source) {
  if(typeof source!=='string'||source.length>150000) fail('LENGTH')
  const lines=source.replace(/^\uFEFF/,'').split(/\r\n?|\n/)
  while(lines.length&&/^[\t ]*$/.test(lines.at(-1))) lines.pop()
  const delimiter=lines[0]?.includes('\t')?'\t':','
  const fields=s=>s.split(delimiter).map(t=>t.replace(/^ +| +$/g,''))
  const header=fields(lines.shift()??'')
  const compact=header.length===2
  if(![2,4].includes(header.length)||header.join('|')!==(compact?'a_ms|b_ms':'pair|first|a_ms|b_ms'))
    fail('HEADER',1)
  if(!lines.length||lines.length>2000) fail('COUNT')
  const seen=new Set()
  return lines.map((t,i)=>{
    const line=i+2, row=fields(t)
    if(row.length!==header.length) fail('COLUMNS',line)
    const [id,first,a,b]=compact?['r'+(i+1),'?',...row]:row
    if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,30}$/.test(id)) fail('ID',line)
    if(seen.has(id)) fail('DUP',line)
    seen.add(id)
    if(!['A','B','?'].includes(first)) fail('FIRST',line)
    const left=duration(a,line), right=duration(b,line)
    return {id,first,a:left,b:right,delta:right-left,line}
  })
}
export function request(value) {
  if(!value||Object.keys(value).sort().join(',')!=='claims,csv,scope,version'||
     value.version!==1||value.scope!=='layer') fail('SCOPE')
  if(!Array.isArray(value.claims)||!value.claims.length||value.claims.length>40||
     !value.claims.every(t=>typeof t==='string' && t.trim() &&
       !/[\u0000-\u001f\u007f\u2028\u2029\uD800-\uDFFF]/u.test(t)&&[...t].length<=360))
    fail('CLAIMS')
  return pairs(value.csv)
}
function med2(numbers) {
  const x=numbers.slice().sort((a,b)=>a-b),mid=x.length>>1
  return x[mid]+x[mid-1+(x.length%2)]
}
function sliceStats(rows) {
  const n=rows.length
  const wins=rows.filter(r=>r.delta<0).length,ties=rows.filter(r=>!r.delta).length
  return {n,wins,ties,losses:n-wins-ties,twiceDelta:n?med2(rows.map(r=>r.delta)):null}
}
export function measure(rows) {
  if(!rows.length) fail('COUNT')
  return {...sliceStats(rows),twiceA:med2(rows.map(r=>r.a)),twiceB:med2(rows.map(r=>r.b)),
    firstFail:rows.find(r=>r.delta>=0)?.id??null,
    order:Object.fromEntries(['A','B','?'].map(k=>[k,sliceStats(rows.filter(r=>r.first===k))]))}
}
// Values stored at twice the median preserve the half nanosecond for even samples.
export function fixedRatio(num,den,places) {
  const n=BigInt(Math.abs(num))*10n**BigInt(places),d=BigInt(den)
  const value=(n*2n+d)/(2n*d), sign=num<0&&value?'-':''
  const digits=String(value).padStart(places+1,'0')
  return sign+(places ? digits.slice(0,-places)+'.'+digits.slice(-places) : digits)
}
export function reduction(stats,places=2) {
  return fixedRatio(100*(stats.twiceA-stats.twiceB),stats.twiceA,places)
}
export function decimal(twiceNs,micro=false) {
  if(twiceNs===null) return '—'
  return fixedRatio(twiceNs,micro?2000:2000000,micro?4:7).replace(/\.?0+$/,'')
}
export function sentences(obj) {
  return obj.claims.map((text,i)=>({text,id:'P'+String(i+1).padStart(2,'0')}))
}
