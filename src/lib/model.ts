import { z } from 'zod'

export const day = z.iso.date()
export const categories = ['Regular Programme', 'SPPB Assessment', 'Tanita Assessment', 'Courtyard Cafe', 'Other Assessment', 'Unclassified'] as const
export const fields = ['registerDate', 'activityName', 'memberId', 'memberName', 'status', 'isClient', 'withinBoundary', 'gender', 'race', 'aapCount'] as const
export type Field = typeof fields[number]
export type Category = typeof categories[number]
export type Cells = Partial<Record<Field, string>>
const id = z.string().min(1)
export const attendance = z.object({
  id, batchId: id, date: day, row: z.number().int().positive(), values: z.partialRecord(z.enum(fields), z.string()),
})
export const batch = z.object({
  id, date: day, file: z.string(), fingerprint: z.string(), sheet: z.string(), at: z.string(),
  rows: z.number().int().nonnegative(), mapping: z.partialRecord(z.enum(fields), z.number().int().nonnegative()),
  status: z.enum(['Saved', 'Replaced', 'Deleted']),
})
export const statuses = ['Recorded', 'Did Not Keep Track', 'Not Yet Recorded', 'Centre Closed', 'Not Applicable'] as const
export const donation = z.object({
  id, date: day, cents: z.number().int().nonnegative().nullable(), category: z.string().min(1),
  status: z.enum(statuses), notes: z.string(),
}).refine(value => (value.status === 'Recorded') === (value.cents !== null), 'Recorded collections require an amount')
export const closureTypes = ['Public Holiday', 'Centre Closed', 'Work From Home', 'No Activities', 'Other'] as const
export const closure = z.object({ id, date: day, type: z.enum(closureTypes), description: z.string(), until: day.optional() })
export const rule = z.object({ id, pattern: z.string().trim().min(1), category: z.enum(categories), match: z.enum(['exact', 'contains']), enabled: z.boolean() })
export const settingsSchema = z.object({
  organisation: z.string(), centre: z.string(), programme: z.string(), year: z.number().int().min(1900).max(9999),
  cumulativeStart: day, cumulativeEnd: day, preparedBy: z.string(),
  format: z.enum(['Landscape', 'Portrait']), workingDays: z.array(z.number().int().min(0).max(6)),
  threshold: z.number().int().nonnegative(), boundary: z.enum(['isClient', 'withinBoundary']),
  raceMap: z.record(z.string(), z.string()), included: z.array(z.enum(categories)),
  assessmentMethod: z.enum(['distinct', 'daily']), cafeMethod: z.enum(['distinct', 'daily']),
  display: z.enum(['Both', 'Count', 'Percentage']),
}).refine(s => s.cumulativeStart <= s.cumulativeEnd, 'Cumulative start must precede end')
export const defaults: Settings = {
  organisation: 'Tzu Chi SEEN', centre: 'Bukit Batok', programme: 'GLOW', year: 2026,
  cumulativeStart: '2026-05-01', cumulativeEnd: '2026-12-31', preparedBy: '', format: 'Landscape',
  workingDays: [1, 2, 3, 4, 5], threshold: 2, boundary: 'isClient',
  raceMap: { chinese: 'Chinese', malay: 'Malay', indian: 'Indian', eurasian: 'Eurasian' },
  included: ['Regular Programme'], assessmentMethod: 'distinct', cafeMethod: 'distinct', display: 'Both',
}
export const mapping = z.object({ id, from: id, to: id, reason: z.string().min(1) })
export const correction = z.object({ id, recordId: id, field: z.enum(fields), original: z.string(), value: z.string(), reason: z.string().min(1), at: z.string() })
export const note = z.object({ id: day, preparedBy: z.string(), observations: z.string(), hideCompleteness: z.boolean() })
export const review = z.object({ id, note: z.string(), at: z.string() })
export const historical = z.object({
  id, file: z.string(), start: day, end: day, rows: z.array(z.object({ key: id, ib: z.string(), gender: z.string(), aap: z.string() })),
})
export type Attendance = z.infer<typeof attendance>
export type Batch = z.infer<typeof batch>
export type Donation = z.infer<typeof donation>
export type Closure = z.infer<typeof closure>
export type Settings = z.infer<typeof settingsSchema>
export type Rule = z.infer<typeof rule>
export type Mapping = z.infer<typeof mapping>
export type Correction = z.infer<typeof correction>
export type ReportNote = z.infer<typeof note>
export type Review = z.infer<typeof review>
export type Historical = z.infer<typeof historical>

