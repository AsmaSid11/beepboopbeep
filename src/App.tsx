import { Mic, Volume2 } from 'lucide-react'
import { useState } from 'react'
import { ReceivePanel } from './ui/ReceivePanel'
import { SendPanel } from './ui/SendPanel'

const TABS = [
  { id: 'send', label: 'Send', Icon: Volume2 },
  { id: 'receive', label: 'Receive', Icon: Mic },
] as const

export function App() {
  const [text, setText] = useState('hello')
  const [tab, setTab] = useState<'send' | 'receive'>('send')
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <h1 aria-label="beepboopbeep" className="flex text-3xl font-extrabold tracking-tight">
        <span aria-hidden="true">beep</span>
        <span aria-hidden="true" className="translate-y-1.5 text-lavender">boop</span>
        <span aria-hidden="true" className="-translate-y-0.5 text-lime">beep</span>
      </h1>
      <nav aria-label="Mode" className="grid grid-cols-2 gap-1 rounded-2xl bg-ash p-1">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            aria-pressed={tab === id}
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl font-bold text-lavender aria-pressed:bg-paper aria-pressed:text-coal"
            onClick={() => setTab(id)}
          >
            <Icon aria-hidden="true" size={18} />
            {label}
          </button>
        ))}
      </nav>
      {/* Both stay mounted to keep their state. The hidden one stops using audio. */}
      <SendPanel visible={tab === 'send'} text={text} onTextChange={setText} />
      <ReceivePanel visible={tab === 'receive'} expectedText={text} />
    </main>
  )
}
