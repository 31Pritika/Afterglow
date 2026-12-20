/** Honest marker that content came from the hand-written fallback, not the AI. */
export default function OfflineLabel() {
  return (
    <span
      data-testid="offline-host"
      title="The AI host couldn't be reached, so a hand-written experience is shown."
      className="inline-flex items-center gap-2 text-[0.78rem] text-fg-2"
    >
      <span aria-hidden className="h-px w-3 bg-fg-2" />
      Offline host, hand-written
    </span>
  )
}
