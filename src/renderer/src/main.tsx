import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './styles.css'
import App from './App'
import QrApp from './qr/QrApp'

const qrTable = location.hash.match(/^#\/qr\/([A-Z]{1,2}\d{1,3})/)?.[1]

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      {qrTable ? <QrApp table={qrTable} /> : <App />}
    </MotionConfig>
  </StrictMode>
)
