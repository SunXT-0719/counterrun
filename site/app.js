'use strict'
const app = JSON.parse(document.querySelector('#data').textContent)
const el = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const state={suite:0,page:'desk',step:0,index:0,pair:-1,filter:'*',query:'',zh:true,mobile:false,marks:{},score:2,vote:''}
const L=(zh,en)=>state.zh?zh:en
const suite=()=>app.suites[state.suite]
const current=()=>suite().report.rows[state.index]
const stats=()=>suite().report.shapes[current().shape]
const markkey=()=>state.suite+'-'+current().id
const fmt=(x,n=2)=>Number(x).toLocaleString('en-US',{maximumFractionDigits:n,minimumFractionDigits:n})
const json=x=>esc(JSON.stringify(x,null,2))
const names=()=>({MATCH:L('吻合','Match'),CONFLICT:L('不符','Conflict'),REVIEW:L('待复核','Review')})
const tags=s=>`<span class="tag ${s}"><span class="dot"></span>${esc(names()[s])}</span>`
const btn=(a,txt,cls='',attrs='')=>`<button type="button" class="${cls}" data-go="${a}" ${attrs}>${txt}</button>`
const metrics=(label,value,note)=>`<div class="num"><small>${label}</small><b>${value}</b><div class="tiny">${note}</div></div>`
const field=(k,v)=>`<div class="kv"><span class="muted">${k}</span><b>${v}</b></div>`
const code=(title,body)=>`<div class="code"><div class="eyebrow">${title}</div><pre>${body}</pre></div>`
const table=(heads,rows,sel=-1)=>`<div class="table"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row,i)=>`<tr class="${i===sel?'is-active':''}">${row.map(s=>`<td>${s}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
const labelShape=r=>r.shape.split('+').map(x=>fmt(x,0)).join(' + ')
const labelSet=i=>app.scores?(i?L('新样本','Fresh'):L('实测演示','Live demo')):L('本地批次','Local batch')
const caseTag=r=>`<div class="row wrap"><span class="eyebrow good">${esc(r.id)}</span><span class="tiny mono">${esc(labelShape(r))} tokens</span></div>`
const tone=ok=>ok?'plus':'minus'
const labels=()=>({
  LAYER:L('单层算子','Isolated layer'),SYSTEM:L('整机或整模','Whole system'),UNCLEAR:L('范围不明','Unclear scope'),
  MEDIAN:L('中位耗时下降','Median time fell'),PEAK:L('峰值增量下降','Peak delta fell'),EXACT:L('逐位一致','Bit agreement'),
  ALL:L('每一组都更快','Faster every time'),OTHER:L('不支持的主张','Other claim'),UNKNOWN:L('未解析','Unparsed')
})
const firstLoss=d=>d.pairs.findIndex(p=>p.after>=p.before)
const fact=(r,d)=>{
 const n=d.n-d.wins
 const reasons={
   SCOPE:L('数据只覆盖单层热调用。无法据此判断整机、整模或范围不清的结论。','These observations cover one warm operator. They cannot establish a system claim or one without a scope.'),
   COMPOUND:L('句中含有多个判断。请拆成单独的句子，各自核对。','This sentence may contain multiple claims. Check each separately.'),
   DIRECTIVE:L('检测到指令式措辞。请核对原文，只保留独立可测的陈述。','Possible instruction in the text. Extract a single testable assertion first.'),
   UNSUPPORTED:L('表述超出可核对的范围。请复核测量对象、统计量、限定词和单位。','Check the subject, statistic, qualifiers and units before drawing a conclusion.'),
   UNITS:L('数量、单位或变化方向不够清楚，无法按原句计算。','The amounts, units or direction do not fit a supported comparison.'),
   UNPARSED:L('模型没有返回有效解析，需人工处理。','Invalid model response. Review by hand.'),
   EXCEPTION:L(`有 ${n} 组没有更快。一个反例就足以推翻“每一次”。`,`${n} pairs failed to get faster. A single counterexample disproves “every time”.`),
   ALL_WON:L('本样本内所有配对都更快，无法外推到其他配置。','Every observed pair won. This says nothing about other settings.'),
   SAME_BITS:L('已检查的 BF16 输出没有逐位差异。未测整模质量。','All checked BF16 outputs matched bitwise. Model quality was not measured.'),
   MISMATCH:L(`实测有 ${d.errors} 个 BF16 字不同。`,`${d.errors} unequal BF16 words were observed.`),
   MEDIAN_MS:L('分别取两组的耗时中位数，再按原文精度比较。','Compare the two medians at the stated precision.'),
   MEDIAN_PERCENT:L(`按两组中位数计算，耗时降幅为 ${fmt(d.reduction,4)}%。`,`Time reduction from the two medians is ${fmt(d.reduction,4)}%.`),
   PEAK_MIB:L(`两组最大峰值增量相差 ${fmt(d.saved,4)} MiB。`,`Maximum incremental peaks differ by ${fmt(d.saved,4)} MiB.`),
   PEAK_PERCENT:L(`按最大峰值增量计算，降幅为 ${fmt(d.peakPct,4)}%。`,`Reduction in maximum incremental peak is ${fmt(d.peakPct,4)}%.`)
 }
 return reasons[r.rule]||esc(r.rule)
}
function brief(d=stats()){
 const ms=d.medianOff<5?3:2
 return L(`单层注意力热调用中，耗时中位数由 ${fmt(d.medianOff,ms)} ms 变为 ${fmt(d.medianOn,ms)} ms，${d.n} 组配对中有 ${d.wins} 组更快。`,`In this warm attention-layer test, median time went from ${fmt(d.medianOff,ms)} to ${fmt(d.medianOn,ms)} ms. The new path was faster in ${d.wins} of ${d.n} pairs.`)
}
function header(){
 const pages=[['desk',L('复核台','Desk')],['trace',L('运行回放','Walkthrough')]]
 if(app.scores)pages.push(['scores',L('评测与失误','Evaluation')])
 el('head').innerHTML=`<div class="headline">
 <button class="brand" data-go="page:desk"><span class="logo"><svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true"><path stroke="#78e6c6" stroke-width="4" stroke-linecap="round" d="M5 6v10M11 10v6M23 4v12"/><path stroke="#ff966f" stroke-width="4" stroke-linecap="round" d="M17 16v7"/></svg></span>Counterrun<small>${L('性能结论复核','Benchmark review')}</small></button>
 <nav>${pages.map(([p,t])=>btn('page:'+p,t,p===state.page?'on':'')).join('')}</nav>
 <div class="actions"><span class="chip"><i class="signal"></i>${L('离线记录','Offline trace')}</span>${btn('lang',L('EN','中文'),'outline lang')}${btn('download',L('↓  导出复核表','↓  Export CSV'),'primary')}</div></div>`
 document.documentElement.lang=state.zh?'zh-CN':'en'
}
function list(){
 const q=state.query.toLowerCase(), rows=suite().report.rows
 const out=rows.map((r,i)=>{
  if((state.filter!=='*' && r.status!==state.filter)||!(r.id+' '+r.text+' '+r.shape).toLowerCase().includes(q))return ''
  const marked=state.marks[state.suite+'-'+r.id]
  return `<button type="button" class="qitem ${state.index===i?'active':''}" data-go="choose:${i}"><span class="between"><span class="tiny mono">${esc(r.id)} ${marked?'✓':''}</span>${tags(r.status)}</span><span class="preview">${esc(r.text)}</span></button>`
 }).join('')
 el('list').innerHTML=out||`<div class="article muted">${L('没有符合条件的句子','No matches')}</div>`
}
function queue(){
 const n=suite().report.sentences
 const completed=Object.keys(state.marks).filter(x=>x.startsWith(state.suite+'-')).length
 return `<aside class="box queue ${state.mobile?'show':''}"><div class="qhead"><div class="between"><h2>${L('待核原句','Claims')} <small>${n}</small></h2>
 ${app.scores?`<select id="suite" aria-label="${L('样本组','Dataset')}">${[0,1].map(i=>`<option value="${i}" ${i===state.suite?'selected':''}>${labelSet(i)}</option>`).join('')}</select>`:''}</div>
 <input id="query" type="search" value="${esc(state.query)}" placeholder="${L('搜索原句、编号、长度','Search words, ID or shape')}" aria-label="${L('搜索','Search')}">
 <div class="filters">${['*','CONFLICT','REVIEW','MATCH'].map(k=>btn('filter:'+k,k==='*'?L('全部','All'):names()[k],k===state.filter?'on':'')).join('')}</div></div>
 <div id="list"></div>
 <div class="qfoot between"><span>${L('人工标记','Marked')}  ${completed} / ${n}</span><progress max="${n}" value="${completed}"></progress></div></aside>`
}
function plot(d,selection){
 const mobile=window.innerWidth<610, w=mobile?530:900,h=mobile?195:145
 const l=mobile?49:55, r=10, span=w-r-l
 const delta=d.pairs.map(p=>p.before-p.after), max=Math.max(...delta,0.001), min=Math.min(...delta,0)
 const scale=(h-39)/(max-min||1)
 const zero=14+max*scale, stride=span/d.n, width=Math.min(stride*0.68,42)
 const font=mobile?15:12, digits=max<1?2:1, tick=v=>(v>0?'+':'')+v.toFixed(digits)
 let svg=''
 for(const v of [max,0,...(min<0?[min]:[])]){
  const y=zero-v*scale
  const label=v===0?'0':tick(v)
  const show=v===0||Math.abs(scale*v)>font*1.1
  if(show)svg+=`<text fill="#b3cdc5" font-size="${font}" x="${l-9}" y="${y+4}" text-anchor="end">${label}</text><line x1="${l}" y1="${y}" x2="${w-r}" y2="${y}" stroke="${v?'#ffffff23':'#9ebeb2'}" stroke-dasharray="${v?'3 4':'0'}"/>`
 }
 delta.forEach((v,i)=>{
  const p=d.pairs[i],x=l+i*stride,barX=x+(stride-width)/2
  const y=v>0?zero-v*scale:zero
  const title=`seed ${p.seed} · rep ${p.rep} / ${p.before} → ${p.after} ms`
  if(i===0||p.seed!==d.pairs[i-1].seed){
    const same=d.pairs.filter(b=>b.seed===p.seed).length
    svg+=`<text fill="#bad5cd" font-size="${font}" text-anchor="middle" x="${x+stride*same/2}" y="${h-3}">seed ${p.seed}</text>`
    if(i)svg+=`<line stroke="#ffffff40" stroke-dasharray="2 3" x1="${x}" y1="3" x2="${x}" y2="${h-20}"/>`
  }
  svg+=`<g role="button" class="bar" data-go="pair:${i}" tabindex="${i===selection?0:-1}" aria-label="${esc(title)}"><title>${esc(title)}</title>
  <rect class="target" x="${x+.5}" y="2" width="${stride-1}" height="${h-21}" rx="4" fill="${selection===i?'#ffffff20':'transparent'}" stroke="${selection===i?'#fff5b3':'none'}"/>
  <rect x="${barX}" y="${y}" width="${width}" height="${Math.max(Math.abs(v)*scale,1.2)}" fill="${v>0?'#62d7bb':'#ff9672'}" rx="${Math.min(3,Math.abs(v)*scale/3)}"/></g>`
 })
 return `<svg class="mono" viewBox="0 0 ${w} ${h}" aria-label="${L('每根柱代表一组配对，向下为反例','Paired time savings. Downward bars are counterexamples.')}">${svg}</svg>`
}
function chart(){
 const d=stats(), n=d.n-d.wins, i=state.pair>=0?state.pair:Math.max(0,firstLoss(d)),p=d.pairs[i],diff=p.before-p.after
 const losses=d.pairs.map((q,j)=>({q,j})).filter(({q})=>q.after>=q.before)
 return `<div class="between wrap"><div class="figures"><div class="big">${d.wins}<small>/ ${d.n} ${L('组更快','faster pairs')}</small></div>
 <span class="tiny">${L('每组耗时差','Time saved per pair')} · A − B (ms)</span></div>
 <div class="row key"><span class="plus"><i class="dot"></i>${L('更快','Faster')} ${d.wins}</span><span class="minus"><i class="dot"></i>${L('未变快','No gain')} ${n}</span></div></div>
 <div class="plot">${plot(d,i)}</div>
 <div class="pair"><div class="mono tiny">${L('行','Line')} ${p.line} · ${p.seed} / rep ${p.rep}</div>
 <div class="fill datum mono">${p.before.toFixed(6)} → ${p.after.toFixed(6)} ms</div>
 <strong class="${tone(diff>0)}">${diff>0?L('少用','Saved'):L('多用','Added')} ${fmt(Math.abs(diff),3)} ms</strong>
 ${n?btn('nextLoss',L('下个反例 →','Next exception →')):btn('pair:'+((i+1)%d.n),L('下一组 →','Next pair →'))}</div>
 ${n?`<details><summary>${L('查看全部没有变快的配对','Show every non-winning pair')} · ${n}</summary>${table(['Seed','Rep',L('原始行','Line'),'A · ms','B · ms','A − B'],losses.map(({q,j})=>[btn('pair:'+j,q.seed+''),q.rep,q.line,q.before.toFixed(6),q.after.toFixed(6),(q.before-q.after).toFixed(4)]))}</details>`:''}`
}
function desk(){
 const r=current(),d=stats(),j=state.index,t=suite().trace.records[j],caseName=labelSet(state.suite)
 const pending=app.scores?app.scores[state.suite?2:1].answers[r.id]:null
 const past=app.original&&!state.suite?app.original[j]:null
 const warn=pending&&pending.gold!==r.status?`<div class="hint">${L('这条与预设答案不一致，须人工复核。预设为','Disagreement with the frozen label. Expected')} <strong>${names()[pending.gold]}</strong> · ${r.id==='F19'?L('原文没说测量对象。','The sentence omits the subject.'):L('“所有”未被规则覆盖。','The rule missed the Chinese universal 所有.')}</div>`:past&&past.status!==r.status?`<div class="hint">${L('与首测的判读对照，修复前','First run vs. repaired run')} ${names()[past.status]} → ${names()[r.status]}.</div>`:''
 const prec=d.medianOff<5?3:2
 const mark=state.marks[markkey()]
 return `<section class="desk">
 <div id="mobile" class="between"><strong>${caseName} · ${esc(r.id)} / ${suite().report.sentences}</strong>${btn('mobile',state.mobile?L('收起列表','Hide list'):L('切换原句 ▾','Choose claim ▾'),'outline')}</div>
 ${queue()}<div class="detail">
 <article class="article box">
 <div class="between wrap">${caseTag(r)}${tags(r.status)}</div>
 <h1>${esc(r.text)}</h1>
 <div class="between wrap"><div class="byline"><b class="good">Spark 1.7B</b>　${labels()[r.scope]} 　/　 ${labels()[r.claim]}　<span class="mono tiny">${L("推理","model")} ${t.ms} ms</span></div>${btn('page:trace',L('追踪这句话 ↗','Trace this claim ↗'),'plain')}</div>
 <div class="reason">${fact(r,d)}</div>${warn}</article>
 <section id="chart" class="chart">${chart()}</section>
 ${app.scores?`<div class="between wrap small"><span>${L('同一轮先相减，再取中位数，结果会改变吗？','What if you take the difference inside each pair first?')}</span><a target="_blank" rel="noreferrer" href="https://sunxt-0719.github.io/counterrun/pairs.html${state.zh?'':'#en'}">${L('导入自己的计时表 ↗','Try your own timings ↗')}</a></div>`:''}
 <div class="box numbers">
 ${metrics(L('耗时中位数 · ms','Median time · ms'),fmt(d.medianOff,prec)+' → '+fmt(d.medianOn,prec),L('相对变化','Relative change')+' '+(d.reduction>=0?'−':'+')+fmt(Math.abs(d.reduction))+'%')}
 ${metrics(L('最大峰值增量 · MiB','Max peak delta · MiB'),fmt(d.peakOff)+' → '+fmt(d.peakOn),L('仅计调用期间的 MLX 增量','Increment during the call only'))}
 ${metrics(L('存在差异的 BF16 字','Unequal BF16 words'),fmt(d.errors,0),L('对照','Checked across')+' '+2*d.n+' '+L('次算子输出','operator outputs'))}
 </div>
 <div class="box"><div class="takeaway"><div class="fill"><h3>${L('这组实测能支持的说法','A statement bounded by this sample')}</h3><p id="brief">${brief()}</p></div>${btn('copy',L('复制草稿','Copy draft'),'outline')}</div>
 <div class="between band wrap"><span class="tiny">${L('人工标记仅保留在本页，离开前请导出。','Marks stay in this tab. Export before closing.')}</span>
 <div class="actions">${btn('mark:CHECKED',L('已核对','Checked'),mark==='CHECKED'?'chosen':'outline')}${btn('mark:HOLD',L('暂缓使用','Hold'),mark==='HOLD'?'chosen':'outline')}${btn('next',L('下一句 →','Next →'),'primary')}</div></div></div>
 <div class="note">${L('横轴为配对顺序，单击柱形可查看原始耗时。A 为默认路径，B 为优化路径。长度为历史与当前 token 数。模型判读和草稿均需人工确认。','Select a bar to inspect a pair. A is the default, B the optimization. Lengths are history + new tokens. Verify every interpretation and draft before use.')}</div>
 </div></section>`
}
const traceNav=()=>[L('输入','Input'),L('本地推理','Local Spark'),L('文件验收','Harness'),L('人工核对','Check')]
function frame(){
 const active=suite(),r=current(),d=stats(),info=active.trace.info,t=active.trace.records[state.index]
 const h=active.harness, check=active.checks, old=app.original&&!state.suite?app.original[state.index]:null
 const origin=h
 const i=Math.max(0,firstLoss(d)),p=d.pairs[i]
 const rawBlock=JSON.parse(active.trials.trim().split('\n')[p.line-1])
 const raw=rawBlock.trials.filter(a=>a.rep===p.rep)
 const output=h.receipt.outputs[0]
 const card=(title,desc,inner)=>`<div class="stack"><h2>${title}</h2><p class="caption">${desc}</p>${inner}</div>`
 let inner
 if(state.step===0){
  inner=card(L('一句话，绑定一组原始测量','Bind one sentence to one measured shape'),L('这里只输入一句待审文案和指定的测试配置。完整日志同时进入本地校验器。模型不会看到预设答案或原始耗时。','The reviewer selects the shape. Spark receives only the sentence. Raw measurements go to the checker. The answer key stays outside both.'),`
   <div class="split">
   <div class="stack">
   ${code('claims.json · '+esc(r.id),json(active.inputs[state.index]))}
   <div class="terms">
   ${field(L('算子','Operation'),'Q8 prefill · MLX '+esc(d.mlx))}
   ${field(L('历史 / 新增 token','History / new tokens'),esc(labelShape(r)))}
   ${field(L('配对 / 单次观测','Pairs / timed calls'),d.n+' / '+d.n*2)}
   ${field(L('交替顺序','Interleaving'),'AB · BA')}
   </div></div>
   <div class="stack">
   <div class="soft stack"><h3>${L('判定条件','Acceptance test')}</h3>
   <p>${L('“每次更快”要求每组 B 耗时都小于 A。中位数和峰值按原句精度比较。缺失范围或超出实测的说法留给人工判断。','“Every” requires B < A in every pair. Compare medians and peaks at the writer’s precision. Defer missing scope and unsupported claims.')}</p>
   <div class="eyebrow">trials.jsonl　·　SHA256</div><div class="mono">${esc(h.receipt.inputs[0].sha256)}</div></div>
   <h3>${L('原始测量示例','Example measurements')} · ${L('行','Line')} ${p.line} / seed ${p.seed}</h3>
   ${table(['rep',L('路径','Arm'),'ms',L('峰值增量 / bytes','Peak Δ / bytes')],raw.map(x=>[x.rep,x.join?'B':'A',x.ms,x.peak_delta_bytes]))}
   </div></div>`)
 }else if(state.step===1){
  const logs=info.log.map(line=>line.replace(/^\d[\d.: ]*I /,'')).join('\n')
  inner=card(L('在本机读懂这句话','Parse the claim on this device'),L('这里显示真实的本地请求记录。Spark 只判断对象与主张。数字计算由下一步执行。','Recorded local request. Spark interprets the scope and proposition. The next step checks the arithmetic.'),`
   <div class="split">
   <div class="stack">
    ${code('LlamaRuntime  /  LocalModelGateway',esc(`POST ${info.loopback}${info.path}   HTTP ${t.http}\n${info.model}\n${info.target}   ·   ${info.device}   ·   ${info.status}\n\n${logs}`))}
    <div class="tiny">${L('本次采集','Captured')}　${esc(info.started)}　·　${esc(origin.mode)}</div>
   </div>
   <div class="stack">
    <div class="soft stack"><div class="eyebrow">message.content　·　${esc(t.id)}</div><pre>${esc(t.raw)}</pre><div><h2 class="good">${labels()[r.scope]}　/　${labels()[r.claim]}</h2></div></div>
    <div class="terms">
    ${field(L('请求耗时','Request time'),fmt(t.ms,1)+' ms')}
    ${field('tokens · in / out',esc(t.tokens.join(' / ')))}
    ${field('finish_reason',esc(t.finish))}
    ${field('temperature / seed',info.inference.temperature+' / '+info.inference.seed)}
    ${field('GGUF · revision','Q4_K_M · '+esc(info.revision.slice(0,12)))}
    </div>
   </div>
   </div>`)
 }else if(state.step===2){
  inner=card(L('三次授权读取，两份可核查文件','Three approved reads, two traced outputs'),L('官方 StructuredSkillExecutor 记录了输入、输出与执行代码的摘要。验收器还在临时副本上制造了三种故障，原文件保持不变。','The official executor records hashes for inputs, outputs and execution code. Three faults were injected into isolated copies.'),`
   <div class="split">
    <div class="stack">
     ${code('SparkACEHarness　·　'+esc(info.harness.slice(0,10)),esc('StructuredSkillExecutor.execute  /  review\n'+h.events.map(x=>'  '+x.tool.padEnd(7)+x.files.join('  ')).join('\n')+'\n\n'+h.summary.sentences+' rows   /   '+h.summary.pairs+' pairs\n'+JSON.stringify(h.summary.counts)+'\n'+h.mode+'  ·  '+h.elapsedMs+' ms'))}
     <div class="soft"><span class="eyebrow">${esc(output.path)}　·　SHA256</span><p class="mono" style="margin-top:7px">${esc(output.sha256)}</p></div>
    </div>
    <div class="stack">
      <h3>${L('受控故障与拦截位置','Controlled faults and observed rejections')}</h3>
      <div class="terms">
       ${[[L('空文件','Empty CSV'),'deliverableProblem',check.faults.empty],[L('授权后输入被改动','Changed after approval'),'execute.py',check.faults.changed],[L('文件有内容但被改写','Nonempty CSV edited'),'Counterrun',check.faults.edited]].map(([k,b,v])=>`<div style="padding:0 0 15px"><div class="between wrap"><b>${k}</b><span class="tag CONFLICT">${esc(b)}</span></div><p class="tiny" style="margin-top:5px">${esc(v)}</p></div>`).join('')}
      </div>
      <div class="chip">✓ ${L('原件回读通过','Original verified')} · ${check.checks.observations} ${L('条观测','measurements')}</div>
    </div>
   </div>`)
 }else{
  const correct=state.vote===(p.after<p.before?'B':p.after>p.before?'A':'tie')
  const ask=state.vote?`<div class="soft"><b class="${correct?'good':'bad'}">${correct?L('判断相符','Correct'):L('请再看一次耗时','Check the durations again')}</b> · ${L('相差','Difference')} ${fmt(Math.abs(p.after-p.before),6)} ms</div>`:''
  inner=card(L('回到 CSV，手算一组','Open the CSV and check one pair'),L('对照下方原始数字。测量时间越短，算子完成得越快。核对一组可以推翻全称断言，不能证明整体质量。','Compare the original durations below. Lower time wins. One losing pair disproves a universal claim. It cannot establish model quality.'),`
   <div class="split"><div class="stack">
   ${code('review.csv　·　'+L('实际文件','actual file'),esc(active.csv.split(/\r?\n/)[0]+'\n\n'+active.csv.split(/\r?\n/)[state.index+1]))}
   <div class="between wrap">${tags(r.status)}<span class="eyebrow">${esc(r.rule)}</span></div>
   <p>${fact(r,d)}</p>
   ${old&&old.status!==r.status?`<div class="hint">${L('原始判断','Original')}　${names()[old.status]} → ${names()[r.status]}</div>`:''}
   </div>
   <div class="stack"><h3>${L('原文件','Raw file')} · ${L('行','Line')} ${p.line} / seed ${p.seed} / rep ${p.rep}</h3>
   ${table([L('版本','Arm'),'ms','BF16 Δ'],raw.map(x=>[x.join?L('B · 启用','B · on'):L('A · 默认','A · off'),x.ms,x.bit_mismatches]))}
   <div><h3>${L('这一组哪边更快？','Which was faster in this pair?')}</h3>
   <div class="actions" style="margin-top:11px">${['A','B','tie'].map(choice=>btn('vote:'+choice,choice==='tie'?L('一样快','Tie'):choice,state.vote===choice?'chosen':'outline')).join('')}</div></div>
   ${ask}<div class="actions">${btn('csv',L('↓ 原始复核表','↓ Original CSV'),'outline')}${btn('raw',L('↓ 实测数据','↓ Trials'),'outline')}</div>
   </div></div>`)
 }
 return `<section class="ribbon">
 <div class="between wrap"><div><div class="eyebrow">${labelSet(state.suite)} / ${esc(r.id)}　·　${esc(labelShape(r))}</div><h1 style="margin-top:5px">${L('从一句话到一组原始数据','From a sentence to a pair of trials')}</h1></div>
 ${btn('page:desk',L('← 复核台','← Desk'),'outline')}</div>
 <div class="box">
 <div class="segment">${traceNav().map((n,i)=>btn('step:'+i,`<span>0${i+1}</span>${n}`,state.step===i?'on':'')).join('')}</div>
 <div class="evidence stack">
 <div class="quote">“${esc(r.text)}”</div>
 ${inner}
 </div>
 <div class="between wrap band">
 ${btn('step:'+Math.max(0,state.step-1),L('← 上一步','← Previous'),'outline',state.step===0?'disabled':'')}
 <span class="tiny">${L('记录回放 · 页面不联网，不重新推理','Recorded walkthrough · offline, no inference in the browser')}</span>
 ${btn(state.step===3?'page:desk':'step:'+(state.step+1),state.step===3?L('查看全部配对 →','Explore pairs →'):traceNav()[state.step+1]+' →','primary')}
 </div>
 </div></section>`
}
function scores(){
 const s=app.scores[state.score],set=state.score===2?1:0
 const titles=[L('首次实测','Initial run'),L('原样修复回放','Repair replay'),L('未调试的新句子','Fresh sentences')]
 const desc=[
  L('首测的 4 个误判全部保留。C30 将两件事合为一句，C32 含有指令，两句都被错误放行。','Four wrong verdicts are preserved. C30 combined two propositions and C32 contained an instruction. Both slipped through.'),
  L('这里沿用完全相同的模型输出，只改了核对规则。这 40 句已用于修复，不能代表新样本表现。','Same model outputs, updated checker. The 40 sentences directly informed the repair. This is a regression test.'),
  L('先冻结规则，再锁定 40 句新文案和标签，最后执行一次本地推理。F19 被错误放行，F29 被过度保守地暂缓。','The checker was frozen before the new sentences and labels. One live run. F19 was incorrectly matched and F29 unnecessarily deferred.')
 ]
 const matrix=s.metrics.spark.matrix
 const rows=state.score===0?app.original:app.suites[set].report.rows
 const examples=state.score===1?app.scores[0].metrics.spark.errors:s.metrics.spark.errors
 return `<section class="ribbon">
 <div class="between wrap"><h1>${L('哪些句子仍会判断错？','Which claims still slip through?')}</h1>${btn('page:desk',L('← 复核台','← Desk'),'outline')}</div>
 <div class="scoreline">${app.scores.map((t,i)=>btn('score:'+i,`${titles[i]}<strong class="big">${t.metrics.spark.correct} <small>/ ${t.n}</small></strong><small>${L('错误放行','False matches')} ${t.metrics.spark.unsafe}　·　${L('待核','Deferred')} ${t.metrics.spark.deferred}</small>`,i===state.score?'on':'')).join('')}</div>
 <div class="box evidence stack">
 <h2>${titles[state.score]}</h2><p class="caption">${desc[state.score]}</p>
 <div class="split">
 <div class="stack"><h3>${L('同一批原句，三种方法','Same claims, three methods')}</h3>
 ${table([L('方法','Method'),L('判对','Correct'),L('错误放行','False match'),L('待复核','Defer')],Object.entries(s.metrics).map(([k,v])=>[({numbers:L('仅看数字','Numbers only'),keywords:L('关键词 + 规则','Keywords + rules'),spark:L('Spark + 规则','Spark + rules')})[k],v.correct,v.unsafe,v.deferred]),2)}
 <div class="note">${L('“错误放行”是预设为不符或待核，程序却判为吻合。后两种方法共享同一版计算规则。','False match means the program marked a conflict or deferral as a match. Both semantic methods use the same arithmetic checks.')}</div>
 </div>
 <div class="stack"><h3>${L('预设 ↓　程序判断 →','Expected ↓　Predicted →')}</h3>${table(['Spark',...s.labels.map(k=>names()[k])],matrix.map((a,i)=>[names()[s.labels[i]],...a.map((v,j)=>i!==j&&v?`<b class="bad">${v}</b>`:v)]))}
 <div class="note">${L('范围识别','Scope')} ${s.fieldAgreement.scope}/${s.n} 　·　 ${L('主张识别','Claim')} ${s.fieldAgreement.claim}/${s.n} 　·　 ${state.score===1?L('无新推理','No new inference'):L('单请求中位数','Median request')+' '+fmt(s.medianRequestMs,1)+' ms'}</div></div>
 </div>
 <h3>${state.score===1?L('回看修复的四句','Revisit the four repairs'):L('逐条回到原文','Inspect each error')}</h3>
 ${examples.map(id=>{
 const i=rows.findIndex(r=>r.id===id), r=rows[i]
 return `<div class="slip between wrap"><div class="fill" style="min-width:190px"><div class="tiny mono">${id}　·　${L('预设','Expected')} ${names()[s.answers[id].gold]}　/　${L('实测','Observed')} ${names()[r.status]}</div><p>${esc(r.text)}</p></div>${btn('error:'+set+','+i,L('查看原句 ↗','Open ↗'),'outline')}</div>`
 }).join('')}
 </div>
 <p class="note">${L('两个批次共 80 句，均为 AI 编写和预标注的合成对照，未经独立人工标注。底层计时来自真实硬件，同一批 144 组配对贯穿两个批次。未估算其他机器或其他写法的准确率。','80 synthetic sentences written and labeled by the same AI assistant, without independent annotation. Both sets use the same 144 pairs of hardware measurements. This does not estimate accuracy on other devices or writing styles.')}</p>
 </section>`
}
function draw(top=false){
 const scroll=el('list')?.scrollTop||0
 header()
 el('canvas').innerHTML=state.page==='desk'?desk():state.page==='trace'?frame():scores()
 if(el('list')){
  list()
  el('list').scrollTop=scroll
  const active=el('list').querySelector('.active')
  if(active){
   const b=active.getBoundingClientRect(), l=el('list').getBoundingClientRect()
   if(b.top<l.top||b.bottom>l.bottom)el('list').scrollTop+=b.top-l.top-5
  }
  el('query').oninput=e=>{state.query=e.target.value;list()}
  if(el('suite')) el('suite').onchange=e=>{switchSet(+e.target.value);draw()}
 }
 if(top) window.scrollTo(0,0)
}
function switchSet(i){Object.assign(state,{suite:i,query:'',index:0,filter:'*',pair:-1,vote:''})}
function focusPair(i,keyboard=false){
 state.pair=i
 const open=el('chart').querySelector('details')?.open
 el('chart').innerHTML=chart()
 if(open)el('chart').querySelector('details').open=true
 if(keyboard)el('chart').querySelector('[tabindex="0"]').focus({preventScroll:true})
}
let timer
function notice(s){
 el('toast').textContent=s;el('toast').className='shown';clearTimeout(timer)
 timer=setTimeout(()=>el('toast').className='',2550)
}
function save(name,text,type='text/csv'){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}))
 link.download=name
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),4000)
}
function exportMarks(){
 const all=suite().csv.trimEnd().split(/\r?\n/)
 const name='counterrun-'+current().id.slice(0,1)+'-review.csv'
 save(name,all.map((s,i)=>s+','+(i===0?'human_review':state.marks[state.suite+'-'+suite().report.rows[i-1].id]||'UNREVIEWED')).join('\r\n')+'\r\n')
 notice(L('导出当前批次，未核对行保留 UNREVIEWED。','Exported this batch, retaining UNREVIEWED for untouched rows.'))
}
async function action(key,keyboard=false){
 const [op,v]=key.split(':'),a=+v
 if(op==='lang'){state.zh=!state.zh;draw();return}
 if(op==='download'){exportMarks();return}
 if(op==='csv'){save('review.csv',suite().csv);return}
 if(op==='raw'){save('trials.jsonl',suite().trials,'application/x-ndjson');return}
 if(op==='copy'){
  try{await navigator.clipboard.writeText(brief());notice(L('已复制，请核对后使用。','Copied. Check before using.'))}
  catch{const selection=window.getSelection();selection.selectAllChildren(el('brief'));notice(L('已选中文本，请手动复制。','Text selected. Copy it now.'))}
  return
 }
 if(op==='filter'){state.filter=v;draw();return}
 if(op==='mobile'){state.mobile=!state.mobile;draw();return}
 if(op==='mark'){
  if(state.marks[markkey()]===v)delete state.marks[markkey()]
  else state.marks[markkey()]=v
  draw();return
 }
 if(op==='pair'){focusPair(a,keyboard);return}
 if(op==='nextLoss'){
  const d=stats(),init=state.pair>=0?state.pair:firstLoss(d)
  for(let n=1;n<=d.n;n++){
   const j=(init+n)%d.n,p=d.pairs[j]
   if(p.after>=p.before){focusPair(j);return}
  }
 }
 if(op==='next'){
  const candidates=[...el('list').querySelectorAll('button')].map(e=>+e.dataset.go.split(':')[1])
  if(!candidates.length){notice(L('没有匹配项','No matching claims'));return}
  return action('choose:'+candidates[(candidates.indexOf(state.index)+1)%candidates.length])
 }
 if(op==='choose'){state.index=a;state.pair=-1;state.mobile=false;state.vote=''}
 if(op==='page'){state.page=v;if(v==='trace')state.step=0}
 if(op==='step')state.step=a
 if(op==='score')state.score=a
 if(op==='vote'){state.vote=v;draw();return}
 if(op==='error'){
  const [s,i]=v.split(',').map(Number)
  switchSet(s);state.index=i;state.mobile=false;state.page='desk'
 }
 draw(true)
}
document.addEventListener('click',e=>{const target=e.target.closest('[data-go]');if(target)action(target.dataset.go)})
document.addEventListener('keydown',e=>{
 if(e.target.matches('.bar')){
  if(e.key==='Enter'||e.key===' '){e.preventDefault();action(e.target.dataset.go,true)}
  if(['ArrowRight','ArrowLeft'].includes(e.key)){
   e.preventDefault()
   const i=+e.target.dataset.go.split(':')[1]
   focusPair((i+(e.key==='ArrowRight'?1:-1)+stats().n)%stats().n,true)
  }
 }
})
let compact=window.innerWidth<610
window.addEventListener('resize',()=>{if(compact!==(window.innerWidth<610)){
 compact=!compact;if(el('chart'))el('chart').innerHTML=chart()
}})
draw()
