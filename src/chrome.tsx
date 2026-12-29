import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

const PATHS = {
  undo: 'M7 4 3.5 7.5 7 11M4 7.5h7a4.5 4.5 0 0 1 0 9H7', redo: 'M13 4l3.5 3.5L13 11M16 7.5H9a4.5 4.5 0 0 0 0 9h4',
  left: 'M3 4h14v12H3zM8 4v12M4.8 7h1.4M4.8 9.5h1.4', right: 'M3 4h14v12H3zM12 4v12M13.8 7h1.4M13.8 9.5h1.4', below: 'M3 4h14v12H3zM3 11h14M6 13.5h8',
  turn: 'M7 8h9v8H7zM4 11V8a4 4 0 0 1 4-4h3M9 2l2.200 2L9 6', flip: 'M10 3v14M7.500 6 3 14h4.500zM12.500 6 17 14h-4.500z', keep: 'M6 3.500h8v13l-4-3-4 3zM10 6v4M8 8h4', saved: 'm4.500 10.500 3.500 3.500 7.500-8',
  plus: 'M10 4.5v11M4.5 10h11', minus: 'M4.5 10h11', focus: 'M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4', exit: 'M8 4v4H4M16 8h-4V4M12 16v-4h4M4 12h4v4',
  eye: 'M2.5 10S5.500 5 10 5s7.500 5 7.500 5-3 5-7.500 5-7.500-5-7.500-5zM10 7.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z',
  hand: 'M6.500 10V5.500a1.200 1.200 0 0 1 2.400 0V9 4.200a1.200 1.200 0 0 1 2.400 0V9 5a1.200 1.200 0 0 1 2.400 0v6c0 3-1.500 5.500-4.500 5.500-2.500 0-3.500-1.300-5.200-4.500-.6-1.300 1.200-2.200 2-1z',
  keys: 'M2.500 5.500h15v9h-15zM5 8.500h.5M8 8.500h.5M11 8.500h.5M14 8.500h.5M6.500 11.700h7', scope: 'M3 16V9l2.500-2 2 5 2.500-8 2.500 7 2-3L17 11v5z',
  split: 'M3 4h14v12H3zM10 2.500v15M8 8.500 6.300 10 8 11.500M12 8.500l1.700 1.500-1.700 1.500', side: 'M2.500 5h6.500v10H2.500zM11 5h6.500v10H11z', grid: 'M3 4h6v5H3zM11 4h6v5h-6zM3 11h6v5H3zM11 11h6v5h-6z', find: 'M9 4a5 5 0 1 0 0 10A5 5 0 0 0 9 4zM12.700 12.700 17 17M9 7v4M7 9h4', photo: 'M3 4.500h14v11H3zM3 13l4-4 3.500 3.500L13 10l4 3.500M13 7.500h.5', video: 'M3 5h9.500v10H3zM12.500 8.800 17 6.500v7l-4.500-2.300', motion: 'M3 6h6M2 10h5M3 14h6M11 5.500h6v9h-6z', play: 'M6 4l10 6-10 6z', pause: 'M7 4v12M13 4v12', sound: 'M3 8v4h3l4 3.500v-11L6 8zM13 7.500a3.500 3.500 0 0 1 0 5M15 5.500a6.500 6.500 0 0 1 0 9', mute: 'M3 8v4h3l4 3.500v-11L6 8zM13 8l4 4M17 8l-4 4', close: 'M5 5l10 10M15 5 5 15', bin: 'M4 6h12M8 6V4h4v2M5.500 6l.7 10.500h7.600L14.500 6M8.500 9v4.500M11.500 9v4.500',
}
/** Shown on the start screen. Raise it with every change that is published. */
export const VERSION = '1.5'
export type IconName = keyof typeof PATHS
export const Icon = ({ name }: { name: IconName }) => <svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
export const IconButton = ({ icon, label, keys, className = '', ...p }: { icon: IconName; label: string; keys?: string } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button aria-label={label} title={keys ? `${label} (${keys})` : label} className={`icon-btn ${className}`} {...p}><Icon name={icon} /></button>
)

