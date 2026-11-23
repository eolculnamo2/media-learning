import { useState } from 'react'
import { Link } from 'react-router'
import { audioFormulaIds, audioFormulaIndex, audioMathSlug } from '../../components/audio/audioFormulaIndex'
import type { AudioFormulaId } from '../../components/audio/audioFormulaIndex'
import { audioFormulas, readSegmentInputs } from '../../components/audio/audioFormulas'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { SegmentErrorPlot } from '../../components/audio/SegmentErrorPlot'
import { roundingPolicies } from '../../data/exactRational'
import { AudioSection } from './AudioSection'
import './AudioMathematicsChapter.css'

const storageWidths = [8, 16, 24, 32, 64]

function FormulaCalculator({ id }: { id: AudioFormulaId }) {
  const formula = audioFormulas[id]
  const initial = Object.fromEntries(formula.fields.map(({ id, initial }) => [id, initial]))
  const [values, setValues] = useState(initial)
  let readout: ReturnType<typeof formula.calculate> = []
  let problem: string | undefined
  try {
    readout = formula.calculate(values)
  } catch (error) {
    problem = error instanceof Error ? error.message : 'Enter valid calculator values'
  }

  return (
    <>
      <form className="audio-math-calculator" aria-labelledby={id} onSubmit={(event) => event.preventDefault()}
        onReset={(event) => { event.preventDefault(); setValues(initial) }}>
        <div className="audio-math-fields">
          {formula.fields.map((field) => {
            const update = (value: string) => setValues((current) => ({ ...current, [field.id]: value }))
            const options = field.kind === 'rounding' ? Object.entries(roundingPolicies)
              : field.kind === 'width' ? storageWidths.map((width) => [width, width]) : undefined
            return (
              <label key={field.id}>
                {field.label}
                {options ? (
                  <select value={values[field.id]} onChange={(event) => update(event.target.value)}>
                    {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                ) : (
                  <input type="text"
                    maxLength={field.kind === 'samples' ? 256 : 64} value={values[field.id]}
                    onChange={(event) => update(event.target.value)} />
                )}
              </label>
            )
          })}
        </div>
        <button type="reset">Reset example</button>
        <div role="status" aria-live="polite" aria-atomic="true" className="audio-math-result">
          {problem ? <p>{problem}</p> : (
            <dl>{readout.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}</dl>
          )}
        </div>
      </form>
      {id === 'segment-alignment' && !problem && <SegmentErrorPlot {...readSegmentInputs(values)} />}
    </>
  )
}

function FormulaEntry({ id }: { id: AudioFormulaId }) {
  const formula = audioFormulas[id]
  return (
    <section aria-labelledby={id} className="audio-formula-entry">
      <h3 id={id} tabIndex={-1}>{audioFormulaIndex[id].title}</h3>
      <p>{formula.purpose}</p>
      <p className="audio-math-equation"><code>{formula.equation}</code></p>
      <p>{formula.assumptions}{formula.source && <> <a href={formula.source.href}>{formula.source.label}</a></>}</p>
      <dl className="audio-math-notes">
        <div><dt>Worked example</dt><dd>{formula.example}</dd></div>
        <div><dt>Common mistake</dt><dd>{formula.mistake}</dd></div>
      </dl>
      <FormulaCalculator id={id} />
      <ul className="audio-math-related" aria-label="Related formulas">
        {formula.related.map((related) => <li key={related}><Link to={audioChapterHref(audioMathSlug, related)}>{audioFormulaIndex[related].title}</Link></li>)}
      </ul>
    </section>
  )
}

export default function AudioMathematicsChapter() {
  return (
    <div className="audio-math-chapter">
      <AudioSection id="exact-units" title="Choose units before rounding">
        <p>When an audio duration crosses a storage boundary or a new clock grid, which quantities must remain exact? Count time in sample frames or ticks, memory in bytes, and rates in quantities per second. A sample frame is one channel value per channel at one instant. With a fixed sample rate, adding channels changes the byte count and leaves the frame count and duration unchanged.</p>
        <p>Keep signed timestamps, sample counts, and byte offsets as integers. A time base is a positive ratio of seconds per tick. Convert through exact fractions until you need a whole destination tick. Choose floor for the last tick at or before an instant, ceiling for the first tick at or after it, and nearest when minimizing absolute time error. With nearest, ties away from zero turn −1.5 into −2, while ties to even turn −2.5 into −2.</p>
        <p>FFmpeg 9.0 documents nearest with ties away from zero for <code>av_rescale_q</code>. Its interfaces use bounded C integers and carry a missing-timestamp sentinel. This chapter uses arbitrary-precision integers and accepts signed numeric timestamps. <a href="https://ffmpeg.org/doxygen/9.0/group__lavu__math.html">FFmpeg 9.0 libavutil mathematics</a> · <Link to="/ffmpeg">FFmpeg reference</Link></p>
        <p>Duration and time inputs accept integers, decimal points, and fractions such as <code>1001/30000</code>. Use decimal strings for exact integers in JSON and a pair of strings for a rational. Calculator fractions are exact. Their decimals round to at most 12 places and use ≈ when the value changes. Signal levels use floating-point arithmetic.</p>
      </AudioSection>
      <AudioSection id="worked-example" title="One second of stereo PCM">
        <p>At 48 kHz in 16-bit stereo, the left and right values at each instant occupy two bytes each. Follow the units from duration to bytes and sustained bitrate.</p>
        <dl className="audio-math-worked">
          <div><dt>Sample frames</dt><dd>48,000 frames/s × 1 s = 48,000 frames</dd></div>
          <div><dt>Channel values</dt><dd>48,000 frames × 2 values/frame = 96,000 values</dd></div>
          <div><dt>Bytes per frame</dt><dd>2 values/frame × 2 bytes/value = 4 bytes/frame</dd></div>
          <div><dt>PCM payload</dt><dd>48,000 frames × 4 bytes/frame = 192,000 bytes</dd></div>
          <div><dt>PCM bitrate</dt><dd>48,000 frames/s × 4 bytes/frame × 8 bits/byte = 1,536,000 bit/s</dd></div>
        </dl>
        <p><Link to={audioChapterHref('digital-audio-and-pcm', 'sample-frames')}>Digital Audio and PCM</Link></p>
      </AudioSection>
      <AudioSection id="formulas" title="Formula reference and calculators">
        <ul className="audio-math-index">
          {audioFormulaIds.map((id) => <li key={id}><Link to={audioChapterHref(audioMathSlug, id)}>{audioFormulaIndex[id].title}</Link></li>)}
        </ul>
        {audioFormulaIds.map((id) => <FormulaEntry key={id} id={id} />)}
      </AudioSection>
      <AudioSection id="practice" title="Predict the sign and accumulation of error">
        <p>A 48 kHz encoder emits equal units of 1,024 sample frames. A muxer uses millisecond ticks and advances by 21 ticks for every unit. After 300 units, is its timestamp ahead or behind the sample clock? What happens if it rounds each boundary from the total frame count?</p>
        <details>
          <summary>Reveal the calculation</summary>
          <p>Each unit spans 64/3 ms. The exact boundary is 6,400 ms and 300 × 21 ms reaches 6,300 ms, so the written timestamp is 100 ms early. Rescaling the cumulative frames yields 6,400 ticks exactly at this boundary. Other boundaries can have fractional-tick error, bounded by half a tick under nearest rounding.</p>
        </details>
      </AudioSection>
    </div>
  )
}
