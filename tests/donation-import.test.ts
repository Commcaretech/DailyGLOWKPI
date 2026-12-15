import { describe, expect, it } from 'vitest'
import { parseDonationsCsv } from '../src/lib/donation-import'

describe('parseDonationsCsv', () => {
  it('parses dates, amounts, defaults and tracking statuses', () => {
    const { rows, errors } = parseDonationsCsv([
      'date,amount,category,status,notes',
      '2026-05-13,18.40,,,',
      '14/5/2026,$17.00,Donation,Recorded,',
      '2026-05-11,,Donation,Did Not Keep Track,',
      '2026-12-12,6.00,Outing deposit,Recorded,NTU',
    ].join('\n'))
    expect(errors).toEqual([])
    expect(rows.map(row => [row.date, row.cents, row.category, row.status])).toEqual([
      ['2026-05-13', 1840, 'Donation', 'Recorded'],
      ['2026-05-14', 1700, 'Donation', 'Recorded'],
      ['2026-05-11', null, 'Donation', 'Did Not Keep Track'],
      ['2026-12-12', 600, 'Outing deposit', 'Recorded'],
    ])
  })
  it('reports invalid rows and a missing date column', () => {
    expect(parseDonationsCsv('amount\n5').errors).toHaveLength(1)
    const { rows, errors } = parseDonationsCsv('date,amount\n2026-05-13,\nnot-a-date,5\n2026-05-14,abc')
    expect(rows).toEqual([])
    expect(errors).toHaveLength(3)
  })
})