/** The mark: a photo, and the red frame that comes after it. */
export const Logo = ({ size = 26 }: { size?: number }) => <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden><path d="M3 5h19v14H3z" fill="currentColor" /><path d="M11.500 13.500h16v12h-16z" fill="none" stroke="var(--color-pop)" strokeWidth="3" /></svg>
export type Space = 'photo' | 'motion' | 'video'
/** Motion, and photos moving in 3D inside a reel, are hidden for now, with all the code kept. To bring it back, make this true, or build with VITE_MOTION=on. */
export const MOTION = import.meta.env.VITE_MOTION === 'on'
/** The three workspaces. Every screen has them in the same place. */
export const Spaces = ({ now, onGo }: { now: Space; onGo: (s: Space) => void }) => (
  <nav aria-label="Workspace" className="spaces">{([['photo', 'Photo'], ['motion', 'Motion'], ['video', 'Video']] as const).filter(([v]) => MOTION || v !== 'motion').map(([v, n]) => <button key={v} aria-current={now === v ? 'page' : undefined} onClick={() => onGo(v)}>{n}</button>)}</nav>
)
export const Head = ({ left, spaces, children }: { left: ReactNode; spaces: ReactNode; children: ReactNode }) => <header className="head"><div>{left}</div>{spaces}<div>{children}</div></header>
/** The row under every workspace: a button at each end and the tools between them. */
export const Tabs = <T extends string>({ label, tabs, now, onGo, start, end }: { label: string; tabs: [T, string][]; now: T; onGo: (t: T) => void; start: ReactNode; end: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { const b = box.current!, on = b.querySelector<HTMLElement>('[aria-selected=true]'); if (on) b.scrollLeft = on.offsetLeft - b.offsetLeft - 60 }, [now])
  return <div className="tabs">{start}<div ref={box} role="tablist" aria-label={label}>{tabs.map(([t, n]) => <button key={t} role="tab" aria-selected={t === now} onClick={() => onGo(t)}>{n}</button>)}</div>{end}</div>
}
/** Details beside the picture. On a phone they slide up over the lower half. */
export const Side = ({ label, on, onClose, children }: { label: string; on: boolean; onClose: () => void; children: ReactNode }) => (
  <aside className="side" aria-label={label} inert={!on}><div className="in"><button className="icon-btn shut" aria-label="Close details" onClick={onClose}><Icon name="close" /></button>{children}</div></aside>
)

const REEL: [string, string][] = [['Space', 'Play or pause'], ['← and →', 'Previous and next shot'], ['T', 'Add text here'], ['Delete', 'Remove the chosen shot or text'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['?', 'This list']]
const CLIP: [string, string][] = [['Space', 'Play or pause'], ['← and →', 'One second back or forward'], [', and .', 'One frame back or forward'], ['B (hold)', 'See the original'], ['1 2 3 4', 'Before and after, original, edited, side by side'], ['J and K', 'Previous and next look'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['F', 'Only the video'], [']', 'Show or hide the details'], ['Double-click', 'Reset a slider, ring or wheel'], ['?', 'This list']]
const KEYS: [string, string][] = [['B (hold)', 'See the original'], ['1 2 3 4', 'Before and after, original, edited, side by side'], ['J and K', 'Previous and next look'], ['← and →', 'Previous and next photo'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'],
  ['+ and −', 'Zoom, or use the mouse wheel'], ['0', 'Fit the photo'], ['H', 'Hand, to move a zoomed photo'], ['F', 'Only the photo'], [']', 'Show or hide the details'], ['Double-click', 'Reset a slider, ring or wheel'], ['?', 'This list']]
export function Shortcuts({ reel, clip, onClose }: { reel: boolean; clip?: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()} aria-label="Keyboard shortcuts" className="w-[min(92vw,420px)] rounded-2xl bg-raised p-0 text-ink backdrop:bg-black/60">
      <div className="px-7 py-6">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[26px] font-medium">Keyboard shortcuts</h2><IconButton icon="close" label="Close shortcuts" onClick={onClose} /></div>
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-5 gap-y-2">{(clip ? CLIP : reel ? REEL : KEYS).map(([k, d]) => <div key={k} className="contents"><dt className="text-powder">{k}</dt><dd>{d}</dd></div>)}</dl>
      </div>
    </dialog>
  )
}

export function Segments<T extends string>({ label, value, options, onChange, className = '' }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; className?: string }) {
  return <div role="group" aria-label={label} className={`seg ${className}`}>{options.map(([v, n]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{n}</button>)}</div>
}
