import { useEffect, useRef, useState } from 'react'
import { createBlobByteReader } from './boundedByteReader'
import { makeWaveExample } from './waveExample'
import { scanWave, waveScanLimits } from './waveModel'
import type { WaveFormat, WaveScanResult } from './waveModel'

const example = new Blob([makeWaveExample()])
const range = (start: bigint, end: bigint) => `[${start}, ${end})`
const formatHex = (value: number, digits: number) => `0x${value.toString(16).padStart(digits, '0')}`
const statusNames: Record<WaveScanResult['status'], string> = {
  complete: 'Complete', invalid: 'Invalid', truncated: 'Truncated', unsupported: 'Unsupported', limit: 'Scan limit',
}

function WaveFormatFields({ format }: { format: WaveFormat }) {
  return <dl className="audio-container-facts">
    <div><dt>Format tag</dt><dd>{formatHex(format.tag, 4)}{format.tag === 0xfffe && ' · WAVE_FORMAT_EXTENSIBLE'} · {format.encoding}</dd></div>
    <div><dt>Channels and sample rate</dt><dd>{format.channels} channels · {format.sampleRate.toLocaleString('en-US')} Hz</dd></div>
    <div><dt>Alignment and byte rate</dt><dd>{format.blockAlign} B/block · {format.averageBytesPerSecond.toLocaleString('en-US')} B/s</dd></div>
    <div><dt>Bits per sample</dt><dd>{format.bitsPerSample} bits{format.validBits !== null && ` · ${format.validBits} valid bits`}</dd></div>
    {format.extensionBytes !== null && <div><dt>Extension size</dt><dd>{format.extensionBytes} B</dd></div>}
    {format.channelMask !== null && <div><dt>Speaker mask</dt><dd>{formatHex(format.channelMask, 8)} · {format.channelMask === 0 ? 'unspecified positions' : format.roles.join(', ') || 'unsupported positions'}</dd></div>}
    {format.subFormat && <div><dt>SubFormat GUID</dt><dd><code>{format.subFormat}</code></dd></div>}
  </dl>
}

export function WaveInspector() {
  const [file, setFile] = useState<File | null>(null)
  const [outcome, setOutcome] = useState<{ source: Blob; result?: WaveScanResult; error?: string } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const source = file ?? example
  const current = outcome?.source === source ? outcome : null
  const result = current?.result

  useEffect(() => {
    const abort = new AbortController()
    const read = async () => scanWave(createBlobByteReader(source, waveScanLimits, abort.signal))
    read().then((result) => {
      if (!abort.signal.aborted) setOutcome({ source, result })
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setOutcome({ source, error: error instanceof Error ? error.message : String(error) })
    })
    return () => abort.abort()
  }, [source])

  return <div className="audio-container-lab">
    <div className="audio-container-controls">
      <label>Inspect a local WAV or RF64 file
        <input ref={fileInput} type="file" accept=".wav,.wave,.rf64,audio/wav,audio/wave,audio/x-wav" onChange={(event) => {
          setFile(event.target.files?.[0] ?? null)
        }} />
      </label>
      {file && <button type="button" onClick={() => {
        if (fileInput.current) fileInput.current.value = ''
        setFile(null)
      }}>Load the synthetic WAV</button>}
    </div>
    <p role="status">{file?.name ?? 'Synthetic RIFF/WAV · 80 B'} · {result
      ? `${statusNames[result.status]} — ${result.message}. Requested ${result.bytesRequested.toLocaleString('en-US')} B.`
      : current?.error ?? 'Reading WAVE metadata…'}</p>
    {result && <>
      {result.kind && result.end !== null && <p><strong>Parsed form.</strong> {result.kind}/WAVE · declared bytes {range(0n, result.end)}.</p>}
      {result.format && <><h3>Parsed fmt fields</h3><WaveFormatFields format={result.format} /></>}
      {result.fact && <p><strong>Parsed fact count.</strong> Stored {formatHex(result.fact.stored, 8)} · resolved count {result.fact.samples.toString()}.</p>}
      {result.ds64 && <div className="audio-container-readout">
        <p><strong>Parsed ds64.</strong> RIFF size {result.ds64.riffSize.toString()} B · data size {result.ds64.dataSize.toString()} B · sample count {result.ds64.sampleCount.toString()} · table entries {result.ds64.tableLength}.</p>
        {result.ds64.entries.length > 0 && <ul>{result.ds64.entries.map(({ id, size, used }, index) => (
          <li key={index}><code>{id}</code> · {size.toString()} B · {used ? 'used' : 'unused'}</li>
        ))}</ul>}
      </div>}
      {result.frameCount !== null && result.duration && <p><strong>Derived PCM timing.</strong> {result.frameCount.toString()} sample frames · {result.duration.numerator.toString()}/{result.duration.denominator.toString()} s.</p>}
      {result.warnings.length > 0 && <ul aria-label="WAVE metadata discrepancies">{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
      {result.chunks.length > 0 && <div className="audio-container-table" role="region" aria-label="WAVE chunk byte ranges" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Chunk ID</th><th scope="col">Header</th><th scope="col">Payload</th><th scope="col">Size source</th><th scope="col">Alignment pad</th></tr></thead>
          <tbody>{result.chunks.map((chunk) => <tr key={chunk.start.toString()}>
            <th scope="row"><code>{JSON.stringify(chunk.id)}</code></th>
            <td>{range(chunk.start, chunk.payloadStart)}</td>
            <td>{range(chunk.payloadStart, chunk.payloadEnd)} · {chunk.size.toString()} B</td>
            <td>{chunk.sizeSource}</td>
            <td>{chunk.next === chunk.payloadEnd ? '—' : range(chunk.payloadEnd, chunk.next)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </div>
}
