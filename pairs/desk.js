// UI only. Statistics below always come from the current input, never a cached summary.
const doc=document, $=id=>doc.getElementById(id)
const proof=JSON.parse($('proof').textContent)
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let en=location.hash==='#en'
let current=proof.source.csv,rows=pairs(current),stats=measure(rows)
let mode='record',edit=false,exception=false,filter='*'
let draft='',claims='',scope=false,active=stats.firstFail??rows[0].id
const tr=(a,b)=>en?b:a
const btn=(key,label,klass='',extra='')=>`<button type="button" class="${klass}" data-do="${key}" ${extra}>${label}</button>`
const sign=x=>x>0?'+':''
const boldDelta=value=>`<b class="${value>0?'up':value<0?'down':''}">${sign(value)}${decimal(value,true)} <i>µs</i></b>`
const mark=value=>value<0?'win':value>0?'loss':'tie'
const direction=value=>value<0?tr('B 更快','B faster'):value>0?tr('B 更慢','B slower'):tr('持平','Tied')
const original=()=>mode==='record'&&proof.isExample
const barsPage=()=>innerWidth<410?12:innerWidth<660?18:24
const subrows=()=>exception?rows.filter(r=>r.delta>=0):rows
const now=()=>rows.find(r=>r.id===active)
const titleLang=()=>tr('配对计时','Paired timings')
const sampleText=()=>tr('恢复原表','Restore')
const relative=()=>stats.twiceB-stats.twiceA
const pct=()=>{
  const value=decimal(relative())
  if(value==='0')return '0%'
  const p=reduction(stats).replace('-','')
  return p==='0.00'?tr('不足 0.01%','less than 0.01%'):p+'%'
}
function headline(){
  let con
  if(!relative()) con=tr('两列中位数相同','Both columns share a median')
  else if(relative()<0) con=tr('B 的中位耗时少了 '+pct(),'B’s median fell by '+pct())
  else con=tr('B 的中位耗时多了 '+pct(),'B’s median rose by '+pct())
  const win=stats.wins, n=stats.n
  const surprise=relative()<0&&win*2<n
  return con+tr(surprise?'，却只赢了 ':'，赢了 ',surprise?', yet B won only ':'. B won ')+
      tr(win+' / '+n+' 轮。',win+' of '+n+(n===1?' pair.':' pairs.'))
}
function hero(){
  const description=original()?tr('单层注意力 · 合成输入 · 预热后计时。A 为原版拼接，B 为直接写入。两者使用相同的因果掩码。','One warm attention layer on synthetic inputs. A concatenates, B writes directly. Both use the same causal mask.'):
    tr('每行代表同一条件下的一对计时。A 是原版，B 是候选版，时间短的一方获胜。','One pair per row under matching conditions. A is the baseline, B is the candidate. Lower wins.')
  const source=mode==='own'?tr('本次导入','Imported here'):original()?tr('M2 PRO · 实测样例','M2 PRO · RECORDED EXAMPLE'):tr('本机报告','Local run')
  return `<div class="hero">
    <div class="eyebrow"><span class="dot"></span>${source}  /  ${stats.n} ${tr('组配对','PAIRS')}  /  ${tr('仅在当前页面计算','IN THIS TAB ONLY')}</div>
    <h1>${esc(headline())}</h1>
    <p class="muted">${description}</p>
   </div>
   <div class="metrics">
   <div class="stat"><small>${tr('A · 原版中位数','A · Baseline median')}</small><b>${decimal(stats.twiceA)} <i>ms</i></b></div>
   <div class="stat"><small>${tr('B · 候选中位数','B · Candidate median')}</small><b>${decimal(stats.twiceB)} <i>ms</i></b></div>
   <div class="stat"><small>${tr('逐轮 B − A 的中位数','Median of paired B − A')}</small>${boldDelta(stats.twiceDelta)}</div>
   </div>`
}
const color={win:'var(--aqua)',tie:'#788b85',loss:'var(--coral)'}
const key=(kind,value)=>`<span><i style="--c:${color[kind]}"></i>${value}</span>`
const legend=()=>`<div class="legend">
  ${key('win',tr(stats.wins+' 胜',stats.wins+' faster'))}
  ${key('tie',tr(stats.ties+' 平',stats.ties+' tied'))}
  ${key('loss',tr(stats.losses+' 负',stats.losses+' slower'))}</div>`
