import { useState } from 'react'
import * as api from './api'
import { FormDialog } from './FormDialog'
import type { Goal, Kind, Period } from './goals'
import { useAction } from './useAction'

const KINDS: [Kind, string][] = [['check', 'Tick once'], ['count', 'Count up'], ['steps', 'Checklist']]
const MAX_STEPS = 30
let nextKey = 0
const blank = () => ({ key: ++nextKey, id: null as string | null, title: '' })

export function GoalForm({ goal, period, partnerName, close, saved }: {
  goal: Goal | null
  period: Period
  partnerName: string | null
  close: () => void
  saved: () => void
}) {
  const [title, setTitle] = useState(goal?.title ?? '')
  const [kind, setKind] = useState<Kind>(goal?.kind ?? 'check')
  const [target, setTarget] = useState(String(goal?.target ?? 4))
  const [steps, setSteps] = useState(() => goal?.steps.length ? goal.steps.map((s) => ({ ...blank(), ...s })) : [blank()])
  const [added, setAdded] = useState<number | null>(null)
  const [isPrivate, setPrivate] = useState(goal?.isPrivate ?? false)
  const [problem, setProblem] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  const addStep = () => {
    if (steps.length >= MAX_STEPS) return
    const step = blank()
    setSteps([...steps, step])
    setAdded(step.key)
  }
  const submit = () => {
    const number = Number(target)
    const filled = steps.filter((s) => s.title.trim()).map((s) => ({ id: s.id, title: s.title.trim() }))
    if (!title.trim()) return setProblem('Give it a name.')
    if (kind === 'count' && !(Number.isInteger(number) && number >= 1 && number <= 9999)) return setProblem('Pick a target between 1 and 9999.')
    if (kind === 'steps' && !filled.length) return setProblem('Add at least one step.')
    setProblem(null)
    void run(async () => {
      await api.saveGoal({ id: goal?.id ?? null, title: title.trim(), isPrivate, period, kind, target: kind === 'count' ? number : 1, steps: kind === 'steps' ? filled : [] })
      saved()
    })
  }
  return (
    <FormDialog title={`${goal ? 'Edit' : 'Add'} ${period === 'monthly' ? 'monthly' : 'long-term'} goal`} problem={problem ?? error} busy={busy}
      submit={submit} close={close} remove={goal ? () => void run(async () => { await api.removeGoal(goal.id); saved() }) : undefined}>
      <label>
        Name
        <input name="title" maxLength={80} autoComplete="off" autoFocus={!goal} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      {!goal && (
        <fieldset>
          <legend>How will you track it?</legend>
          <div className="seg">
            {KINDS.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="kind" checked={kind === value} onChange={() => setKind(value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {kind === 'count' && (
        <label>
          Target number
          <input name="target" inputMode="numeric" maxLength={4} autoComplete="off" value={target} onChange={(e) => setTarget(e.target.value)} />
        </label>
      )}
      {kind === 'steps' && (
        <fieldset className="step-list">
          <legend>Steps</legend>
          {steps.map((s, i) => (
            <div key={s.key}>
              <input aria-label={`Step ${i + 1}`} maxLength={80} autoComplete="off" autoFocus={s.key === added} value={s.title}
                onChange={(e) => setSteps(steps.map((x) => (x.key === s.key ? { ...x, title: e.target.value } : x)))}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (s.title.trim()) addStep() } }} />
              {steps.length > 1 && <button type="button" className="quiet" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps(steps.filter((x) => x.key !== s.key))}>Remove</button>}
            </div>
          ))}
          {steps.length < MAX_STEPS && <button type="button" onClick={addStep}>Add a step</button>}
        </fieldset>
      )}
      {period === 'monthly' && <p className="soft">Repeats every month, starting fresh each time.</p>}
      <label className="check">
        <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
        Private: {partnerName ?? 'a partner'} can't see it, and it isn't scored
      </label>
    </FormDialog>
  )
}
