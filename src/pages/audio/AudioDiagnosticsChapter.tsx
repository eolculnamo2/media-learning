import { useState } from 'react'
import { scaleLinear } from 'd3'
import { Link } from 'react-router'
import { diagnoseAudio, faultCases } from '../../components/audio/audioDiagnosticModel'
import type { AudioFault } from '../../components/audio/audioDiagnosticModel'
import { diagnosticCases } from '../../components/audio/audioDiagnosticCases'
import { diagnosticFixtures } from '../../components/audio/audioDiagnosticFixtures'
import { DspPlot } from '../../components/audio/DspPlot'
import { formatDecimal } from '../../data/exactRational'
import { AudioSection } from './AudioSection'
import './DigitalSignalProcessingChapter.css'
import './AudioEngineeringLab.css'

const healthy = diagnoseAudio('healthy')

function observations(report: ReturnType<typeof diagnoseAudio>) {
  const gaps = report.packetSteps.flatMap((delta, index) => delta === 0n ? [] : [`#${report.units[index].ordinal} → #${report.units[index + 1].ordinal}: ${delta > 0n ? '+' : ''}${delta}`])
  return [
    ['Clock error at 10 s / 600 s', `${formatDecimal(report.clockShort)} ms / ${formatDecimal(report.clockLong)} ms`],
    ['Access unit ordinals', report.units.map(unit => unit.ordinal).join(', ')],
    ['Access unit step errors (media ticks)', gaps.join(' · ') || 'None'],
    ['Second fragment start / expected', `${report.fragmentTiming.start} / ${report.fragmentTiming.expectedStart} ticks (${report.fragmentTiming.timing})`],
    ['PCM bytes / signed code', `${Array.from(report.pcmBytes, byte => byte.toString(16).toUpperCase()).join(' ')} / ${report.pcmCode}`],
    ['Output slots 0 / 1', report.channelMarkers.join(' / ')],
    ['ADTS rate / 997 Hz test tone interpretation', `${report.signaledRate} Hz / ${formatDecimal(report.interpretedHz, 5)} Hz`],
    ['Device underrun / dropped frames', `${report.playback.totals.underrunFrames} / ${report.playback.totals.dropped}`],
    ['Decoded / presented / leading discard', `${report.decodedFrames} / ${report.trim.presented.end} / ${report.trim.frontDiscard} frames`],
  ]
}

const baseline = observations(healthy)
const diagnoses = Object.keys(faultCases).filter(key => key !== 'healthy') as Exclude<AudioFault, 'healthy'>[]

