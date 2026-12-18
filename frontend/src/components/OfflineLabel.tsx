/** Honest marker that content came from the hand-written fallback, not the AI. */
export default function OfflineLabel() {
  return (
    <span
      data-testid="offline-host"
      title="The AI host couldn't be reached, so a hand-written experience is shown."
      className="inline-flex items-center gap-2 rounded-full border border-parchment/15 px-2.5 py-0.5 text-[0.66rem] tracking-[0.18em] text-parchment/55"
    >
      <span className="h-1 w-1 rounded-full bg-parchment/50" />
      OFFLINE HOST
    </span>
  )
}
