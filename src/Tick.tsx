/** Something you can tick. Without toggle it is plain text, as for your partner's items. */
export function Tick({ title, notes = [], done, toggle }: { title: string; notes?: string[]; done: boolean; toggle?: () => void }) {
  const body = (
    <>
      <i><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg></i>
      <span>{title}{notes.map((n) => <small key={n}>{n}</small>)}</span>
    </>
  )
  return toggle
    ? <button className="tick" aria-pressed={done} onClick={toggle}>{body}</button>
    : <div className={done ? 'tick on' : 'tick'}>{body}<span className="hidden">{done ? 'done' : 'not done'}</span></div>
}
