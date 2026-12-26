import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Account } from './api'
import { Dashboard } from './Dashboard'
import { Goals } from './GoalsScreen'
import { Progress } from './ProgressScreen'
import { Settings } from './Settings'
import { Today } from './Today'
import { useCurrentDay } from './useCurrentDay'
import { useDashboard } from './useDashboard'
import type { useGoals } from './useGoals'
import { useHistory } from './useHistory'
import type { useToday } from './useToday'

/** What every screen is told: the date, and whose things to show. */
export type ScreenProps = { now: string; person: string; mine: boolean; partnerName: string | null }

const TABS = [['today', 'Today'], ['goals', 'Goals'], ['progress', 'Progress'], ['dashboard', 'Dashboard']] as const
const watchAddress = (cb: () => void) => {
  addEventListener('hashchange', cb)
  return () => removeEventListener('hashchange', cb)
}

/** The frame around every screen: whose things to show, and the tabs. */
export function Home({ userId, account, today, goals, refresh, linkUp, unlinked, signOut }: {
  userId: string
  account: Account
  today: ReturnType<typeof useToday>
  goals: ReturnType<typeof useGoals>
  refresh: () => Promise<void>
  linkUp: () => void
  unlinked: () => void
  signOut: () => void
}) {
  // The tab lives in the address, so the phone's back button works.
  const hash = useSyncExternalStore(watchAddress, () => location.hash.slice(1))
  const tab = hash === 'settings' ? hash : TABS.find(([id]) => id === hash)?.[0] ?? 'today'
  const [viewing, setViewing] = useState<'me' | 'partner'>('me')
  const reloadToday = today.reload, reloadGoals = goals.reload
  const now = useCurrentDay(useCallback(() => { void reloadToday(); void reloadGoals() }, [reloadToday, reloadGoals]))

  const { partner } = account
  // These load as the app opens and stay loaded, so their tabs show at once.
  const history = useHistory(userId)
  const dashboard = useDashboard(userId, partner?.id ?? null, now)
  useFreshTabs(tab, today.synced, { today: reloadToday, goals: reloadGoals, progress: history.reload, dashboard: dashboard.reload })
  const own = tab !== 'today' && tab !== 'goals' // about you, or both of you at once
  const mine = own || viewing === 'me' || !partner
  const partnerName = partner ? partner.name ?? 'Your partner' : null
  const screen: ScreenProps = { now, mine, partnerName, person: mine ? userId : partner.id }
  return (
    <div className={`home ${mine ? 'p0' : 'p1'}`}>
      <header className="wide top">
        {partner && !own ? (
          <div className="who" role="group" aria-label="Whose list">
            <button className="p0" aria-pressed={mine} onClick={() => setViewing('me')}>{account.name}</button>
            <button className="p1" aria-pressed={!mine} onClick={() => setViewing('partner')}>{partnerName}</button>
          </div>
        ) : <p className="brand">Trackcou</p>}
        <nav aria-label="Main">
          {TABS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>{label}</a>)}
        </nav>
        <a className="quiet" href="#settings" aria-current={tab === 'settings' ? 'page' : undefined}>Settings</a>
      </header>
      {tab === 'settings' ? <Settings userId={userId} account={account} refresh={refresh} linkUp={linkUp} unlinked={unlinked} signOut={signOut} />
        : tab === 'progress' ? <Progress now={now} state={history} />
        : tab === 'dashboard' ? (partner
          ? <Dashboard userId={userId} partnerId={partner.id} names={[account.name ?? 'You', partnerName!]} now={now} goals={goals.data} state={dashboard} />
          : <main className="wide"><h1>Better together</h1><p className="soft">Link up and your week becomes a tug of war.</p><button className="main start" onClick={linkUp}>Link up with your partner</button></main>)
        : tab === 'goals' ? <Goals {...screen} state={goals} />
        : <Today {...screen} userId={userId} partnerId={partner?.id ?? null} state={today} linkUp={linkUp} seePartner={() => setViewing('partner')} />}
    </div>
  )
}

const SETTLE = 1000

/**
 * Keeps every tab up to date behind the scenes. Opening a tab checks for
 * changes. When tasks change, the tab you are on follows at once, and the
 * others a moment later.
 */
function useFreshTabs(tab: string, tasks: unknown, reload: Record<(typeof TABS)[number][0], () => Promise<void>>) {
  const { progress, dashboard } = reload
  const open = reload[tab as keyof typeof reload] as (() => Promise<void>) | undefined
  const lastTab = useRef(tab), lastTasks = useRef(tasks)
  useEffect(() => {
    const switched = lastTab.current !== tab
    const changed = lastTasks.current !== null && lastTasks.current !== tasks // the first load is no change
    lastTab.current = tab
    lastTasks.current = tasks
    const follows = open === progress || open === dashboard
    if (switched || (changed && follows)) void open?.()
    if (!changed) return
    const timer = setTimeout(() => {
      for (const other of [progress, dashboard]) if (other !== open) void other()
    }, SETTLE)
    return () => clearTimeout(timer) // a tab missed because of this checks again when opened
  }, [tab, tasks, open, progress, dashboard])
}

export function LoadProblem({ state }: { state: { error: string | null; clearError: () => void; reload: () => Promise<void> } }) {
  return state.error && (
    <p className="error notice" role="alert">
      {state.error} <button className="quiet" onClick={() => { state.clearError(); void state.reload() }}>Refresh</button>
    </p>
  )
}

export const ViewOnly = ({ name }: { name: string }) => <p className="notice">View only. Only {name} can change these.</p>
