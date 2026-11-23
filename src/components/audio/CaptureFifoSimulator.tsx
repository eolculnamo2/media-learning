import { scaleLinear } from 'd3'
import { useEffect, useState } from 'react'
import { AudioTraceControls } from './AudioTraceControls'
import { captureFifoExamples, createCaptureFifo, finishCaptureFifo, pushCaptureBlock } from './captureFifo'
import type { CaptureSpan, EncoderSubmission, PartialFramePolicy } from './captureFifo'
import { formatDecimal, rational } from '../../data/exactRational'

const policyLabels: Record<PartialFramePolicy, string> = {
  pad: 'Pad with silence and record trim',
  short: 'Submit a short frame if supported',
  drop: 'Discard the remainder',
}
const captureRateHz = 48000n

function durationMs(frames: bigint) {
  return formatDecimal(rational(1000n * frames, captureRateHz), 3)
}

function unitRange(start: bigint, frames: bigint) {
  return `[${start}, ${start + frames})`
}

export function CaptureFifoSimulator() {
  const [example, setExample] = useState<keyof typeof captureFifoExamples>('fixed')
  const [frameSize, setFrameSize] = useState(1024)
  const [policy, setPolicy] = useState<PartialFramePolicy>('pad')
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [stepMs, setStepMs] = useState(800)
  const blocks = captureFifoExamples[example]
  const last = blocks.length + 1

  useEffect(() => {
    if (!playing || position >= last) return
    const next = position + 1
    const timer = window.setTimeout(() => {
      setPosition(next)
      if (next === last) setPlaying(false)
    }, stepMs)
    return () => window.clearTimeout(timer)
  }, [playing, position, last, stepMs])

  function seek(next: number) {
    setPlaying(false)
    setPosition(next)
  }

  let state = createCaptureFifo(BigInt(frameSize))
  const captureHistory: CaptureSpan[] = []
  const submissionHistory: EncoderSubmission[] = []
  let nextSubmissions: readonly EncoderSubmission[] = []
  let discarded: readonly CaptureSpan[] = []
  let carryIn = 0n
  for (const block of blocks.slice(0, position)) {
    carryIn = state.pendingFrames
    const step = pushCaptureBlock(state, block)
    state = step.after
    captureHistory.push(step.capture)
    submissionHistory.push(...step.submissions)
    nextSubmissions = step.submissions
  }
  if (position === last) {
    carryIn = state.pendingFrames
    const final = finishCaptureFifo(state, policy)
    state = final.after
    submissionHistory.push(...final.submissions)
    nextSubmissions = final.submissions
    discarded = final.discarded
  }
  const currentCapture = state.ended ? undefined : captureHistory.at(-1)
  const discardedFrames = discarded.reduce((total, span) => total + span.frames, 0n)
  const totalCapture = blocks.reduce<bigint>((total, frames) => total + frames, 0n)
  const size = BigInt(frameSize)
  const tailPadding = policy === 'pad' ? (size - totalCapture % size) % size : 0n
  const width = 650
  const x = scaleLinear().domain([0, Number(totalCapture + tailPadding)]).range([103, width - 23])
  const ticks = x.ticks(7)

  return (
    <div className="audio-lab audio-unit-lab audio-fifo">
      <div className="audio-lab-header audio-unit-controls">
        <label>Capture input
          <select value={example} onChange={(event) => {
            setExample(event.target.value as keyof typeof captureFifoExamples)
            seek(0)
          }}>
            <option value="fixed">Fixed · 5 × 256 frames</option>
            <option value="variable">Variable · 300, 500, 1,400, 100 frames</option>
          </select>
        </label>
        <label>Encoder input size
          <select value={frameSize} onChange={(event) => { setFrameSize(Number(event.target.value)); seek(0) }}>
            <option value={1024}>1,024 sample frames</option><option value={960}>960 sample frames</option><option value={480}>480 sample frames</option>
          </select>
        </label>
        <label>Final partial-frame policy
          <select value={policy} onChange={(event) => { setPolicy(event.target.value as PartialFramePolicy); seek(0) }}>
            {Object.entries(policyLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <AudioTraceControls position={position} count={last + 1} onSelect={seek} onReset={() => seek(0)} />
      <div className="audio-unit-playback">
        <button type="button" disabled={position === last} onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play steps'}</button>
        <label>Playback speed
          <select value={stepMs} onChange={(event) => setStepMs(Number(event.target.value))}>
            <option value={1600}>0.5×</option><option value={800}>1×</option><option value={400}>2×</option>
          </select>
        </label>
      </div>
      <div className="audio-unit-scroll" tabIndex={0} aria-label="Capture and encoder timeline" role="region">
        <svg className="audio-unit-chart" width={width} height={168} aria-hidden="true">
          <defs>
            <pattern id="audio-fifo-silence" width="7" height="7" patternUnits="userSpaceOnUse">
              <path d="M-1,1 L1,-1 M0,7 L7,0 M6,8 L8,6" className="audio-memory-hatch" />
            </pattern>
          </defs>
          <text x={8} y={16}>Sample frame</text>
          {ticks.map((tick) => <g key={tick}>
            <text x={x(tick)} y={16} textAnchor="middle">{tick}</text>
            <line x1={x(tick)} x2={x(tick)} y1={23} y2={150} className="audio-gridline" />
          </g>)}
          <text x={8} y={49}>Capture block</text>
          <text x={8} y={92}>Encoder input</text>
          <text x={8} y={135}>FIFO carry</text>
          {captureHistory.map((span) => (
            <g key={String(span.block.index)} className="audio-fifo-capture" data-current={span === currentCapture}
              transform={`translate(${x(Number(span.startFrame))}, 31)`}>
              <rect width={x(Number(span.frames)) - x(0)} height={26} rx={2} />
              <text x={5} y={18}>{span.block.index.toString()}</text>
            </g>
          ))}
          {submissionHistory.map((entry) => {
            const actualWidth = x(Number(entry.actualFrames)) - x(0)
            return (
              <g key={String(entry.index)} className="audio-fifo-submission" data-current={nextSubmissions.includes(entry)}
                transform={`translate(${x(Number(entry.startFrame))}, 74)`}>
                <rect width={actualWidth} height={26} rx={2} />
                {entry.paddingFrames > 0n && <rect className="audio-fifo-padding" x={actualWidth}
                  width={x(Number(entry.paddingFrames)) - x(0)} height={26} fill="url(#audio-fifo-silence)" />}
                {actualWidth > 17 && <text x={5} y={18}>{entry.index.toString()}</text>}
              </g>
            )
          })}
          {state.pendingFrames > 0n && <rect className="audio-fifo-carry"
            x={x(Number(state.capturedFrames - state.pendingFrames))} y={117}
            width={x(Number(state.pendingFrames)) - x(0)} height={26} rx={2} />}
          {discardedFrames > 0n && <rect className="audio-fifo-drop"
            x={x(Number(state.capturedFrames - discardedFrames))} y={117}
            width={x(Number(discardedFrames)) - x(0)} height={26} rx={2} />}
        </svg>
      </div>
      <ul className="audio-legend">
        <li data-representation="pcm">Captured PCM / submissions</li><li className="audio-unit-legend-carry">Queued carry</li>
        <li className="audio-unit-legend-padding">Tail silence</li><li className="audio-unit-legend-drop">Discarded</li>
      </ul>
      <div className="audio-stage-readout" aria-live="polite">
        <p><strong>{state.ended ? 'End of stream' : currentCapture ? `Capture block ${currentCapture.block.index}` : 'Ready for capture'}</strong> · {
          currentCapture ? `+${currentCapture.frames} sample frames (${durationMs(currentCapture.frames)} ms at 48 kHz) · ` : ''
        }{state.capturedFrames.toString()} captured in total.</p>
        <dl className="audio-math">
          <div><dt>Carry before step</dt><dd>{carryIn.toString()} sample frames</dd></div>
          <div><dt>New encoder submissions</dt><dd>{nextSubmissions.length}</dd></div>
          <div><dt>Carry after step</dt><dd>{state.pendingFrames.toString()} sample frames</dd></div>
        </dl>
        {nextSubmissions.length > 0 && <ul className="audio-fifo-submissions">
          {nextSubmissions.map((entry) => <li key={String(entry.index)}>
            <strong>Submission {entry.index.toString()}</strong> · capture frames {unitRange(entry.startFrame, entry.actualFrames)} from {
              entry.sources.map((span) => `block ${span.block.index} offsets ${unitRange(span.blockOffset, span.frames)}`).join(' + ')
            }{entry.paddingFrames > 0n && ` · +${entry.paddingFrames} silent frames to mark for tail trim`}.
          </li>)}
        </ul>}
        {state.ended && <p>{discardedFrames > 0n && `Discarded ${discardedFrames} captured frames (${durationMs(discardedFrames)} ms). `}Send the encoder’s end-of-input signal now and drain all remaining encoded packets.</p>}
      </div>
    </div>
  )
}
