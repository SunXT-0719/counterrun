// Optional. Test the published HTML in a disposable, offline browser context.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const {chromium}=await import(process.env.PW_MODULE || 'playwright-core')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,chromiumSandbox:true})
try {
  const root=path.resolve(import.meta.dirname,'..')
  const context=await browser.newContext({offline:true,viewport:{width:1366,height:900}})
  const page=await context.newPage()
  const failures=[]
  page.setDefaultTimeout(5000)
  page.on('pageerror',err=>failures.push(err.message))
  page.on('request',req=>{if(/^https?:/.test(req.url())) failures.push('Network request')})
  const get=key=>page.locator('[data-go="'+key+'"]').first()
  const act=key=>get(key).click()
  const download=async key=>{
    const [item]=await Promise.all([page.waitForEvent('download'),act(key)])
    return readFile(await item.path(),'utf8')
  }
  await page.goto(pathToFileURL(path.join(root,'docs/index.html')).href)
  assert.equal(await page.locator('.qitem').count(),40)
  assert.equal(await page.locator('.bar').count(),36)
  const witness=page.locator('.pair .datum')
  assert.match(await witness.innerText(),/113\.022792.*117\.185875/)
  const losses=new Set()
  for(let n=0;n<6;n++){
    losses.add(await witness.innerText())
    await act('nextLoss')
  }
  assert.equal(losses.size,6)
  await get('pair:8').press('ArrowRight')
  assert.equal(await get('pair:9').getAttribute('tabindex'),'0')
  await act('filter:CONFLICT')
  assert.equal(await page.locator('.qitem').count(),12)
  await page.fill('#query','C01')
  assert.equal(await page.locator('.qitem').count(),1)
  await act('mark:HOLD')
  const data=await download('download')
  assert.equal(data.trimEnd().split('\n').length,41)
  assert.equal(data.match(/,HOLD/g)?.length,1)
  assert.equal(data.match(/,UNREVIEWED/g)?.length,39)
  await act('page:trace')
  for(let n=0;n<4;n++) await act('step:'+n)
  await act('vote:B')
  assert.equal(await page.locator('.soft b.bad').count(),1)
  await act('vote:A')
  assert.equal(await page.locator('.soft b.good').count(),1)
  for(const [key,file] of [['csv','review.csv'],['raw','trials.jsonl']]){
    assert.equal(await download(key),await readFile(path.join(root,'proof/demo',file),'utf8'))
  }
  await act('page:scores')
  await act('score:0')
  await act('score:1')
  await act('score:2')
  await act('error:1,18')
  assert.match(await page.locator('.hint').innerText(),/原文/)
  await act('lang')
  assert.match(await page.locator('.hint').innerText(),/omits/)
  for(const width of [1440,1024,840,430,390,360,320]){
    await page.setViewportSize({width,height:840})
    for(const mode of ['desk','trace','scores']){
      await act('page:'+mode)
      const steps=mode==='trace'?[0,1,2,3]:[0]
      for(const i of steps){
        if(mode==='trace') await act('step:'+i)
        const extra=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
        assert(extra<=1,mode+' '+i+' overflows by '+extra+'px at '+width)
      }
    }
  }
  assert.deepEqual(failures,[])
  console.log('Offline page passed. Checked seven widths, all six exceptions, keyboard, filters, CSV and raw export, marks, language, vote and evaluation links.')
} finally { await browser.close() }
