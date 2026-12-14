import { z } from 'zod'
import { day } from './model'
import { metrics } from './kpi'

export const worksheetLayoutKey = 'monthly-worksheet'
export const worksheetMetrics = metrics.map(([key]) => key)
const layoutSchema = z.object({
  columns: z.array(z.enum(worksheetMetrics)),
  allDates: z.boolean(),
  extraDates: z.array(day),
  custom: z.array(z.object({
    id: z.string().min(1), label: z.string().min(1).max(36), values: z.record(day, z.string().max(160)),
  })),
})
export type WorksheetLayout = z.infer<typeof layoutSchema>
const defaults: WorksheetLayout = { columns: worksheetMetrics, allDates: false, extraDates: [], custom: [] }

export function readWorksheetLayout(value: unknown): WorksheetLayout {
  if (typeof value === 'string') {
    try {
      const result = layoutSchema.safeParse(JSON.parse(value))
      if (result.success) return result.data
    } catch { /* Fall back for older or invalid saved preferences. */ }
  }
  return defaults
}

