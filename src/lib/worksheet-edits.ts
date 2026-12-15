import type { GlowDB } from './db'
import { donation } from './model'
import { amountInCents, isCafeDonation } from './reporting'
import { newCountPrefix, readNewCount, type NewCountField } from './new-counts'

export async function saveNewCount(db: GlowDB, date: string, field: NewCountField, text: string) {
  const value = text.trim()
  if (value && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) {
    throw new Error('Enter a non-negative whole number.')
  }
  const id = newCountPrefix + date
  await db.transaction('rw', db.options, db.attendance, async () => {
    if (!(await db.attendance.where('date').equals(date).count())) throw new Error('Import attendance for this date before adjusting the count.')
    const current = readNewCount((await db.options.get(id))?.value)
    if (value) current[field] = Number(value)
    else delete current[field]
    if (Object.keys(current).length) await db.options.put({ id, value: JSON.stringify(current) })
    else await db.options.delete(id)
  })
}

export async function saveWorksheetDonation(db: GlowDB, date: string, text: string, entryId?: string) {
  const value = text.trim()
  const cents = amountInCents(value)
  if (value && cents === null) throw new Error('Enter an amount in dollars with up to two decimal places.')
  await db.transaction('rw', db.donations, async () => {
    const entries = await db.donations.where('date').equals(date).toArray()
    const cafeEntries = entries.filter(isCafeDonation)
    if (!entryId && cafeEntries.length > 1) throw new Error('Use Cafe & Donations to edit the individual entries for this date.')
    const existing = entryId ? entries.find(entry => entry.id === entryId) : cafeEntries[0]
    if (entryId && !existing) throw new Error('This collection entry was removed.')
    if (cents === null && (!existing || existing.status !== 'Recorded')) return
    const entry = existing ?? { id: crypto.randomUUID(), date, category: 'Cafe donation', notes: '' }
    await db.donations.put(donation.parse({ ...entry, cents, status: cents === null ? 'Not Yet Recorded' : 'Recorded' }))
  })
}