function FaultBench() {
  const [fault, setFault] = useState<AudioFault>('healthy')
  const [quiz, setQuiz] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const report = fault === 'healthy' ? healthy : diagnoseAudio(fault)
  const x = scaleLinear([0, 8192], [4, 384])
  const toPoints = (trace: typeof healthy) => trace.playback.callbacks.map(callback => ({ x: callback.number, y: Number(callback.beforeRead.writeCursor - callback.beforeRead.readCursor) }))
  const select = (next: AudioFault) => {
    setFault(next)
    setRevealed(false)
  }
  return (
    <div className="audio-engineering-lab" aria-label="Diagnostic fault bench">
      <div className="audio-engineering-controls">
        <label><input type="checkbox" name="diagnosticQuiz" checked={quiz} onChange={event => { setQuiz(event.target.checked); select(event.target.checked ? diagnoses[0] : 'healthy') }} /> Hide fault names for exercises</label>
        <label>{quiz ? 'Exercise' : 'Pipeline condition'}
          <select name="audioFault" value={fault} onChange={event => select(event.target.value as AudioFault)}>
            <option value="healthy">Healthy baseline</option>
            {diagnoses.map((id, index) => <option key={id} value={id}>{quiz ? `Exercise ${index + 1}` : faultCases[id][0]}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => { select('healthy'); setQuiz(false) }}>Reset baseline</button>
      </div>
      <figure className="audio-engineering-chart">
        <figcaption>Received access units · DTS and duration at 48,000 media ticks/s</figcaption>
        <svg viewBox="0 0 390 48" role="img" aria-label="Access unit spans. The table lists ordinals and timestamp errors.">
          {report.units.map(unit => <g key={unit.ordinal}>
            <rect x={x(Number(unit.start))} width={x(Number(unit.end)) - x(Number(unit.start)) - 2} y={5} height={25} rx={2} fill="var(--audio-encoded)" />
            <text x={x(Number(unit.start + 512n))} y={22} textAnchor="middle" className="audio-engineering-svg-text">{unit.ordinal}</text>
          </g>)}
          <text className="audio-engineering-svg-label" x={4} y={44}>0 ticks</text>
          <text className="audio-engineering-svg-label" x={384} y={44} textAnchor="end">8192 ticks</text>
        </svg>
      </figure>
      <DspPlot title="Device occupancy before each callback" xLabel="Callback number" yLabel="PCM frames" xDomain={[1, 18]} yDomain={[0, 960]} series={[
        { label: 'Healthy', kind: 'secondary', points: toPoints(healthy) },
        { label: 'Selected condition', kind: 'output', points: toPoints(report) },
      ]} />
      <div className="audio-engineering-scroll" tabIndex={0} role="region" aria-label="Diagnostic evidence comparison">
        <table className="audio-engineering-table"><thead><tr><th scope="col">Observation</th><th scope="col">Healthy</th><th scope="col">Selected condition</th></tr></thead>
          <tbody>{observations(report).map(([label, value], index) => <tr key={label} data-changed={value !== baseline[index][1]}>
            <th scope="row">{label}</th><td>{baseline[index][1]}</td><td>{value}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {fault !== 'healthy' && <p>Before revealing the cause, identify the first changed boundary and say which observation rules out another cause.</p>}
      {fault !== 'healthy' && <button type="button" aria-expanded={revealed} aria-controls="diagnostic-answer" onClick={() => setRevealed(!revealed)}>{revealed ? 'Hide cause and mitigation' : 'Reveal cause and mitigation'}</button>}
      <p id="diagnostic-answer" hidden={!revealed}><strong>{faultCases[fault][0]}.</strong> {faultCases[fault][1]}</p>
    </div>
  )
}

function FixtureEvidence() {
  const [fixture, setFixture] = useState<keyof typeof diagnosticFixtures>('adts')
  const tape = diagnosticFixtures[fixture]
  return (
    <div className="audio-engineering-lab" aria-label="Command-backed diagnostic examples">
      <label>Fixture <select name="diagnosticFixture" value={fixture} onChange={event => setFixture(event.target.value as keyof typeof diagnosticFixtures)}>
        {Object.entries(diagnosticFixtures).map(([id, evidence]) => <option key={id} value={id}>{evidence.title}</option>)}
      </select></label>
      <p>Recorded ffprobe n9.1 output{fixture === 'fragments' && ' (boundary excerpt)'}.</p>
      <pre tabIndex={0} aria-label="Reproduction command"><code>{tape.command}</code></pre>
      <pre tabIndex={0} aria-label="Recorded output"><code>{tape.output}</code></pre>
      <p>{tape.interpretation}</p>
      <p><a href="https://github.com/FFmpeg/FFmpeg/blob/n9.1/doc/ffprobe.texi">FFmpeg n9.1 ffprobe options and writers</a></p>
    </div>
  )
}

export default function AudioDiagnosticsChapter() {
  return (
    <>
      <AudioSection id="audio-fault-isolation" title="Find the first boundary whose evidence disagrees">
        <p>Record the input and output of a suspect stage with their units. For PCM, keep frame counts, channel roles, measured values and the format used to interpret bytes. For packets, log sequence, size and timestamps with their time base. For playback, log accepted writes and callback requests in one monotonic clock.</p>
        <p>A 48 kHz AAC-LC access unit representing 1024 frames spans 21⅓ ms. A missing payload can leave that entire interval empty. A wrong fragment start can produce the same gap while every byte is present. Compare ordinal counts and adjacent decode spans before changing the timeline.</p>
        <p><Link to="/audio/audio-processing-pipelines#audio-processing-explorer">Inspect stage boundaries</Link> · <Link to="/audio/audio-decoding-and-playback#device-ring-buffer">Trace device deadlines</Link></p>
      </AudioSection>
      <AudioSection id="audio-fault-bench" title="Inject a fault and inspect the evidence">
        <p>The modeled path uses a 48 kHz stereo PCM marker, eight fixed AAC-LC units in two fragments, a separate 7000-frame trim calculation and a finite device queue run. No payload is encoded or played. Packet, clock, trim and queue evidence use their own specified observation windows.</p>
        <FaultBench />
      </AudioSection>
      <AudioSection id="audio-troubleshooting-cases" title="Troubleshooting encyclopedia">
        <div className="audio-engineering-cases">
          {diagnosticCases.map(item => <details key={item.id}>
            <summary>{item.title}</summary>
            <dl>
              <dt>Symptom</dt><dd>{item.symptom}</dd>
              <dt>Likely causes</dt><dd>{item.causes}</dd>
              <dt>Discriminating evidence</dt><dd>{item.evidence}</dd>
              <dt>Diagnostic command</dt><dd><pre tabIndex={0}><code>{item.command}</code></pre></dd>
              <dt>Fix and tradeoffs</dt><dd>{item.fix}</dd>
            </dl>
            <p><a href={item.source[1]}>{item.source[0]}</a></p>
          </details>)}
        </div>
      </AudioSection>
      <AudioSection id="audio-diagnostic-fixtures" title="Verify the diagnosis with recorded packet evidence">
        <FixtureEvidence />
      </AudioSection>
    </>
  )
}