function explain(){
  const diff=relative(),delta=stats.twiceDelta
  if(stats.n===1)return tr('只有一轮，不能评估稳定性。请收集更多交替顺序的记录。','One pair cannot establish consistency. Collect more pairs with alternating orders.')
  if(Math.sign(diff)!==Math.sign(delta)){
    return tr('两种算法给出的方向不同。分别排序再取中位数时，两列中间的数可以来自不同轮次。逐轮先相减，再取中位数，保留了原来的配对。',
      'The directions differ. The middle values in separately sorted columns may come from different rounds. Taking each difference first preserves the pairs.')
  }
  return tr('两列中位数之差和逐轮差值的中位数方向一致。前者比较两组的中心，后者保留逐轮配对。','The direction agrees here. Comparing column medians summarizes each group. Taking the median of the differences keeps the pairs together.')
}
function orderRow(k,t){
  const words=k==='?'?tr('未知顺序','Unknown order'):tr(k+' 先测',k+' first')
  const band=(n,c)=>`<span style="width:${100*n/t.n}%;background:${c}"></span>`
  return `<div class="orderrow">
    <div class="spread small"><strong>${words}</strong>
    <span>${tr('B 赢了 '+t.wins+' / '+t.n+' 轮','B won '+t.wins+' / '+t.n)}</span></div>
    <div class="meter" aria-hidden="true">${band(t.wins,color.win)+band(t.ties,color.tie)+band(t.losses,color.loss)}</div>
    <small class="muted">${tr('逐轮差值中位数','Median difference')} <b class="mono">${sign(t.twiceDelta)}${decimal(t.twiceDelta,true)} µs</b></small>
    </div>`
}
function side(){
  const o=stats.order, both=o.A.n&&o.B.n
  const orderNote=!both?tr('至少有一种先后顺序没有记录，无法比较顺序影响。','At least one order is missing. Order effects cannot be compared.'):
    Math.sign(o.A.twiceDelta)!==Math.sign(o.B.twiceDelta)?
    tr('两种顺序的差值方向不同。先检查预热、后台负载和测量次序。','The direction changes with order. Check warm-up, background load and run order.'):
    tr('两种顺序的方向一致。仍需用独立重复排除预热或负载影响。','Both orders point the same way. More runs are needed to rule out warm-up or load effects.')
  return `<aside class="card stack right">
    <h2>${tr('先测谁，结果会变吗？','Does order matter?')}</h2>
    ${Object.entries(o).filter(([,v])=>v.n).map(([k,v])=>orderRow(k,v)).join('')}
    <p class="small muted">${orderNote}</p>
    <div class="line"></div>
    <div class="smallcall">${explain()}</div>
    </aside>`
}
const firstLabel=k=>k==='?'?tr('顺序未知','order unknown'):tr(k+' 先测',k+' first')
function inspectRow(r){
  return `<div class="spread"><strong>${esc(r.id)}</strong>
   <small class="muted">${tr('原表第 '+r.line+' 行','Input line '+r.line)} · ${firstLabel(r.first)}</small></div>
   <div class="spread"><span>${decimal(2*r.a)} → ${decimal(2*r.b)} ms</span>
   <strong class="${mark(r.delta)}">${direction(r.delta)} · ${sign(r.delta)}${decimal(2*r.delta,true)} µs</strong></div>`
}
function plot(){
  const subset=subrows(),pos=subset.findIndex(r=>r.id===active)
  const size=barsPage(),base=Math.floor(pos/size)*size
  const shown=subset.slice(base,base+size)
  const limit=Math.max(1,...rows.map(r=>Math.abs(r.delta)))
  const axis=limit<1000?decimal(limit*2,true):fixedRatio(limit,1000,limit<10000?2:1)
  const bars=shown.map(r=>{
    const t=esc(r.id+' · '+direction(r.delta)+' · '+sign(r.delta)+decimal(2*r.delta,true)+' µs')
    return btn('bar:'+r.line,`<i style="height:${Math.max(2,85*Math.abs(r.delta)/limit)}px"></i>`,'bar '+mark(r.delta),
      `title="${t}" aria-label="${t}" aria-pressed="${r.id===active}" tabindex="${r.id===active?0:-1}"`)
  }).join('')
  const keys=`<div class="keys">
      ${btn('prev','←','',`aria-label="${tr('上一轮','Previous pair')}" ${pos<=0?'disabled':''}`)}
      <span class="eyebrow">${pos+1} / ${subset.length}</span>
      ${btn('next','→','',`aria-label="${tr('下一轮','Next pair')}" ${pos===subset.length-1?'disabled':''}`)}
    </div>`
  const currentLabel=tr('选择柱子或用方向键逐轮核对。正值表示 B 更慢。','Select a bar or use arrow keys. Positive values mean B took longer.')
  return `<div class="spread"><h2>${tr('逐轮耗时差','Time difference')} <small class="muted mono">B − A · µs</small></h2>
    <div class="segment">${btn('all',tr('全部','All'),!exception?'on':'',`aria-pressed="${!exception}"`)}
    ${btn('nonwins',tr('只看未赢','Non-wins'),exception?'on':'',`aria-pressed="${exception}" ${stats.firstFail?'':'disabled'}`)}</div></div>
    <div class="spread">${legend()}${keys}</div>
    <div class="plot">
      <div class="axis scale"><span>+${axis}</span><span>0</span><span>−${axis}</span></div>
      <div class="bars" role="group" aria-label="${tr('逐轮计时差','Paired differences')}">${bars}</div>
    </div>
    <div class="spread"><small class="muted">${currentLabel}</small>
      ${subset.length>size?`<div class="keys">${btn('backPage','‹','',`aria-label="${tr('上一页','Previous group')}" ${base===0?'disabled':''}`)}<small>${base+1}–${base+shown.length} / ${subset.length}</small>${btn('nextPage','›','',`aria-label="${tr('下一页','Next group')}" ${base+size>=subset.length?'disabled':''}`)}</div>`:''}</div>
    <div class="readout" id="readout" aria-live="polite">${inspectRow(now())}</div>`
}

