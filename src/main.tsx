import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
// Single authoritative theme engine managed via App.tsx + src/utils/themeManager.ts + src/styles/neon-synthwave.css
import { registerPwaServiceWorker } from './utils/nativeBridge.ts'

registerPwaServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
