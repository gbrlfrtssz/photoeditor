import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Reels from './Reels'
import { Finished } from './open'
import './index.css'

createRoot(document.getElementById('root')!).render(<StrictMode>{import.meta.env.MODE === 'reels' ? <Reels /> : <App />}<Finished /></StrictMode>)
