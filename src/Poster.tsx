import type { ReactNode } from 'react'

const Puller = () => (
  <>
    <g fill="none" stroke="currentColor" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round">
      <path d="M84 102L112 118L126 142M84 102L92 124L96 142" />
      <path d="M84 100L62 62" strokeWidth="24" />
      <path d="M64 60L92 76L122 74" strokeWidth="11" />
    </g>
    <circle cx="50" cy="32" r="17" fill="currentColor" />
  </>
)

/** The tug-of-war picture with a card of content under it. */
export function Poster({ children }: { children: ReactNode }) {
  return (
    <div className="poster">
      <div className="tug">
        <p className="brand">Trackcou</p>
        <svg viewBox="0 0 560 152" aria-hidden="true">
          <path d="M-1500 145H280V160H-1500Z" fill="#1d3399" />
          <path d="M280 145H2060V160H280Z" fill="#d95631" />
          <path d="M112 74H448" stroke="#f7dfa6" strokeWidth="8" strokeLinecap="round" />
          <path d="M274 70h12v32l-6-7-6 7z" fill="#fff" />
          <g color="#dfe6ff"><Puller /></g>
          <g color="#3b1420" transform="translate(560) scale(-1 1)"><Puller /></g>
        </svg>
      </div>
      <main>{children}</main>
    </div>
  )
}
