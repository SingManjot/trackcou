import { useCallback, useState } from 'react'
import * as api from './api'
import { FormDialog } from './FormDialog'
import { progress, type GoalsData, type Period } from './goals'
import { LoadProblem } from './Home'
import { DAY_GOAL, daysOf, hit, pastWeeks, score, streak, WEEK_GOAL, wins, type Week } from './race'
import { mondayOf } from './stats'
import { addDays, format, toDate, type TodayData } from './tasks'
import { Tug } from './Tug'
import { useSynced } from './useSynced'

type Pair = [string, string]
const show = (percent: number | null) => (percent === null ? '–' : `${percent}%`)
const dayMonth = (day: string) => format(day, { day: 'numeric', month: 'long' })

/** Reads far enough back for the past weeks, and further only while the streak is still going. */
async function load(people: Pair, now: string) {
  const couple = api.getCouple()
  couple.catch(() => {}) // reported below, unless the tasks fail first
  for (let weeks = 12; ; weeks *= 2) {
    const since = addDays(mondayOf(now), -7 * weeks)
    const data = await api.loadToday(since)
    const { days, longer } = streak(data, people, now, since)
    if (!longer) return { data, days, couple: await couple }
  }
}

/** The two of you side by side. You are always blue and on the left. changed is new whenever data may have changed. */
export function Dashboard({ userId, partnerId, names, now, goals, changed }: {
  userId: string; partnerId: string; names: Pair; now: string; goals: GoalsData | null; changed: unknown
}) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new function makes useSynced load again
  const state = useSynced(useCallback(() => load([userId, partnerId], now), [userId, partnerId, now, changed]))
  const [editing, setEditing] = useState(false)
  const people: Pair = [userId, partnerId]
  if (!state.data) return <main className="wide"><LoadProblem state={state} />{!state.error && <p className="soft">Loading…</p>}</main>

  const { data, days, couple } = state.data
  const monday = mondayOf(now), week = daysOf(monday)
  const mine = score(data, [userId], week, now), theirs = score(data, [partnerId], week, now)
  const gap = (mine ?? 0) - (theirs ?? 0)
  const joint = score(data, people, week, now) ?? 0
  const earned = (score(data, people, daysOf(addDays(monday, -7)), now) ?? 0) >= WEEK_GOAL
  const past = pastWeeks(data, people, now)

  return (
    <>
      <div className="wide race-title"><h1>{gap > 0 ? "You're winning this week" : gap < 0 ? `${names[1]} is winning this week` : "You're level this week"}</h1></div>
      <div className="tug race">
        <div className="wide split">
          {[mine, theirs].map((s, i) => <div key={i}><h2>{names[i]}</h2><p className="big">{show(s)}</p></div>)}
        </div>
        <Tug shift={Math.max(-70, Math.min(70, -gap * 4))} />
      </div>
      <div className="joint">
        <section className="wide" aria-label="Shared reward">
          <div className="split"><h2>{couple.reward}</h2><button className="quiet" aria-label="Change reward" onClick={() => setEditing(true)}>Change</button></div>
          <div className="bar" role="img" aria-label={`${joint}% together, target ${WEEK_GOAL}%`}><i style={{ width: `${Math.min(100, (joint / WEEK_GOAL) * 100)}%` }} /></div>
          <p>{joint >= WEEK_GOAL ? 'On track. Keep it up until Sunday.' : `${joint}% done together. Reach ${WEEK_GOAL}% by Sunday to earn it.`}{earned && <strong> You earned last week's!</strong>}</p>
        </section>
      </div>
      <main className="wide">
        <LoadProblem state={state} />
        <Days data={data} people={people} names={names} week={week} now={now} />
        <Weeks weeks={past} names={names} />
        <Streak data={data} people={people} days={days} now={now} />
        <More weeks={past} names={names} people={people} goals={goals} now={now} />
      </main>
      {editing && (
        <RewardForm reward={couple.reward} close={() => setEditing(false)} save={(reward) => {
          setEditing(false)
          state.change((d) => ({ ...d, couple: { ...d.couple, reward } }), () => api.saveReward(couple.id, reward))
        }} />
      )}
    </>
  )
}

