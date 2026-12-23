import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

const PATHS = {
  undo: 'M7 4 3.5 7.5 7 11M4 7.5h7a4.5 4.5 0 0 1 0 9H7', redo: 'M13 4l3.5 3.5L13 11M16 7.5H9a4.5 4.5 0 0 0 0 9h4',
  left: 'M3 4h14v12H3zM8 4v12M4.8 7h1.4M4.8 9.5h1.4', right: 'M3 4h14v12H3zM12 4v12M13.8 7h1.4M13.8 9.5h1.4', below: 'M3 4h14v12H3zM3 11h14M6 13.5h8',
  plus: 'M10 4.5v11M4.5 10h11', minus: 'M4.5 10h11', focus: 'M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4', exit: 'M8 4v4H4M16 8h-4V4M12 16v-4h4M4 12h4v4',
  eye: 'M2.5 10S5.500 5 10 5s7.500 5 7.500 5-3 5-7.500 5-7.500-5-7.500-5zM10 7.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z',
  hand: 'M6.500 10V5.500a1.200 1.200 0 0 1 2.400 0V9 4.200a1.200 1.200 0 0 1 2.400 0V9 5a1.200 1.200 0 0 1 2.400 0v6c0 3-1.500 5.500-4.500 5.500-2.500 0-3.500-1.300-5.200-4.500-.6-1.300 1.200-2.200 2-1z',
  keys: 'M2.500 5.500h15v9h-15zM5 8.500h.5M8 8.500h.5M11 8.500h.5M14 8.500h.5M6.500 11.700h7', scope: 'M3 16V9l2.500-2 2 5 2.500-8 2.500 7 2-3L17 11v5z',
  photo: 'M3 4.500h14v11H3zM3 13l4-4 3.500 3.500L13 10l4 3.500M13 7.500h.5', video: 'M3 5h9.500v10H3zM12.500 8.800 17 6.500v7l-4.500-2.300', motion: 'M3 6h6M2 10h5M3 14h6M11 5.500h6v9h-6z', close: 'M5 5l10 10M15 5 5 15',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name }: { name: IconName }) => <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
export const IconButton = ({ icon, label, keys, className = '', ...p }: { icon: IconName; label: string; keys?: string } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button aria-label={label} title={keys ? `${label} (${keys})` : label} className={`icon-btn ${className}`} {...p}><Icon name={icon} /></button>
)

/** The grease pencil box a photographer draws on a contact sheet around the frame to print. Sits on any 3:2 frame. */
export const Pencil = () => (
  <svg viewBox="0 0 150 100" className="pointer-events-none absolute -inset-1 z-10 overflow-visible" aria-hidden>
    <path className="pencil" pathLength={1} d="M6 5C38 1 104 6 146 3c4 27-1 62 1 93-42 4-98-2-143 2C0 70 6 34 3 1c9 3 17 3 25 2" fill="none" stroke="var(--color-pop)" strokeWidth="3.600" strokeLinecap="round" />
  </svg>
)

const REEL: [string, string][] = [['Space', 'Play or pause'], ['← and →', 'Previous and next shot'], ['T', 'Add text here'], ['Delete', 'Remove the chosen shot or text'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['?', 'This list']]
const KEYS: [string, string][] = [['B (hold)', 'See the original'], ['1 2 3 4', 'Before / After, Original, Edited, Side by side'], ['J and K', 'Previous and next look'], ['← and →', 'Previous and next photo'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'],
  ['+ and −', 'Zoom, or use the mouse wheel'], ['0', 'Fit the photo'], ['H', 'Hand, to move a zoomed photo'], ['F', 'Focus view'], ['[ and ]', 'Hide the left or right panel'], ['Double-click', 'Reset a slider or wheel'], ['?', 'This list']]
export function Shortcuts({ reel, onClose }: { reel: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()} aria-label="Keyboard shortcuts" className="w-[min(92vw,420px)] rounded-lg border border-line bg-panel p-0 text-ink backdrop:bg-black/60">
      <div className="p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Keyboard shortcuts</h2><IconButton icon="close" label="Close shortcuts" onClick={onClose} /></div>
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-5 gap-y-2">{(reel ? REEL : KEYS).map(([k, d]) => <div key={k} className="contents"><dt className="text-powder">{k}</dt><dd>{d}</dd></div>)}</dl>
      </div>
    </dialog>
  )
}

export function Segments<T extends string>({ label, value, options, onChange, className = '' }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; className?: string }) {
  return <div role="group" aria-label={label} className={`flex ${className}`}>{options.map(([v, n]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)} className={`narrow rounded-[5px] px-1.5 py-1.5 whitespace-nowrap transition-colors sm:px-2.5 ${v === value ? 'bg-raised text-powder' : 'text-dim hover:text-ink'}`}>{n}</button>)}</div>
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="text-dim">{children}</p>
