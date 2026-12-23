import { resolve } from 'node:path'

export const root = import.meta.dirname
export const harness = resolve(process.env.SPARK_HARNESS || resolve(root, '../harness'))
export const python = resolve(process.env.SPARK_PYTHON || resolve(root, '../.venv/bin/python'))
export const model = 'Spark-X2.6-1.7B-Q4_K_M'
export const modelFile = resolve(process.env.SPARK_GGUF || resolve(root, '../models/', model + '.gguf'))
export const pinned = {
  harness: '45b8d5fa06f744e035667becd115bef1b1b212e1',
  runtime: '4a3635c32fc9f044c2bde9ebeabf50c7e1ec5991',
  repo: 'XHToken/Spark-X2.6-1.7B-GGUF',
  revision: '547ea7e236a6021ff027eab8e393f1bc38b6de81',
  model, sha256: '7abd9859c10924be3c583945456fa9b25d0569484876105a7b7376f7938fffb7'
}
export const settings = { contextWindow: 4096, outputTokenLimit: 256, idleSeconds: 120,
  gpuLayers: 99, device: process.env.SPARK_DEVICE || 'MTL0', threads: 4 }
export const inference = {temperature: 0, seed: 42, max_tokens: 96, stream: false,
  chat_template_kwargs: {enable_thinking: false}}