const Key = ({ names }: { names: Pair }) => <p className="key"><span className="p0">{names[0]}</span><span className="p1">{names[1]}</span></p>
const both = (names: Pair, value: (i: 0 | 1) => string) => `${names[0]} ${value(0)}, ${names[1]} ${value(1)}`

function Days({ data, people, names, week, now }: { data: TodayData; people: Pair; names: Pair; week: string[]; now: string }) {
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked && week.includes(picked) ? picked : now
  const at = (i: 0 | 1, d: string) => score(data, [people[i]], [d], now)
  const say = (d: string) => both(names, (i) => (data.rest.has(`${people[i]} ${d}`) ? 'rest day' : show(at(i, d))))
  return (
    <section>
      <div className="split"><h2>Day by day</h2><Key names={names} /></div>
      <div className="chart">
        <div className="axis" aria-hidden="true"><span style={{ top: 0 }}>100</span><span style={{ top: '50%' }}>50</span></div>
        {week.map((d) => (
          <button key={d} className="col" disabled={d > now} aria-pressed={d === day} onClick={() => setPicked(d)}
            aria-label={`${format(d, { weekday: 'long' })}${d > now ? ', upcoming' : `: ${say(d)}`}`}>
            <span className="plot"><i className="p0" style={{ height: `${at(0, d) ?? 0}%` }} /><i className="p1" style={{ height: `${at(1, d) ?? 0}%` }} /></span>
            {format(d, { weekday: 'short' })}
          </button>
        ))}
      </div>
      <p className="soft" aria-live="polite">{format(day, { weekday: 'long' })}{day === now && ' so far'}: {say(day)}</p>
    </section>
  )
}

function Weeks({ weeks, names }: { weeks: Week[]; names: Pair }) {
  const [picked, setPicked] = useState<string | null>(null)
  if (weeks.length < 2)
    return <section className="other"><h2>Past weeks</h2><p className="soft">A line for each of you starts here once you've finished two weeks together.</p></section>
  const week = weeks.find((w) => w.monday === picked) ?? weeks.at(-1)!
  const won = wins(weeks), most = Math.max(...won)
  const values = weeks.flatMap((w) => w.scores).filter((s) => s !== null)
  const low = Math.max(0, Math.min(50, Math.floor(Math.min(...values) / 10) * 10 - 10))
  const x = (i: number) => ((i + 0.5) / weeks.length) * 100
  const y = (v: number) => 5 + ((100 - v) / (100 - low)) * 90
  const lines = [100, Math.round((100 + low) / 2), low]
  const path = (who: 0 | 1) => weeks.map((w, i) => {
    const s = w.scores[who]
    return s === null ? '' : `${i && weeks[i - 1]!.scores[who] !== null ? 'L' : 'M'}${x(i)} ${y(s)}`
  }).join('')
  const say = (w: Week) => `Week of ${dayMonth(w.monday)}: ${both(names, (i) => show(w.scores[i]))}`
  return (
    <section className="other">
      <div className="split"><h2>{won[0] === won[1] ? 'Past weeks are tied' : `${won[0] > won[1] ? 'You' : names[1]} won ${most} of the last ${weeks.length} weeks`}</h2><Key names={names} /></div>
      <div className="chart weeks" style={{ gridTemplateColumns: `30px repeat(${weeks.length}, minmax(0, 1fr))` }}>
        <div className="axis" aria-hidden="true">{lines.map((v) => <span key={v} style={{ top: `${y(v)}%` }}>{v}</span>)}</div>
        <div className="lines" aria-hidden="true">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            {lines.map((v) => <path key={v} d={`M0 ${y(v)}H100`} className="rule" />)}
            {([0, 1] as const).map((who) => <path key={who} className={`p${who}`} d={path(who)} />)}
          </svg>
          {weeks.flatMap((w, i) => ([0, 1] as const).map((who) => {
            const s = w.scores[who]
            return s !== null && <i key={`${i} ${who}`} className={`p${who}${s > (w.scores[1 - who] ?? -1) ? ' won' : ''}`} style={{ left: `${x(i)}%`, top: `${y(s)}%` }} />
          }))}
        </div>
        <span />
        {weeks.map((w) => (
          <button key={w.monday} className="col" aria-pressed={w === week} aria-label={say(w)} onClick={() => setPicked(w.monday)}>
            <b>{toDate(w.monday).getDate()}</b>{format(w.monday, { month: 'short' })}
          </button>
        ))}
      </div>
      <p className="soft" aria-live="polite">{say(week)}</p>
    </section>
  )
}

