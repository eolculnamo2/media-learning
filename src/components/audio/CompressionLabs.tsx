import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AudioSection } from '../../pages/audio/AudioSection'
import { AudioTraceControls } from './AudioTraceControls'
import { DspPlot } from './DspPlot'
import {
  compressionAdvance, compressionHeaderBits, compressionMaxBits, compressionPresets, compressionRateHz, modelAudioCompression,
} from './compressionModel'
import type { CompressionAllocation, CompressionPreset } from './compressionModel'
import { audioChapterHref } from './referenceIndex'

type CompressionRun = ReturnType<typeof modelAudioCompression>
type CompressionBlock = CompressionRun['blocks'][number]

const stages = [
  ['Encode', 'Window the input', 'Multiply each PCM sample by its sine window weight. Adjacent blocks share 16 samples.'],
  ['Encode', 'Transform to signed coefficients', 'Project the 32 weighted samples onto 16 MDCT basis functions.'],
  ['Encode', 'Estimate masking and allocate bits', 'Compare each band’s summed squared coefficients with its modeled noise allowance. Choose levels under the block bit cap.'],
  ['Encode', 'Quantize coefficients', 'Divide by the chosen band step and round to the nearest signed integer, with ties away from zero. An omitted band is represented by zeros.'],
  ['Encode', 'Write the header and Rice words', 'Write one three-bit level per band. For each active band, fold its signed indices to nonnegative integers and write Rice words in bin order.'],
  ['Decode', 'Read words and dequantize', 'Read the levels, recover each signed index from its Rice word, and multiply by the band step. Level zero supplies four zeros.'],
  ['Decode', 'Invert and apply synthesis window', 'Transform the decoded coefficients to 32 inverse samples and multiply them by the sine window.'],
  ['Decode', 'Overlap-add into retained PCM', 'Add contributions from adjacent blocks and keep the original sample interval. The difference is decoded PCM minus input PCM.'],
] as const

const plotPoints = (samples: Float64Array, start = 0) => Array.from(samples, (y, n) => ({ x: start + n, y }))
const powerDb = (value: number) => value === 0 ? null : 10 * Math.log10(value)
const readDb = (value: number) => value === 0 ? '−∞' : (10 * Math.log10(value)).toFixed(2)

function BandPlots({ block, selected }: { block: CompressionBlock; selected: number }) {
  const { bands } = block.encoded
  const energy = bands.map(({ energy }, x) => ({ x, y: powerDb(energy) }))
  const allowance = bands.map(({ threshold }, x) => ({ x, y: powerDb(threshold) }))
  const error = bands.map(({ error }, x) => ({ x, y: powerDb(error) }))
  const dB = [...energy, ...allowance, ...error].flatMap(({ y }) => y === null ? [] : [y])
  return <div className="audio-dsp-charts">
    <DspPlot title="Energy, masking allowance, and error" xLabel="Band index" yLabel="dB relative to 1 coefficient²"
      xDomain={[-0.25, 3.25]} yDomain={[Math.floor(Math.min(...dB) / 10) * 10, Math.ceil(Math.max(...dB) / 10) * 10]}
      markerX={selected} series={[
        { label: 'Input band energy', kind: 'input', points: energy },
        { label: 'Modeled masking allowance', kind: 'target', points: allowance },
        { label: 'Squared quantization error', kind: 'output', points: error },
      ]} />
    <div className="audio-compression-allocation">
      <DspPlot title="Encoded allocation" xLabel="Band index" yLabel="Rice payload bits" xDomain={[-0.25, 3.25]}
        yDomain={[0, Math.max(16, ...bands.map(({ payloadBits }) => payloadBits))]} stemsFrom={0} markerX={selected}
        series={[{ label: 'Bits used by band', kind: 'secondary', points: bands.map(({ payloadBits }, x) => ({ x, y: payloadBits })) }]} />
    </div>
  </div>
}

