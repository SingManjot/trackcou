import type { ReactNode } from 'react'
import { Tug } from './Tug'

/** The tug-of-war picture with a card of content under it. */
export function Poster({ children }: { children: ReactNode }) {
  return (
    <div className="poster">
      <div className="tug">
        <p className="brand">Trackcou</p>
        <Tug />
      </div>
      <main>{children}</main>
    </div>
  )
}
