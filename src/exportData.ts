import type { GoalsData } from './goals'
import type { TodayData } from './tasks'

/** Everything one person has stored, laid out to be read by people as well as programs. */
export function exportData(userId: string, name: string | null, data: TodayData, goals: GoalsData) {
  /** Splits "id period" keys into the periods for one id. */
  const periods = (keys: Iterable<string>, id: string) =>
    [...keys].filter((k) => k.startsWith(`${id} `)).map((k) => k.slice(id.length + 1)).sort()
  return {
    app: 'Trackcou',
    name,
    tasks: data.tasks.filter((t) => t.ownerId === userId).map((t) => ({
      title: t.title, private: t.isPrivate, repeats: !t.isOnce, startsOn: t.startsOn, endedOn: t.endsOn,
      repeatDays: t.schedules.map((s) => ({ from: s.from, days: s.days?.map((d) => DAYS[d]) ?? 'every day' })),
      doneOn: periods(data.done, t.id),
    })),
    restDays: periods(data.rest, userId),
    goals: goals.goals.filter((g) => g.ownerId === userId).map((g) => ({
      title: g.title, private: g.isPrivate, period: g.period === 'long' ? 'long-term' : 'monthly',
      ...(g.kind === 'steps'
        ? { steps: g.steps.map((s) => ({ title: s.title, doneIn: periods(goals.stepsDone, s.id) })) }
        : { target: g.target, progress: Object.fromEntries(periods(Object.keys(goals.counts), g.id).map((p) => [p, goals.counts[`${g.id} ${p}`]])) }),
    })),
  }
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Hands a file to the person. Apps on the iPhone home screen can't download, so those open the share sheet. */
export async function saveFile(name: string, text: string) {
  const file = new File([text], name, { type: 'application/json' })
  const onIphoneHomeScreen = (navigator as { standalone?: boolean }).standalone === true
  if (onIphoneHomeScreen && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return // they closed the share sheet
    }
  }
  const url = URL.createObjectURL(file)
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
