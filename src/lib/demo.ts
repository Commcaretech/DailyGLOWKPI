import { demo, saveImports } from './db'
import { autoMap, parseDelimited, prepare } from './imports'
import synthetic from '../../sample-data/synthetic-caritahub.csv?raw'

export async function seedDemo() {
  if (await demo.batches.count()) return
  const grid = parseDelimited(synthetic)
  const map = autoMap(grid[0])
  const preview = prepare(grid, 0, map, '', true, 9)
  if (preview.errors.length) throw new Error('Demo fixture could not be validated.')
  await saveImports(demo, [{ file: 'synthetic-caritahub.csv', hash: 'built-in-example-v1', sheet: 'CSV', rows: preview.rows, mapping: map }], {})
  await demo.donations.bulkPut([
    { id: 'sample-zero', date: '2026-12-08', category: 'Cafe donation', status: 'Recorded', cents: 0, notes: 'Fictional demo entry' },
    { id: 'sample-donation', date: '2026-12-09', category: 'Cafe donation', status: 'Recorded', cents: 2350, notes: 'Fictional demo entry' },
    { id: 'sample-deposit', date: '2026-12-10', category: 'Outing deposit', status: 'Recorded', cents: 6000, notes: 'Fictional demo entry' },
  ])
}

