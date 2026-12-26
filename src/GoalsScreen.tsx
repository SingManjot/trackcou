import { useState } from 'react'
import { GoalForm } from './GoalForm'
import { countOf, progress, stepDone, type Goal, type Period } from './goals'
import { LoadProblem, ViewOnly, type ScreenProps } from './Home'
import { format } from './tasks'
import { Tick } from './Tick'
import type { useGoals } from './useGoals'

export function Goals({ now, person, mine, partnerName, state }: ScreenProps & { state: ReturnType<typeof useGoals> }) {
  const { data } = state
  const [editing, setEditing] = useState<{ goal: Goal | null; period: Period } | null>(null)
  const month = format(now, { month: 'long' })
  const sections: [Period, string, string][] = [
    ['monthly', month, mine ? 'Nothing set for this month yet.' : `${partnerName} has no shared goals this month.`],
    ['long', 'Long term', mine ? 'No long-term goals yet.' : `${partnerName} has no shared long-term goals.`],
  ]

  const card = (g: Goal) => {
    const part = progress(data!, g, now)
    const notes = [...(g.isPrivate ? ['Private'] : []), ...(part >= 1 && g.kind !== 'check' ? ['Done'] : [])]
    const edit = mine && <button className="quiet" aria-label={`Edit ${g.title}`} onClick={() => setEditing({ goal: g, period: g.period })}>Edit</button>
    if (g.kind === 'check')
      return <li key={g.id}><Tick title={g.title} notes={notes} done={part >= 1} toggle={mine ? () => state.setChecked(g, now, part < 1) : undefined} />{edit}</li>
    const count = countOf(data!, g, now)
    const bar = <div className="bar" role="img" aria-label={`${Math.round(part * 100)}% done`}><i style={{ width: `${part * 100}%` }} /></div>
    return (
      <li key={g.id} className="goal">
        <div className="split"><h3>{g.title}{notes.map((n) => <small key={n}>{n}</small>)}</h3>{edit}</div>
        {g.kind === 'count' ? (
          <div className="split">
            {bar}
            <div className="counter">
              {mine && <button aria-label={`One less for ${g.title}`} disabled={count < 1} onClick={() => state.bump(g, now, -1)}>−</button>}
              <b>{count}/{g.target}</b>
              {mine && <button aria-label={`One more for ${g.title}`} onClick={() => state.bump(g, now, 1)}>+</button>}
            </div>
          </div>
        ) : (
          <>
            {bar}
            <ul className="steps">
              {g.steps.map((s) => {
                const done = stepDone(data!, g, s, now)
                return <li key={s.id}><Tick title={s.title} done={done} toggle={mine ? () => state.setStep(g, s, now, !done) : undefined} /></li>
              })}
            </ul>
          </>
        )}
      </li>
    )
  }

  return (
    <>
      <div className="field"><div className="wide"><h1>{mine ? 'Your goals' : `${partnerName}'s goals`}</h1></div></div>
      <main className="wide">
        <LoadProblem state={state} />
        {!mine && <ViewOnly name={partnerName!} />}
        {!data ? !state.error && <p className="soft">Loading…</p> : (
          <div className="two">
            {sections.map(([period, heading, none]) => {
              const goals = data.goals.filter((g) => g.ownerId === person && g.period === period)
              return (
                <section key={period} aria-label={heading}>
                  <div className="split">
                    <h2>{heading}</h2>
                    {mine && <button className="main" onClick={() => setEditing({ goal: null, period })}>Add goal<span className="hidden"> for {period === 'monthly' ? month : 'the long term'}</span></button>}
                  </div>
                  {goals.length ? <ul>{goals.map(card)}</ul> : <p className="soft">{none}</p>}
                </section>
              )
            })}
          </div>
        )}
      </main>
      {editing && (
        <GoalForm goal={editing.goal} period={editing.period} partnerName={partnerName}
          close={() => setEditing(null)} saved={() => { setEditing(null); void state.reload() }} />
      )}
    </>
  )
}
