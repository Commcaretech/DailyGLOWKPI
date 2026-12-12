import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import readWorkbook from 'read-excel-file/universal-single-thread'

test('upload, confirm, save, export and report after offline reload', async ({ page, context }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-12T02:00:00Z'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Overview Dashboard' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Import Data' }).click()
  await page.locator('#file-upload').setInputFiles('sample-data/synthetic-caritahub.xlsx')
  await expect(page.getByRole('heading', { name: '2. Confirm worksheet and dates' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save attendance' })).toBeDisabled()
  await page.getByText('I confirm an exported column contains actual activity dates.').click()
  await page.getByLabel('Confirmed activity date column').selectOption({ label: 'Activity Date' })
  await page.getByRole('button', { name: 'Save attendance' }).click()
  await page.getByRole('button', { name: 'View Daily Report' }).click()
  await expect(page.locator('#daily-report')).toContainText('10 Dec 2026')
  await expect(page.locator('#daily-report .stat').filter({ hasText: 'Attendances' })).toContainText('3')
  const downloads = ['Download PNG', 'Export Excel', 'Download HTML']
  for (const name of downloads) {
    const [artifact] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()])
    expect(artifact.suggestedFilename()).toContain('glow-daily-2026-12-10')
    expect(await artifact.failure()).toBeNull()
    const bytes = await readFile((await artifact.path())!)
    if (name === 'Export Excel') {
      const sheets = await readWorkbook(bytes)
      expect(sheets.map(s => s.sheet)).toEqual(['Daily Report', 'Monthly Summary', 'Programme Breakdown', 'Weekly Summary', 'Cumulative Summary', 'Donations', 'Data Completeness'])
      expect(sheets[0].data.find(row => row[0] === 'Attendances')?.[1]).toBe(3)
      expect(JSON.stringify(sheets)).not.toContain('DEMO-A')
    } else if (name === 'Download PNG') {
      expect(bytes.subarray(1, 4).toString()).toBe('PNG')
    } else {
      expect(bytes.toString()).toContain('daily operations report')
      expect(bytes.toString()).not.toContain('DEMO-A')
    }
  }
  const landscape = await page.pdf({ path: info.outputPath('daily-landscape.pdf'), format: 'A4', landscape: true, printBackground: true })
  expect(landscape.subarray(0, 4).toString()).toBe('%PDF')
  await page.getByLabel('Print layout').selectOption('Portrait')
  await page.pdf({ path: info.outputPath('daily-portrait.pdf'), format: 'A4', printBackground: true })
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#daily-report .stat').filter({ hasText: 'Attendances' })).toContainText('3')
  await page.getByRole('link', { name: 'Monthly Summary' }).click()
  await expect(page.getByText('Monthly total', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Import Data' }).click()
  await page.locator('#file-upload').setInputFiles({
    name: 'offline-example.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Activity Name,Member ID,Status\nGLOW - Offline programme,FICTIONAL-01,Attended'),
  })
  await page.getByLabel('Actual activity date', { exact: true }).fill('2026-12-11')
  await page.getByRole('button', { name: 'Save attendance' }).click()
  await expect(page.getByRole('button', { name: 'View Daily Report' })).toBeVisible()
})

test('record zero donations and restore an encrypted local backup', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-12T02:00:00Z'))
  await page.goto('/#cafe')
  await page.getByRole('button', { name: 'Add collection' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Amount (SGD)').fill('0.00')
  await dialog.getByRole('button', { name: 'Save collection' }).click()
  await expect(page.getByText('SGD 0.00').first().or(page.getByText('$0.00').first())).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('Backup password').fill('fictional-secure-password')
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Create backup' }).click()])
  const backupPath = info.outputPath('sample.glowbackup')
  await backup.saveAs(backupPath)
  await page.getByLabel('Restore local backup').setInputFiles(backupPath)
  await expect(page.getByRole('dialog', { name: 'Restore backup preview' })).toContainText('Donations')
  await page.getByRole('button', { name: 'Replace workspace with this backup' }).click()
  await expect(page.getByRole('heading', { name: 'Overview Dashboard' })).toBeVisible()
})

test('demo workspace is isolated and mobile navigation works', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-12T02:00:00Z'))
  await page.goto('/#settings')
  await page.getByRole('button', { name: 'Load Demo Data' }).click()
  await expect(page.getByText('Fictional data in a separate workspace')).toBeVisible()
  await expect(page.locator('.stat').filter({ hasText: 'Attendances' }).first()).toContainText('11')
  await page.screenshot({ path: info.outputPath('demo-desktop.png') })
  await page.getByRole('button', { name: 'Exit demo mode' }).click()
  await expect(page.getByText('Start with a CaritaHub attendance export')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('link', { name: 'Import Data' }).click()
  await expect(page.getByRole('heading', { name: 'Import Data' })).toBeVisible()
  expect(await page.locator('body').evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: info.outputPath('mobile-import.png') })
})