function Streak({ data, people, days, now }: { data: TodayData; people: Pair; days: number; now: string }) {
  return (
    <section className="other">
      <h2>{days ? `${days} ${days === 1 ? 'day' : 'days'} strong together` : 'Start a streak together'}</h2>
      <div className="chain" role="img" aria-label={`The last 14 days. Each half fills when that person did at least ${DAY_GOAL}% of their tasks.`}>
        {Array.from({ length: 14 }, (_, i) => addDays(now, i - 13)).map((d) => (
          <span key={d} title={format(d, { weekday: 'short', day: 'numeric', month: 'short' })}>
            {people.map((p, i) => <i key={p} className={`p${i}${hit(data, p, d, now) ? ' on' : ''}`} />)}
          </span>
        ))}
      </div>
      <p className="soft">The last two weeks. Your half fills when you finish {DAY_GOAL}% of the day. Rest days don't break the streak.</p>
    </section>
  )
}

function More({ weeks, names, people, goals, now }: { weeks: Week[]; names: Pair; people: Pair; goals: GoalsData | null; now: string }) {
  const average = (person: string, period: Period) => {
    const list = goals?.goals.filter((g) => g.ownerId === person && g.period === period && !g.isPrivate) ?? []
    return list.length ? Math.round((list.reduce((sum, g) => sum + progress(goals!, g, now), 0) / list.length) * 100) : null
  }
  return (
    <details>
      <summary>More stats</summary>
      <div className="two">
        {([['monthly', 'Monthly goals'], ['long', 'Long-term goals']] as const).map(([period, heading]) => (
          <section key={period}>
            <h3>{heading}</h3>
            {people.map((p, i) => {
              const part = average(p, period)
              return (
                <div key={p} className={`p${i}`}>
                  <div className="split"><span>{names[i]}</span><b>{show(part)}</b></div>
                  <div className="bar" aria-hidden="true"><i style={{ width: `${part ?? 0}%` }} /></div>
                </div>
              )
            })}
          </section>
        ))}
      </div>
      {weeks.length > 0 && (
        <table>
          <thead><tr><th scope="col">Week of</th><th scope="col">{names[0]}</th><th scope="col">{names[1]}</th></tr></thead>
          <tbody>{[...weeks].reverse().map((w) => <tr key={w.monday}><td>{format(w.monday, { day: 'numeric', month: 'short' })}</td><td>{show(w.scores[0])}</td><td>{show(w.scores[1])}</td></tr>)}</tbody>
        </table>
      )}
    </details>
  )
}

function RewardForm({ reward, close, save }: { reward: string; close: () => void; save: (reward: string) => void }) {
  const [text, setText] = useState(reward)
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <FormDialog title="Shared reward" problem={problem} busy={false} close={close}
      submit={() => (text.trim() ? save(text.trim()) : setProblem('Give your reward a name.'))}>
      <label>
        What do you get for reaching {WEEK_GOAL}% together?
        <input name="reward" maxLength={60} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
    </FormDialog>
  )
}
