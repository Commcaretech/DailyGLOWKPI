import { parseSource } from '../lib/imports'

self.onmessage = async (event: MessageEvent<{ file: string; data: ArrayBuffer }>) => {
  try { self.postMessage({ source: await parseSource(event.data.file, event.data.data) }) }
  catch { self.postMessage({ error: 'Unable to read the file. Check its format, size and worksheet contents.' }) }
}

