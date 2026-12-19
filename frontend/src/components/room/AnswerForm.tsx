import { motion, useReducedMotion } from 'framer-motion'
import { useState, type ReactNode } from 'react'
import { EASE, EMBER_BUTTON } from './ui'

type Props = {
  id: string
  /** The question, shown as the textarea's label. */
  label: ReactNode
  note?: ReactNode
  placeholder: string
  max: number
  submitLabel?: string
  delay?: number
  onSubmit: (value: string) => Promise<void>
}

/** One private answer: a serif textarea with an ember underline, a counter and the send button. */
export default function AnswerForm({ id, label, note, placeholder, max, submitLabel = 'Hand it over', delay = 1.4, onSubmit }: Props) {
  const reduce = useReducedMotion()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = text.trim()

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!trimmed || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(trimmed)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <motion.form
      onSubmit={send}
      initial={{ opacity: 0, y: reduce ? 0 : 12 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 1, ease: EASE, delay: reduce ? 0 : delay } }}
      exit={{ opacity: 0, y: reduce ? 0 : -8, transition: { duration: 0.5 } }}
      className="mt-12"
    >
      <label htmlFor={id} className="block text-[1.02rem] leading-relaxed text-parchment">
        {label}
      </label>
      {note && <p className="mt-1 text-[0.8rem] text-parchment/45">{note}</p>}
      <div className="relative mt-6">
        <textarea
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, max))}
          placeholder={placeholder}
          rows={3}
          maxLength={max}
          className="block w-full resize-none bg-transparent pb-3 font-display text-[1.4rem] leading-snug text-parchment caret-ember outline-none placeholder:italic placeholder:text-parchment/25 sm:text-[1.6rem]"
        />
        <div className="relative h-px w-full bg-parchment/20">
          <motion.div
            className="absolute inset-0 origin-left bg-ember"
            animate={{ scaleX: trimmed ? 1 : 0 }}
            transition={{ duration: 0.9, ease: EASE }}
          />
        </div>
        <p className="mt-2 text-right text-[0.72rem] tabular-nums text-parchment/35">
          {text.length} / {max}
        </p>
      </div>
      <button type="submit" disabled={!trimmed || busy} className={`${EMBER_BUTTON} mt-6`}>
        {busy ? 'Sealing it…' : submitLabel}
        <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">→</span>
      </button>
      {error && (
        <p role="alert" className="mt-4 font-display text-lg italic text-ember-glow/85">
          {error}
        </p>
      )}
    </motion.form>
  )
}
