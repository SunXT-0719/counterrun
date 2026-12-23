import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {infer} from './spark.mjs'
const sentences=JSON.parse(await readFile(new URL('cases/dev.json',import.meta.url)))
const output=await infer(sentences)
await mkdir('runs',{recursive:true})
await writeFile('runs/dev-'+Date.now()+'.json',JSON.stringify(output,null,2))
