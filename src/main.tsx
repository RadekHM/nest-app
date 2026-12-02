import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/nunito'
import './styles/theme.css'
import './styles/ui.css'
import App from './App.tsx'
import { catchShare } from './lib/share'

// Opened from another app's Share menu: on to Wishes with what was shared.
catchShare()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
