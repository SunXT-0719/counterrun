// Optional offline UI checks. Never contacts a site or reads the real clipboard.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const {chromium}=await import(process.env.PW_MODULE||'playwright-core')
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,chromiumSandbox:true})
try{
  const c=await browser.newContext({offline:true,viewport:{width:1270,height:890}})
  const p=await c.newPage(),errors=[]
  p.setDefaultTimeout(4800)
  p.on('pageerror',e=>errors.push(String(e)))
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Network request')})
  const page=process.argv[2]||path.resolve(import.meta.dirname,'../docs/pairs.html')
  await p.goto(pathToFileURL(path.resolve(page)).href)
  const l=x=>p.locator(x)
  const b=k=>l('[data-do="'+k+'"]').first()
  const go=k=>b(k).click()
  const snap=async label=>{if(process.env.PAIR_SCREEN)await p.screenshot({path:path.join(process.env.PAIR_SCREEN,'pairs-'+label+'.png')})}
  const download=async key=>{
    const [download]=await Promise.all([p.waitForEvent('download'),go(key)])
    const data=await readFile(await download.path(),'utf8')
    await download.delete()
    return data
  }
  assert.deepEqual(errors,[])
  assert.match(await l('h1').innerText(),/7.68%.*9 \/ 24/)
  assert.match(await l('#readout').innerText(),/s756-r01/)
  assert.match(await l('.stat').last().innerText(),/37\.771/)
  await snap('1270')
  await go('next')
  await p.keyboard.press('End')
  assert.match(await l('#readout').innerText(),/s757-r11/)
  await p.keyboard.press('Home')
  assert.match(await l('#readout').innerText(),/s756-r00/)
  await go('nonwins')
  assert.equal(await l('.bar').count(),15)
  await go('all')
  await l('#filter').selectOption('REVIEW')
  assert.equal(await l('.claim').filter({has:l('.label')}).count(),5)
  await l('#filter').selectOption('CONFLICT')
  await go('witness')
  assert.match(await l('#readout').innerText(),/s756-r01/)
  assert.equal(await download('queue'),await readFile(path.join(import.meta.dirname,'example-run/queue.csv'),'utf8'))
  assert.match(await download('summary'),/37.771 µs/)
  assert.equal((await download('table')).trim().split('\n').length,25)
  await l('#filter').selectOption('*')
  const widths=[1440,1064,921,920,768,661,619,430,409,390,360,320]
  const fits=async(label,w)=>{
    const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
    assert(over<=1, label+' overflow '+over+'px at '+w)
  }
  for(const w of widths){
    await p.setViewportSize({width:w,height:850})
    for(const lang of ['zh','en']){
      await p.evaluate(()=>scrollTo(0,0))
      if(w===390&&lang==='zh')await snap('390')
      if(w===921&&lang==='en')await snap('921-en')
      await fits('example '+lang,w)
      await go('input')
      await fits('editor '+lang,w)
      if(w===1064&&lang==='zh')await snap('editor')
      await go('loadTiny')
      await go('apply')
      await fits('custom '+lang,w)
      assert.equal(await l('.bar.tie').count(),1)
      assert.equal(await l('#readings').count(),0)
      await go('restore')
      await go('language')
    }
  }
  await go('input')
  for(const bad of ['a_ms,b_ms\n0,1','a_ms,b_ms\n2,3e3','a_ms,b_ms\n2,3\n\n1,2',
     'a_ms,b_ms\nNaN,2','pair,first,a_ms,b_ms\nz,A,1,1\nz,B,1,1','pair,first,a_ms,b_ms\n<h2>,?,1,1']){
    await l('#draft').fill(bad)
    await go('apply')
    assert((await l('#errors').innerText()).length>5)
  }
  await go('language')
  assert.match(await l('#draft').inputValue(),/<h2>/)
  await go('cancel')
  assert.equal(await l('#readings').count(),1)
  await go('input')
  const txt='a_ms\tb_ms\r\n0.000001\t999999.999999\r\n999999.999998\t999999.999999\r\n'
  await l('#file').setInputFiles({name:'tiny.tsv',mimeType:'text/plain',buffer:Buffer.from(txt)})
  await p.waitForFunction(()=>document.querySelector('#draft').value.startsWith('a_ms\tb_ms'))
  await go('apply')
  await fits('wide digits',320)
  await go('focus')
  await go('export')
  assert.match(await l('#errors').innerText(),/Confirm/)
  await l('#scope').check()
  await go('export')
  assert.match(await l('#errors').innerText(),/40/)
  const text='The kernel won every pair.\n</textarea><img src=x>'
  await l('#claims').fill(text)
  await go('language')
  assert.equal(await l('#claims').inputValue(),text)
  assert.equal(await l('img').count(),0)
  const o=JSON.parse(await download('export'))
  assert.equal(o.scope,'layer')
  assert.equal(o.csv,txt)
  assert.equal(o.claims.length,2)
  await go('input')
  await l('#draft').fill('a_ms,b_ms\n'+'3,1\n'.repeat(2000))
  await go('apply')
  assert(await b('nonwins').isDisabled())
  await go('nextPage')
  assert.match(await l('#readout').innerText(),/r13\b/)
  await go('backPage')
  assert.match(await l('#readout').innerText(),/r1\b/)
  await l('.bar').first().press('End')
  assert.match(await l('#readout').innerText(),/r2000/)
  await go('input')
  await l('#draft').fill('a_ms,b_ms\n1,1\n')
  await go('apply')
  assert.match(await l('h1').innerText(),/相同/)
  assert(await b('prev').isDisabled()&&await b('next').isDisabled())
  assert.deepEqual(errors,[])
  console.log('12 widths × 2 languages, CSV and TSV, 1..2000 rows, keyboard, filters, errors, 4 exports. Offline checks passed.')
}finally{await browser.close()}