const statusText=k=>({REVIEW:tr('待判断','Review'),CONFLICT:tr('数据冲突','Conflict'),MATCH:tr('数据相符','Match')})[k]||tr('待判断','Review')
function why(r){
  const map={
    NOT_TIMING:tr('计时表无法说明输出一致性、内存或其他指标。','Timings cannot establish output equality, memory use or other properties.'),
    UNPARSED:tr('模型没有返回有效的结构化解读。','Spark did not return a valid interpretation.'),
    SCOPE:tr('句子没有明确落在单次算子或单层计时范围内。','The claim is outside the stated operation or lacks an explicit scope.'),
    AMBIGUOUS:tr('有多个判断、问题或不支持的限定词，请逐句复核。','Mixed claims, a question or unsupported wording require human review.'),
    UNITS:tr('数字、单位或比较方式不在支持范围内。','Number, unit or comparison is unsupported.'),
    PERCENT:tr('用两列中位数复算，耗时降幅为 ','The reduction from the two column medians is ')+reduction(stats,4)+'%',
    MILLISECONDS:tr('按句中显示的小数位四舍五入后核对两列中位数。','Both column medians are compared at the precision printed in the sentence.'),
    EXCEPTION:tr('有一轮持平或变慢，就足以反驳“每次更快”。首个反例见下方。','One tie or loss disproves a strict claim about every measured pair. Here is the first.'),
    ALL_WON:tr('记录中每一轮都更快。不能推断下次也会更快。','All observed pairs were faster. Future runs are outside this evidence.')
  }
  return map[r.rule]??tr('需人工复核。','Check by hand.')
}
function claimsList(){
  return proof.report.rows.map((r,i)=>{
    const rec=proof.trace.records[i]
    if(filter!=='*'&&r.status!==filter)return ''
    return `<details class="claim" ${(i===0||filter!=='*')?'open':''}>
      <summary><span class="label"><span class="index">${esc(r.id)}</span>
      <span class="body">${esc(r.text)}</span>
      <span class="status ${esc(r.status)}">${esc(statusText(r.status))}</span></span></summary>
      <div class="evidence">
        <small class="muted">${tr('本地 Spark 的原始返回','Local Spark output')} · ${esc(rec.ms)} ms</small>
        <code>${esc(rec.raw)}</code>
        <div><small class="eyebrow">${tr('核对规则','CHECK')} · ${esc(r.rule)}</small><p>${esc(why(r))}</p></div>
        ${r.witness?btn('witness',esc(r.witness)+' · '+decimal(2*r.a_ns)+' → '+decimal(2*r.b_ns)+' ms ↑'):''}
      </div>
    </details>`
  }).join('')
}
function claimCard(){
  const {report,trace,record}=proof, info=trace.info
  const head=record.mode==='live'?tr('已保存的本机运行','Recorded local run'):tr('已保存的回放','Recorded replay')
  const description=tr('Spark 只读句子，判断范围和比较类型。独立检查器读取原表做算术。这里显示已有记录，浏览器不会运行模型。','Spark saw each sentence only. The checker used the table for arithmetic. This page displays a saved trace and runs no model.')
  const filters=['*','CONFLICT','REVIEW','MATCH'].map(k=>{
    const count=k==='*'?report.rows.length:report.counts[k]||0
    return count?`<option value="${k}" ${filter===k?'selected':''}>${k==='*'?tr('全部句子','All claims'):statusText(k)} · ${count}</option>`:''
  }).join('')
  const saved=record.receipt.outputs.map(x=>x.path+'  '+x.sha256).join('\n')
  return `<section class="card stack" id="readings">
    <div class="spread">
      <div class="stack" style="gap:5px"><span class="eyebrow">${head} / SparkACEHarness</span><h2>${tr('一句话能被这张表支持吗？','What does the table support?')}</h2></div>
      <div class="flex"><select id="filter" class="filter" aria-label="${tr('筛选复核结论','Filter by verdict')}">${filters}</select>${btn('queue',tr('下载核对表','Save review CSV'))}</div>
    </div>
    <p class="small muted">${description}</p>
    <div id="claimlist">${claimsList()}</div>
    <details class="claim"><summary>${tr('运行记录与边界','Run details and limits')}</summary>
      <div class="trace">
      <p>${tr('模型也会读错句子。数字相符不代表实验设计正确。需要人工查看范围、原始输入和反例。','Models can misread statements. Matching arithmetic does not validate the experiment. Inspect the input, scope and counterexamples.')}</p>
      ${original()?`<p>${tr('本页的 A、B 对应四组实验日志中的 B、D。先后是两者在同一轮里的相对顺序，另外两次调用可能在它们之间。','A and B here mean arms B and D of the four-arm experiment. First refers to relative order in a block. Other calls can lie between the two.')}</p>`:''}
      <code>${esc(info.model+' · '+info.device+' · '+info.target+'\n'+info.started+'\nHarness  '+info.harness+'\nGGUF     '+info.revision+'\n'+saved)}</code>
      </div>
    </details>
  </section>`
}
const messages=()=>({
  LENGTH:tr('文本过长，请控制在 15 万个字符内。','Use at most 150,000 characters.'),
  COUNT:tr('需要 1 到 2,000 组配对。','Use 1 to 2,000 pairs.'),
  HEADER:tr('请保留样例中的英文表头，用英文逗号或制表符分列。','Keep one of the sample headers. Separate columns with commas or tabs.'),
  DURATION:tr('耗时必须是正数，单位毫秒，整数和小数部分各最多六位。','Use positive milliseconds with up to six digits on either side of the decimal.'),
  COLUMNS:tr('列数和表头不一致。请检查空行、额外的逗号或缺失值。','Column count differs from the header. Check blank rows, extra commas and missing values.'),
  FIRST:tr('先后顺序只能填 A、B 或英文问号。','First must be A, B or ?.'),
  ID:tr('编号只能用英文字母或数字开头，可含点、短横线或下划线，最长 31 位。','IDs must start with an ASCII letter or digit and use at most 31 letters, digits, dots, hyphens or underscores.'),
  DUP:tr('编号重复，不能确定配对关系。','Duplicate pair ID. Use a unique ID for each pair.'),
  SCOPE:tr('仅在确定记录来自同一算子或同一层时勾选。','Confirm only if all rows measure the same isolated operation or layer.'),
  CLAIMS:tr('请写 1 到 40 句，每行一句，单句最多 360 字，不含制表符。','Enter 1 to 40 claims, one per line, up to 360 characters with no tabs.'),
  FILE:tr('文件无法读取，请选择不超过 300 KB 的 UTF-8 纯文本表。','Choose a UTF-8 plain text table up to 300 KB.')
})
function problem(e){
  $('errors').textContent=(e.line?tr('第 '+e.line+' 行 · ','Line '+e.line+' · '):'')+(messages()[e.code]??messages().FILE)
}
function compose(){
  return `<section class="card stack" id="compose">
    <small class="eyebrow">${tr('选做 · 本机运行','Optional · run locally')}</small>
    <h2>${tr('让本地 Spark 复核一句话','Check a claim with local Spark')}</h2>
    <p class="muted">${tr('这一步只生成输入文件，不调用模型。请使用公开或合成数据，写清对象、时间指标和单位。','This only prepares the input file. Use public or synthetic inputs and specify the operation, timing metric and units.')}</p>
    <label class="stack" style="gap:6px"><strong>${tr('待核对的表述 · 每行一句','Claims · one per line')}</strong>
      <textarea id="claims" rows="3" maxlength="30000" spellcheck="false" placeholder="${tr('例如，单层算子在每一次配对测试中都更快。','The isolated layer won every pair.')}">${esc(claims)}</textarea>
    </label>
    <label class="terms"><input type="checkbox" id="scope" ${scope?'checked':''}><span>${tr('这张表只计时同一个算子或同一层，两列的测试条件一致。','The table measures one operation or layer, with matching conditions for A and B.')}</span></label>
    <div class="flex">${btn('export',tr('导出 my-pairs.json','Save my-pairs.json'),'primary')}
      <span class="error" id="errors" role="alert"></span></div>
    <details><summary>${tr('如何在本机运行','How to run locally')}</summary>
      <p>${tr('按照仓库里的安装说明准备模型和运行环境。把导出的文件放在仓库根目录，在那里执行下列指令。','Follow the setup guide in the repository. Move the exported input to the repository root and run these commands there.')}</p>
      <pre class="example">node pairs/run.mjs --live --input my-pairs.json --out my-run
node pairs/run.mjs --check --out my-run
node pairs/build.mjs --run my-run --out my-review.html</pre>
      <p class="muted small">${tr('结果和输入会写进 HTML，转发前请核对内容。','The HTML includes your input and results. Review before sharing.')}</p>
    </details>
  </section>`
}

