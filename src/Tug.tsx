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

/** Two people pulling a rope. A negative shift means the left one is winning. */
export function Tug({ shift }: { shift?: number }) {
  const inset = shift === undefined ? 0 : 45 // room for the winner to step back and stay in view
  return (
    <svg viewBox="0 0 560 152" aria-hidden="true">
      <path d="M-1500 145H280V160H-1500Z" fill="#1d3399" />
      <path d="M280 145H2060V160H280Z" fill="#d95631" />
      {shift !== undefined && <path d="M280 104V145" stroke="#fff" strokeWidth="4" strokeDasharray="6 6" />}
      <g className="pull" style={{ transform: `translateX(${shift ?? 0}px)` }}>
        <path d={`M${112 + inset} 74H${448 - inset}`} stroke="#f7dfa6" strokeWidth="8" strokeLinecap="round" />
        <path d="M274 70h12v32l-6-7-6 7z" fill="#fff" />
        <g color="#dfe6ff" transform={`translate(${inset})`}><Puller /></g>
        <g color="#3b1420" transform={`translate(${560 - inset}) scale(-1 1)`}><Puller /></g>
      </g>
    </svg>
  )
}
