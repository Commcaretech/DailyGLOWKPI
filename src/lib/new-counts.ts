import { z } from 'zod'
import { day } from './model'

export const newCountPrefix = 'new-member-count:'
export const newCountFields = ['newIB', 'newOB'] as const
export type NewCountField = typeof newCountFields[number]
const overrideSchema = z.object({ newIB: z.int().nonnegative().optional(), newOB: z.int().nonnegative().optional() })
export type NewCountOverride = z.infer<typeof overrideSchema>
export function readNewCount(value: unknown): NewCountOverride {
  if (typeof value !== 'string') return {}
  try { return overrideSchema.safeParse(JSON.parse(value)).data ?? {} }
  catch { return {} }
}

export function newCountOverrides(options: readonly { id: string; value: unknown }[]) {
  const result = new Map<string, NewCountOverride>()
  for (const { id, value } of options) {
    if (!id.startsWith(newCountPrefix)) continue
    const date = id.slice(newCountPrefix.length)
    const counts = readNewCount(value)
    if (day.safeParse(date).success && Object.keys(counts).length) result.set(date, counts)
  }
  return result
}