function editor(){
  return `<section class="card editor">
    <div class="spread"><h2>${tr('换一张计时表','Use a different table')}</h2>${btn('cancel',tr('返回','Go back'),'plain')}</div>
    <p>${tr('一次只放一个测试条件。A、B 必须是同一轮中可比较的两次测量。粘贴时保留配对顺序，不能把两列分别排序。','Use one workload at a time. A and B on each row must be comparable measurements from the same round. Never sort the columns separately.')}</p>
    <div class="layout">
      <div class="stack">
        <div class="spread"><label for="draft"><strong>${tr('粘贴 CSV 或表格内容','Paste CSV or spreadsheet cells')}</strong></label>
          ${btn('file',tr('选择本地文件','Choose a file'))}
          <input type="file" id="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" class="hidden">
        </div>
        <textarea spellcheck="false" autocapitalize="off" id="draft" rows="11" placeholder="a_ms,b_ms&#10;1.25,1.10&#10;1.18,1.24">${esc(draft)}</textarea>
        <span class="error" id="errors" role="alert"></span>
        <div class="flex">${btn('apply',tr('复核这张表','Review table'),'primary')+btn('loadTiny',tr('试用三行样例','Try three rows'))+btn('clear',tr('清空','Clear'),'plain')}</div>
        <small class="muted">${tr('只在当前标签页计算。不发起网络请求，不写入浏览器存储。刷新后恢复原表。','Computed in this tab, with no network calls or browser storage. Reloading restores the original table.')}</small>
      </div>
      <div class="stack small">
        <h3>${tr('格式一 · 只知道耗时','Option 1 · Timings only')}</h3>
        <pre class="example">a_ms,b_ms
1.25,1.10
1.18,1.24</pre>
        <h3>${tr('格式二 · 带编号和先后顺序','Option 2 · IDs and run order')}</h3>
        <pre class="example">pair,first,a_ms,b_ms
p1,A,1.25,1.10
p2,B,1.18,1.24</pre>
        <p>${tr('first 填先测的一方 A 或 B。未知时用英文问号。编号不可重复。','Use A or B for the version measured first and ? for unknown order. Use unique IDs.')}</p>
        <p class="muted">${tr('正数毫秒，保留至多六位小数。第一行必须是上述表头。支持英文逗号或制表符，不使用引号、千位分隔符和科学计数法。最多 2,000 行数据。','Positive milliseconds, up to six decimal places. Include the header, then up to 2,000 lines. Use commas or tabs with no quotes, thousands separators or exponents.')}</p>
      </div>
    </div>
  </section>`
}
const logo=`<svg viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="9" fill="#103c38"/><path d="M6 17H28" stroke="#90d5bb"/><path d="M9 10V17M19 6V17" stroke="#ffac84" stroke-width="3"/><path d="M14 17V27M24 17V23" stroke="#73ebc4" stroke-width="3"/></svg>`
function render(){
  doc.documentElement.lang=en?'en':'zh-CN'
  doc.title='Counterrun · '+titleLang()
  $('head').innerHTML=`<div class="headbar"><div class="brand">${logo}Counterrun<small>${titleLang()}</small></div>
    <div class="flex">${btn('language',tr('EN','中文'),'plain')}
    ${edit?'':(mode==='own'?btn('restore',sampleText(),'plain'):'')+btn('input',tr('导入数据','Import data'),'primary')}</div></div>`
  $('app').innerHTML=edit?editor():hero()+`<div class="layout"><section id="sample" class="card chart">${plot()}</section>${side()}</div>
    <div class="spread">
    <div class="flex">${btn('table',tr('导出配对数据','Export pairs'))+btn('summary',tr('下载复核摘要','Save summary'))}</div>
      ${btn('focus',mode==='record'?tr('查看 Spark 记录 ↓','View Spark trace ↓'):tr('为本地模型准备输入 ↓','Prepare local input ↓'),'plain')}
    </div>`+(mode==='record'?claimCard():compose())
  $('foot').innerHTML=`<span class="small muted">${tr('数据在当前页面处理。开启链接才会访问外部网站。','Data stays in this tab. External links open only on request.')}</span>
    <div class="flex small">
    ${!edit&&original()?' <a href="https://github.com/SunXT-0719/DeepInfer-Mac/blob/b1a7972bea2ca695e0a62be7e5f591639b06dd0d/paper/logs/q8-join-factorial/gapped-short.jsonl" rel="noreferrer" target="_blank">'+tr('原始实验日志','Source data')+'</a>':''}
    <a target="_blank" rel="noreferrer" href="https://github.com/SunXT-0719/counterrun/tree/main/pairs">${tr('使用说明与源码','Guide and code')}</a></div>`
}
function download(name,data,type){
  const u=URL.createObjectURL(new Blob([data],{type:type+';charset=utf-8'}))
  const link=doc.createElement('a')
  link.download=name
  link.href=u
  doc.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(u),2000)
}
function summaryText(){
  const pair=rows.find(r=>r.id===stats.firstFail)
  const data=[
    'Counterrun  /  '+titleLang()+'  /  '+(mode==='own'?tr('自选数据','Imported'):tr('已记录','Recorded')),
    headline(),tr('A 列中位数','Median A')+'  '+decimal(stats.twiceA)+' ms',
    tr('B 列中位数','Median B')+'  '+decimal(stats.twiceB)+' ms',
    tr('逐轮差值中位数','Median paired difference')+' (B − A)  '+decimal(stats.twiceDelta,true)+' µs',
    tr('B 胜 / 平 / 负','B wins / ties / losses')+'  '+[stats.wins,stats.ties,stats.losses].join(' / '),
    ...Object.entries(stats.order).filter(([,o])=>o.n).map(([k,o])=>firstLabel(k)+'  '+o.wins+'/'+o.n+'  '+decimal(o.twiceDelta,true)+' µs'),
    pair?tr('首个未赢的配对','First non-win')+'  '+pair.id+'  '+decimal(2*pair.a)+' → '+decimal(2*pair.b)+' ms':tr('所有记录均胜出。','B won every recorded pair.'),
    explain(),tr('只描述本表的计时。没有检验结果正确性或统计显著性。','This describes recorded timings only. Correctness and significance have not been tested.')
  ]
  if(original())data.push(tr('示例的 A 和 B 分别是四组实验的 B 和 D。','A and B refer to arms B and D of the four-arm experiment.'))
  return data.join('\n')+'\n'
}
function select(index,keyboard=false){
  const a=subrows()
  active=a[Math.min(a.length-1,Math.max(0,index))].id
  $('sample').innerHTML=plot()
  if(keyboard)doc.querySelector('.bar[aria-pressed=true]').focus({preventScroll:true})
}
function replace(source,isOwn){
  const fresh=pairs(source)
  current=source
  rows=fresh
  stats=measure(rows)
  active=stats.firstFail??rows[0].id
  edit=false
  exception=false
  filter='*'
  claims=''
  scope=false
  draft=''
  mode=isOwn?'own':'record'
  render()
  scrollTo(0,0)
}
function command(key){
  if(key==='language'){en=!en;return render()}
  if(key==='input'){draft=mode==='own'?current:'';edit=true;render();scrollTo(0,0);return $('draft').focus({preventScroll:true})}
  if(key==='restore')return replace(proof.source.csv,false)
  if(key==='cancel'){edit=false;return render()}
  if(key==='file')return $('file').click()
  if(key==='loadTiny'||key==='clear'){
    $('draft').value=draft=key==='clear'?'':'pair,first,a_ms,b_ms\np1,A,2,1.5\np2,B,2.1,2.1\np3,?,2.4,2.5\n'
    $('errors').textContent=''
    return $('draft').focus()
  }
  if(key==='apply'){
    try{replace(draft,true)}catch(e){problem(e)}
    return
  }
  if(key==='export'){
    try{
      const payload={version:1,scope:scope?'layer':'',csv:current,
        claims:claims.split(/\r\n?|\n/).map(x=>x.trim()).filter(Boolean)}
      request(payload)
      $('errors').textContent=''
      download('my-pairs.json',JSON.stringify(payload,null,2)+'\n','application/json')
    }catch(e){problem(e)}
    return
  }
  if(key==='table'){
    const table=['pair,first,a_ms,b_ms',...rows.map(r=>[r.id,r.first,decimal(2*r.a),decimal(2*r.b)].join(','))]
    return download('timings.csv',table.join('\r\n')+'\r\n','text/csv')
  }
  if(key==='queue')return download('queue.csv',proof.csv,'text/csv')
  if(key==='summary')return download('summary.txt',summaryText(),'text/plain')
  if(key==='focus')return $(mode==='record'?'readings':'compose').scrollIntoView()
  if(key==='all'||key==='nonwins'){
    exception=key==='nonwins'
    const group=subrows()
    return select(Math.max(0,group.findIndex(r=>r.id===active)))
  }
  if(key==='witness'){
    exception=false
    select(rows.findIndex(r=>r.id===stats.firstFail),true)
    return $('sample').scrollIntoView({block:'center'})
  }
  const i=subrows().findIndex(r=>r.id===active)
  if(key.startsWith('bar:'))return select(subrows().findIndex(r=>r.line===Number(key.split(':')[1])),true)
  if(key==='prev'||key==='next')return select(i+(key==='next'?1:-1),true)
  if(key==='backPage'||key==='nextPage'){
    const size=barsPage()
    return select(size*(Math.floor(i/size)+(key==='nextPage'?1:-1)),true)
  }
}
doc.addEventListener('click',e=>{
  const b=e.target.closest('button[data-do]')
  if(b&&!b.disabled)command(b.dataset.do)
})
doc.addEventListener('keydown',e=>{
  if(!e.target.matches('.bar'))return
  const i=subrows().findIndex(r=>r.id===active)
  const target={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:subrows().length-1}[e.key]
  if(Number.isInteger(target)){e.preventDefault();select(target,true)}
})
doc.addEventListener('input',e=>{
  const el=e.target
  if(el.id==='draft')draft=el.value
  if(el.id==='claims')claims=el.value
  if(el.id==='scope')scope=el.checked
  if($('errors'))$('errors').textContent=''
})
doc.addEventListener('change',async e=>{
  if(e.target.id==='filter'){
    filter=e.target.value
    $('claimlist').innerHTML=claimsList()
  }
  if(e.target.id==='file'&&e.target.files?.length){
    const file=e.target.files[0],initial=draft
    try{
      if(file.size>300000)fail('FILE')
      const body=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
      if(!e.target.isConnected||draft!==initial)return
      if(body.length>150000)fail('LENGTH')
      $('draft').value=draft=body
      $('errors').textContent=''
    }catch(err){if(e.target.isConnected)problem(err)}
    e.target.value=''
  }
})
let size=barsPage()
addEventListener('resize',()=>{if(size!==barsPage()){size=barsPage();if(!edit)$('sample').innerHTML=plot()}})
render()
