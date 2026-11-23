export function AudioTraceControls({ position, count, onSelect, onReset }: {
  position: number
  count: number
  onSelect: (position: number) => void
  onReset: () => void
}) {
  return (
    <div className="audio-trace-controls" role="group" aria-label="Trace controls">
      <button type="button" disabled={position === 0} onClick={() => onSelect(position - 1)}>Previous stage</button>
      <button type="button" disabled={position === count - 1} onClick={() => onSelect(position + 1)}>Next stage</button>
      <button type="button" onClick={onReset}>Reset trace</button>
    </div>
  )
}
