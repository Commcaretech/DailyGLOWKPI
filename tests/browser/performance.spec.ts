import { performance } from 'node:perf_hooks'
import { expect, test } from '@playwright/test'

test('150,000 synthetic attendance rows keep correct period totals', async ({ page }, info) => {
  test.setTimeout(150_000)
  await page.clock.setFixedTime(new Date('2026-12-12T02:00:00Z'))
  await page.goto('/#import')
  const data = ['Activity Name,Member ID,Status,Is Client,Gender,Race,AAP Count,Activity Date']
  for (let i = 0; i < 150_000; i++) {
    const date = '2026-12-' + String(1 + Math.floor(i / 15_000)).padStart(2, '0')
    data.push('GLOW - Synthetic Programme ' + (i % 5) + ',SYN-' + (i % 5000) + ',Attended,Yes,Male,Chinese,3,' + date)
  }
  const started = performance.now()
  await page.locator('#file-upload').setInputFiles({ name: 'synthetic-benchmark.csv', mimeType: 'text/csv', buffer: Buffer.from(data.join('\n')) })
  await page.getByRole('checkbox', { name: /I confirm an exported column/ }).check()
  await page.getByLabel('Confirmed activity date column').selectOption({ label: 'Activity Date' })
  await expect(page.getByRole('button', { name: 'Save attendance' })).toBeEnabled({ timeout: 60_000 })
  const preview = performance.now()
  await page.getByRole('button', { name: 'Save attendance' }).click()
  await expect(page.getByRole('button', { name: 'View Daily Report' })).toBeVisible({ timeout: 90_000 })
  const saved = performance.now()
  await page.getByRole('button', { name: 'View Daily Report' }).click()
  await expect(page.locator('#daily-report').getByRole('row', { name: /Attendances 15000/ }).first()).toContainText('150000', { timeout: 60_000 })
  await expect(page.locator('#daily-report').getByRole('row', { name: /Unique seniors 5000/ }).first()).toContainText('5000')
  const timing = { rows: 150000, uploadAndPreviewMs: Math.round(preview - started), saveMs: Math.round(saved - preview), dailyReportMs: Math.round(performance.now() - saved) }
  await info.attach('synthetic-timing', { body: JSON.stringify(timing), contentType: 'application/json' })
  console.log(JSON.stringify(timing))
})

