import type { ReactNode } from 'react'

export const Notice = ({ children, onRetry, bad }: { children: ReactNode; onRetry?: () => void; bad?: boolean }) => (
  <div role={bad ? 'alert' : 'status'} className={`border-l-2 py-1 pl-3 ${bad ? 'border-pop' : 'border-powder'}`}>
    <p>{children}</p>
    {onRetry && <button className="link mt-1" onClick={onRetry}>Try again</button>}
  </div>
)
export const Busy = ({ children }: { children: ReactNode }) => (
  <div role="status"><div className="busy-bar mb-2" /><p className="text-dim">{children}</p></div>
)
export const Palette = ({ colours, label }: { colours: string[]; label?: string }) => (
  <div className="flex items-center gap-3">
    {label && <span className="w-20 shrink-0 text-dim">{label}</span>}
    <div className="flex h-4 flex-1 overflow-hidden rounded-sm" role="img" aria-label={`${label ?? 'Main'} colours: ${colours.join(', ')}`}>
      {colours.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
    </div>
  </div>
)
export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-t border-line py-4 first:border-0 first:pt-0"><h3 className="mb-2 font-semibold">{title}</h3>{children}</section>
)
