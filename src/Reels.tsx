import { useEffect, useState } from 'react'
import { IconButton, Shortcuts } from './chrome'
import MotionEditor from './motion/MotionEditor'
import type { Incoming, Job } from './motion/session'
import { PencilLayer } from './pencil'
import { GRAIN } from './recipeData'
import VideoEditor from './video/VideoEditor'

/** The reel workspace on its own, for trying new things before they go into the editor. Built with `vite build --mode reels`. */
export default function Reels() {
  const [job, setJob] = useState<Job | null>(null), [moving, setMoving] = useState(false), [incoming, setIncoming] = useState<Incoming | null>(null), [help, setHelp] = useState(false)
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === '?' && !(e.target as HTMLElement).closest?.('input,textarea,select')) setHelp(true) }; addEventListener('keydown', on); return () => removeEventListener('keydown', on) }, [])
  const none = async () => { throw new Error('No photo') }, keys = <IconButton icon="keys" label="Keyboard shortcuts" keys="?" className="wide" onClick={() => setHelp(true)} />
  return <div className="h-full">
    <VideoEditor spaces={<span className="block min-h-6 self-center text-center font-medium">{moving ? '' : 'Reels demo'}</span>} keysButton={keys} shots={[]} fileOf={none} shown={!moving} grain={GRAIN} openPhoto={null} incoming={incoming} onAnimate={(j) => { setJob(j); setMoving(true) }} />
    {job && <MotionEditor spaces={<button className="btn" onClick={() => setMoving(false)}>Back to the reel</button>} keysButton={keys} shots={[]} current="" fileOf={none} onAdd={() => {}} shown={moving} job={job} openPhoto={null} onReel={(file, shot) => { setIncoming({ file, shot }); setMoving(false) }} />}
    {help && <Shortcuts reel onClose={() => setHelp(false)} />}<PencilLayer />
  </div>
}
