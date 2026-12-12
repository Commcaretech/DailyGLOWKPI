export type Range = { start: string; end: string }
export const todaySG = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const utc = (date: string) => new Date(date + 'T00:00:00Z')
export const dateKey = (date: Date) => date.toISOString().slice(0, 10)
export const weekday = (date: string) => utc(date).getUTCDay()
export function shift(date: string, days: number) {
  const value = utc(date)
  value.setUTCDate(value.getUTCDate() + days)
  return dateKey(value)
}
export const monday = (date: string) => shift(date, -((weekday(date) + 6) % 7))
export const monthStart = (date: string) => date.slice(0, 7) + '-01'
export const monthEnd = (date: string) => {
  const next = utc(monthStart(date))
  next.setUTCMonth(next.getUTCMonth() + 1, 0)
  return dateKey(next)
}
export const weekNumber = (date: string) => 1 + Math.round((utc(monday(date)).getTime() - utc(monday(monthStart(date))).getTime()) / 604800000)
export function* dates(range: Range) {
  for (let date = range.start; date && date <= range.end; date = shift(date, 1)) yield date
}
export const shortDate = (date: string) => date ? utc(date).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—'
export const monthLabel = (date: string) => utc(monthStart(date)).toLocaleDateString('en-SG', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const inRange = (date: string, range: Range) => date >= range.start && date <= range.end
export const rangeLabel = ({start, end}: Range) => start === end ? shortDate(start) : shortDate(start) + ' – ' + shortDate(end)
export const currency = (cents: number | null) => cents === null ? '—' : new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100)
export const periods = ['Latest available day', 'Today', 'This week', 'This month', 'Previous month', 'This quarter', 'Year to date', 'Custom date range'] as const
export type Period = typeof periods[number]
export function periodRange(period: Period, today: string, latest: string, custom: Range): Range {
  if (period === 'Custom date range') return custom
  if (period === 'Latest available day') return { start: latest || today, end: latest || today }
  if (period === 'This week') return { start: monday(today), end: today }
  if (period === 'This month') return { start: monthStart(today), end: today }
  if (period === 'Previous month') {
    const end = shift(monthStart(today), -1)
    return { start: monthStart(end), end }
  }
  if (period === 'This quarter') {
    const month = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1
    return { start: today.slice(0, 4) + '-' + String(month).padStart(2, '0') + '-01', end: today }
  }
  if (period === 'Year to date') return { start: today.slice(0, 4) + '-01-01', end: today }
  return { start: today, end: today }
}

