import { useState } from 'react'
import { IPC_API_KEY, type IpcApi } from '@svoy/shared'

declare global {
  interface Window {
    [IPC_API_KEY]: IpcApi
  }
}

const api = window[IPC_API_KEY]

function App(): React.ReactElement {
  const [status, setStatus] = useState<string>('')

  const checkPing = async (): Promise<void> => {
    const res = await api.ping({ nonce: Date.now() })
    setStatus(`IPC OK: ${res.pong} (${res.ts})`)
  }

  return (
    <div style={{ fontFamily: 'system-ui', padding: 24, color: '#ddd' }}>
      <h1>Свой Codex</h1>
      <p>Скелет Electron + electron-vite + React. Этап 0.</p>
      <button onClick={checkPing}>Проверить IPC (ping)</button>
      {status && <p>{status}</p>}
    </div>
  )
}

export default App