function TracePlot({ block, run, stage, point }: { block: CompressionBlock; run: CompressionRun; stage: number; point: number }) {
  if (stage === 0) return <DspPlot title="Analysis window" xLabel="Window sample index" yLabel="PCM (FS) and window weight"
    xDomain={[0, 31]} yDomain={[-1, 1]} markerX={point} series={[
      { label: 'Input PCM', kind: 'input', points: plotPoints(block.samples) },
      { label: 'Sine weight', kind: 'target', points: plotPoints(run.weights) },
      { label: 'Windowed PCM', kind: 'output', points: plotPoints(block.windowed) },
    ]} />
  if (stage === 1 || stage === 3 || stage === 5) {
    const limit = Math.max(1, ...block.coefficients.map(Math.abs), ...block.decoded.coefficients.map(Math.abs))
    return <DspPlot title={stage === 1 ? 'MDCT spectrum' : 'Coefficient reconstruction'} xLabel="Coefficient index" yLabel="Unscaled MDCT units"
      xDomain={[0, 15]} yDomain={[-limit, limit]} markerX={point} stemsFrom={0} series={[
        { label: 'Analysis coefficient', kind: 'input', points: plotPoints(block.coefficients) },
        ...(stage === 1 ? [] : [{ label: 'Reconstructed coefficient', kind: 'output' as const, points: plotPoints(block.decoded.coefficients) }]),
      ]} />
  }
  if (stage === 6) {
    const limit = Math.max(1, ...block.inverse.map(Math.abs))
    return <DspPlot title="Inverse and synthesis window" xLabel="Window sample index" yLabel="PCM (FS) and window weight"
      xDomain={[0, 31]} yDomain={[-limit, limit]} markerX={point} series={[
        { label: 'Inverse samples', kind: 'input', points: plotPoints(block.inverse) },
        { label: 'Sine weight', kind: 'target', points: plotPoints(run.weights) },
        { label: 'Windowed synthesis', kind: 'output', points: plotPoints(block.synthesis) },
      ]} />
  }
  if (stage === 7) {
    const limit = Math.max(1, ...run.reconstructed.map(Math.abs), ...run.error.map(Math.abs))
    return <DspPlot title="Retained waveform and reconstruction error" xLabel="Record sample index" yLabel="PCM (FS)"
      xDomain={[0, run.input.length - 1]} yDomain={[-limit, limit]} markerX={point} series={[
        { label: 'Input PCM', kind: 'input', points: plotPoints(run.input) },
        { label: 'Decoded PCM', kind: 'output', points: plotPoints(run.reconstructed) },
        { label: 'Selected block contribution', kind: 'secondary', points: plotPoints(block.synthesis, block.start)
          .filter(({ x }) => x >= 0 && x < run.input.length) },
        { label: 'Error', kind: 'target', points: plotPoints(run.error) },
      ]} />
  }
  return null
}

function TraceReadout({ block, run, stage, point }: { block: CompressionBlock; run: CompressionRun; stage: number; point: number }) {
  const fixed = (value: number) => value.toFixed(4)
  const word = block.decoded.words[point] || 'omitted'
  const index = block.decoded.indices[point]
  const coefficient = block.coefficients[point]
  const decoded = block.decoded.coefficients[point]
  switch (stage) {
    case 0: return <>Record index {block.start + point}. PCM {fixed(block.samples[point])} FS × weight {fixed(run.weights[point])} = {fixed(block.windowed[point])} FS.</>
    case 1: return <>Bin {point}, centered at {(point + 0.5) * compressionRateHz / (2 * compressionAdvance)} Hz. Signed coefficient {fixed(coefficient)}.</>
    case 2: return <Link to={audioChapterHref('audio-compression-fundamentals', 'masking-lab')}>Inspect this block’s allocation and band error.</Link>
    case 3: {
      const band = block.encoded.bands.find(({ startBin, endBin }) => point >= startBin && point <= endBin)!
      return <>Bin {point}. Input {fixed(coefficient)}, {band.level === 0 ? 'omitted band' : `step ${band.step}`}, index {index}, reconstructed {fixed(decoded)}.</>
    }
    case 4: return <>Bin {point}. Signed index {index}, Rice word <code>{word}</code>{block.decoded.words[point] && ` (${word.length} bits)`}.</>
    case 5: return <>Bin {point}. Rice word <code>{word}</code> yields index {index} and coefficient {fixed(decoded)}.</>
    case 6: return <>Window sample {point}. Inverse {fixed(block.inverse[point])} FS × weight {fixed(run.weights[point])} = {fixed(block.synthesis[point])} FS.</>
    case 7: {
      const contributions = run.blocks.filter(({ start }) => point >= start && point < start + 2 * compressionAdvance)
      return <>Sample {point}. {contributions.map(({ start, synthesis }) => fixed(synthesis[point - start])).join(' + ')} = {fixed(run.reconstructed[point])} FS. Input {fixed(run.input[point])} FS, error {fixed(run.error[point])} FS.</>
    }
    default: return null
  }
}

