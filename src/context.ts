import { createContext, useContext } from 'react'
import type { GlowDB, Backup } from './lib/db'
import type { Period, Range } from './lib/dates'
import type { Settings } from './lib/model'
import type { RecordView } from './lib/kpi'
import type { Reporter } from './lib/reporting'

export type Data = Omit<Backup, 'version' | 'createdAt'>
export type Context = {
  db: GlowDB; data: Data; settings: Settings; records: RecordView[]; reporter: Reporter;
  range: Range; period: Period; today: string; latest: string; date: string; demoMode: boolean;
  setDemo: (value: boolean) => void; go: (page: string, date?: string) => void;
  notify: (message: string) => void; navigateReport: (date: string) => void;
}
export const AppContext = createContext<Context | null>(null)
export function useApp() {
  const app = useContext(AppContext)
  if (!app) throw new Error('Application data is unavailable.')
  return app
}