export function CompressionLabs() {
  const [preset, setPreset] = useState<CompressionPreset>('close-tones')
  const [budget, setBudget] = useState(48)
  const [allocation, setAllocation] = useState<CompressionAllocation>('masking')
  const [blockIndex, setBlockIndex] = useState(2)
  const [bandIndex, setBandIndex] = useState(0)
  const [stage, setStage] = useState(0)
  const [point, setPoint] = useState(0)
  const run = useMemo(() => modelAudioCompression(preset, budget, allocation), [preset, budget, allocation])
  const block = run.blocks[blockIndex]
  const band = block.encoded.bands[bandIndex]
  const selectStage = (next: number) => {
    setStage(next)
    setPoint(next === 7 ? Math.max(0, block.start) : 0)
  }
  const timePoint = stage === 0 || stage === 6 || stage === 7
  const maxPoint = timePoint ? (stage === 7 ? run.input.length - 1 : 2 * compressionAdvance - 1) : compressionAdvance - 1

  return <>
    <AudioSection id="masking-lab" title="Allocate a limited bit budget across bands">
      <p>A strong component can make nearby noise harder to hear. A perceptual encoder estimates how much noise each band can tolerate, then spends bits to keep error low where it is likely to matter. Auditory critical bands depend on frequency. Implementations group transform bins into coding bands to set quantizers or estimate masking. <a href="https://www.ee.columbia.edu/~dpwe/papers/Johns88-audiocoding.pdf">Johnston, IEEE JSAC 6(2), 1988, pp. 314–323</a></p>
      <p>This educational model uses four equal-width bands and fixed asymmetric spreading. Each band’s noise allowance starts at 0.02, adds 12% of its own energy, and adds 12% of each other band’s energy reduced by 0.40 per band upward or 0.10 per band downward. The units are squared unscaled MDCT coefficients. The estimates describe simultaneous masking in this simulation and have no calibrated audibility or sound-pressure meaning.</p>
      <p><strong>Masking-weighted error</strong> minimizes the sum of band squared errors divided by their allowances. <strong>Unweighted error</strong> minimizes the sum of band squared errors. Both search all six quantizer steps and a zero-bit omitted level per band. The search charges the actual Rice payload and a fixed {compressionHeaderBits}-bit header, so unused capacity can remain when another level would exceed the cap or fail to improve the objective. Compare the two objectives at 48 bits and inspect band 2.</p>
      <div className="audio-lab audio-dsp-lab audio-compression-lab">
        <div className="audio-dsp-controls">
          <label>Input preset<select id="compression-preset" value={preset} onChange={(event) => setPreset(event.target.value as CompressionPreset)}>
            {Object.entries(compressionPresets).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
          </select></label>
          <label>Allocation objective<select id="compression-allocation" value={allocation} onChange={(event) => setAllocation(event.target.value as CompressionAllocation)}>
            <option value="masking">Masking-weighted error</option><option value="energy">Unweighted error</option>
          </select></label>
          <label>Bit cap per block <span>{budget} bits</span><input id="compression-budget" type="range" min={compressionHeaderBits} max={compressionMaxBits}
            value={budget} onChange={(event) => setBudget(event.target.valueAsNumber)} /></label>
          <label>Block<select id="compression-block" value={blockIndex} onChange={(event) => setBlockIndex(Number(event.target.value))}>
            {run.blocks.map(({ start }, i) => <option key={start} value={i}>Starts at sample {start}</option>)}
          </select></label>
          <label>Inspect band<select id="compression-band" value={bandIndex} onChange={(event) => setBandIndex(Number(event.target.value))}>
            {block.encoded.bands.map(({ lowHz, highHz }, i) => <option key={i} value={i}>{i} · {lowHz}–{highHz} Hz</option>)}
          </select></label>
        </div>
        <BandPlots block={block} selected={bandIndex} />
        <output className="audio-dsp-output" id="compression-band-readout">
          Band {bandIndex}, bins {band.startBin}–{band.endBin}. Energy {readDb(band.energy)} dB, allowance {readDb(band.threshold)} dB,
          {' '}error {readDb(band.error)} dB. Level {band.level}, {band.payloadBits} Rice payload bits.
        </output>
        <output className="audio-dsp-output" id="compression-budget-readout">
          {block.encoded.header.length} header + {block.encoded.payload.length} payload + {budget - block.encoded.bits.length} unused = {budget} bits.
          {' '}Whole-record RMS error {run.rmsError.toFixed(6)} FS.
        </output>
      </div>
    </AudioSection>

    <AudioSection id="block-trace" title="Follow an encoded block through reconstruction">
      <p>The trace follows the block selected above. At 8 kHz, a 32-sample window spans 4 ms and a 16-sample advance represents 2 ms of new PCM. A retained output interval receives two synthesis contributions, so this model needs one hop of input beyond it. The first and last windows extend outside the 64-sample record with zeros. <a href="https://doi.org/10.1109/ICASSP.1987.1169405">Princen, Johnson, and Bradley, ICASSP 1987</a></p>
      <p>Level 0 omits the band. At levels 1 through 6, the step is 2<sup>2 − level</sup> in unscaled MDCT units. With Rice parameter 2, a signed index of −3 folds to 5. The quotient 1 produces <code>01</code> and the two-bit remainder 1 produces <code>01</code>, giving <code>0101</code>. The decoder reads a unary quotient and two remainder bits, then unfolds the index. The shown serial representation is a custom teaching format with known block boundaries. <a href="https://www.rfc-editor.org/rfc/rfc9639.html#section-4.4">RFC 9639 (2024), §4.4, Rice coding</a></p>
      <div className="audio-lab audio-dsp-lab audio-compression-lab">
        <div className="audio-dsp-controls">
          <label>Trace stage<select id="compression-stage" value={stage} onChange={(event) => selectStage(Number(event.target.value))}>
            {stages.map(([direction, title], i) => <option key={title} value={i}>{direction} · {title}</option>)}
          </select></label>
          {stage !== 2 && <label>{timePoint ? 'Inspect sample' : 'Inspect coefficient'} <span>{point}</span>
            <input id="compression-point" type="range" min={0} max={maxPoint} value={point} onChange={(event) => setPoint(event.target.valueAsNumber)} />
          </label>}
        </div>
        <AudioTraceControls position={stage} count={stages.length} onSelect={selectStage} onReset={() => selectStage(0)} />
        <p id="compression-stage-description"><strong>{stages[stage][0]} · {stages[stage][1]}.</strong> {stages[stage][2]}</p>
        <TracePlot block={block} run={run} stage={stage} point={point} />
        {stage === 4 && <dl className="audio-compression-bits">
          <dt>Quantizer level header</dt><dd><code>{block.encoded.header.match(/.{3}/g)?.join(' ')}</code></dd>
          <dt>Rice payload</dt><dd><code>{block.decoded.words.filter(Boolean).join(' ') || 'Empty'}</code></dd>
        </dl>}
        <output className="audio-dsp-output" id="compression-trace-readout">
          <TraceReadout block={block} run={run} stage={stage} point={point} />
        </output>
      </div>
    </AudioSection>
  </>
}
