import { scaleLinear } from 'd3'
import { useEffect, useId, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { bytesFromHex, hexBytes } from './aacBitFields.ts'
import type { AacBitField, AacIssue } from './aacBitFields.ts'
import { aacAscExamples, aacAdtsExamples } from './aacExamples.ts'
import { aacObjectTypeName, maxAscBytes, parseAudioSpecificConfig } from './audioSpecificConfig.ts'
import type { AudioSpecificConfig } from './audioSpecificConfig.ts'
import { adtsScanLimits, maxAdtsFrameBytes, parseAdtsHeader, scanAdts } from './adtsModel.ts'
import type { AdtsHeader, AdtsScanResult } from './adtsModel.ts'
import { createBlobByteReader } from './boundedByteReader.ts'

function inspectHex<T extends { fields: AacBitField[]; issues: AacIssue[] }>(text: string, maxBytes: number, parse: (bytes: Uint8Array) => T) {
  try {
    return { parsed: parse(bytesFromHex(text, maxBytes)), error: '' }
  } catch (error) {
    return { parsed: null, error: (error as Error).message }
  }
}

function Issues({ issues }: { issues: AacIssue[] }) {
  return issues.length > 0 && <ul className="aac-issues">
    {issues.map(({ kind, message }) => <li key={message} data-issue={kind}>
      <strong>{kind === 'invalid' ? 'Invalid' : kind === 'unsupported' ? 'Unsupported' : 'Inspection note'}.</strong> {message}
    </li>)}
  </ul>
}

function BitFields({ fields, name }: { fields: AacBitField[]; name: string }) {
  const [selection, setSelection] = useState('')
  const id = useId()
  const last = fields.at(-1)
  if (!last) return null
  const picked = fields.find((field) => field.name === selection) ?? fields[0]
  const x = scaleLinear([0, last.start + last.width], [0, 600])
  return <div className="aac-field-map">
    <div className="aac-field-focus">
      <label htmlFor={id}>Focus {name} field</label>
      <select id={id} value={picked.name} onChange={(event) => setSelection(event.target.value)}>
        {fields.map((field) => <option key={field.start}>{field.name}</option>)}
      </select>
      <svg viewBox="0 0 600 26" preserveAspectRatio="none" aria-hidden="true">
        {fields.map((field, index) => <rect key={field.start} x={x(field.start)} y="1"
          width={x(field.width)} height="24" className={field === picked ? 'aac-bit-active' : `aac-bit-${index % 2}`} />)}
      </svg>
    </div>
    <div className="aac-table-scroll" tabIndex={0} role="region" aria-label={`${name} bit fields`}>
      <table className="aac-table">
        <thead><tr><th scope="col">Field</th><th scope="col">Bit span [start, end)</th><th scope="col">Bits</th><th scope="col">Value</th></tr></thead>
        <tbody>{fields.map(({ name, start, width, bits, value }) => (
          <tr key={start} data-focused={picked.start === start}>
            <th scope="row">{name}</th><td>[{start}, {start + width})</td><td><code>{bits}</code></td><td>{value}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  </div>
}

function AscSummary({ config }: { config: AudioSpecificConfig }) {
  const coreSamples = config.coreSamplesPerAccessUnit
  const coreRate = config.coreRateHz
  const rateOut = config.extensionRateHz
  const outputSamples = coreSamples && coreRate && rateOut ? coreSamples * rateOut / coreRate : undefined
  const hasError = config.issues.some(({ kind }) => kind === 'invalid')
  return <dl className="aac-readout">
    <div><dt>Parsed object types</dt><dd>{config.signaledObjectType === undefined ? 'Unavailable' : `${config.signaledObjectType} · ${aacObjectTypeName(config.signaledObjectType)}`}
      {config.coreObjectType !== undefined && config.signaledObjectType !== config.coreObjectType &&
        ` → core ${config.coreObjectType} · ${aacObjectTypeName(config.coreObjectType)}`}</dd></div>
    <div><dt>Parsed core configuration</dt><dd>{coreRate === undefined ? 'Unknown rate' : `${coreRate} Hz`} · {config.channelConfiguration === undefined
      ? 'unknown layout' : config.channelConfiguration === 0 ? 'PCE layout' : `configuration ${config.channelConfiguration}${config.coreChannels ? ` (${config.coreChannels} channels)` : ''}`}</dd></div>
    <div><dt>Parsed extension signaling</dt><dd>SBR {config.sbrPresent === undefined ? 'unspecified' : config.sbrPresent ? 'present' : 'absent'}
      {rateOut !== undefined && ` at ${rateOut} Hz`} · PS {config.psPresent === undefined ? 'unspecified' : config.psPresent ? 'present' : 'absent'}</dd></div>
    {!hasError && coreSamples && coreRate && <div><dt>Derived core AU duration</dt><dd>{coreSamples}/{coreRate} s · {(coreSamples * 1000 / coreRate).toFixed(3)} ms
      {outputSamples !== undefined && ` · ${Number.isInteger(outputSamples) ? outputSamples : `${coreSamples} × ${rateOut}/${coreRate}`} sample frames at the signaled extension rate`}</dd></div>}
    {!hasError && config.psPresent && config.coreChannels === 1 &&
      <div><dt>Derived PS layout</dt><dd>Stereo output with a PS-capable decoder</dd></div>}
    <div><dt>Unconsumed bits</dt><dd>{config.remainingBits}</dd></div>
  </dl>
}

export function AscInspector() {
  const [hex, setHex] = useState(aacAscExamples[0].hex)
  const current = aacAscExamples.find((preset) => preset.hex === hex)
  const { parsed, error } = inspectHex(hex, maxAscBytes, parseAudioSpecificConfig)
  return <div className="audio-lab aac-lab">
    <label>ASC example
      <select value={current?.id ?? ''} onChange={(event) => {
        const preset = aacAscExamples.find(({ id }) => id === event.target.value)
        if (preset) setHex(preset.hex)
      }}>
        <option value="" disabled>Edited bytes</option>
        {aacAscExamples.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    {current && <p>{current.detail}</p>}
    <label>AudioSpecificConfig hexadecimal bytes
      <input value={hex} onChange={(event) => setHex(event.target.value)} maxLength={maxAscBytes * 4} spellCheck={false} autoComplete="off" />
    </label>
    <div role="status" aria-atomic="true">
      {error && <Issues issues={[{ kind: 'invalid', message: error }]} />}
      {parsed && <><AscSummary config={parsed} /><Issues issues={parsed.issues} /></>}
    </div>
    {parsed && <BitFields name="ASC" fields={parsed.fields} />}
  </div>
}

function AdtsSummary({ header }: { header: AdtsHeader }) {
  return <dl className="aac-readout">
    <div><dt>Parsed core configuration</dt><dd>MPEG-{header.mpegVersion} · {aacObjectTypeName(header.profile + 1)} · {header.rateHz} Hz · {header.channels === undefined ? 'PCE layout' : `${header.channels} channels (configuration ${header.channelConfiguration})`}</dd></div>
    <div><dt>Parsed framing</dt><dd>{header.frameLength} bytes per frame · {header.headerLength} bytes before the coded region · {header.rawDataBlocks} raw data {header.rawDataBlocks === 1 ? 'block' : 'blocks'}</dd></div>
    <div><dt>Parsed buffer fullness</dt><dd>{header.bufferFullness === 0x7ff ? '0x7FF · variable-rate marker' : `${header.bufferFullness} · coded buffer model value`}</dd></div>
    <div><dt>CRC</dt><dd>{header.headerCrc === undefined ? 'Absent' : `0x${header.headerCrc.toString(16).toUpperCase().padStart(4, '0')} · transmitted, unverified`}</dd></div>
    {header.protectedBlocks && <div><dt>Derived byte spans within frame</dt><dd><ol>
      {header.protectedBlocks.map(({ start, end, crcStart }, index) => (
        <li key={start}>Raw block {index + 1} [{start}, {end}), CRC [{crcStart}, {crcStart + 2})</li>
      ))}
    </ol></dd></div>}
  </dl>
}

export function AdtsInspector() {
  const [hex, setHex] = useState(aacAdtsExamples[0].hex)
  const [mode, setMode] = useState<'header' | 'frame'>('header')
  const current = mode === 'header' ? aacAdtsExamples.find((preset) => preset.hex === hex) : undefined
  const { parsed, error } = inspectHex(hex, maxAdtsFrameBytes, (bytes) => parseAdtsHeader(bytes, mode))
  return <div className="audio-lab aac-lab">
    <label>ADTS example
      <select value={current?.id ?? ''} onChange={(event) => {
        const preset = aacAdtsExamples.find(({ id }) => id === event.target.value)
        if (preset) { setHex(preset.hex); setMode('header') }
      }}>
        <option value="" disabled>Edited bytes</option>
        {aacAdtsExamples.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    {current && <p>{current.detail}</p>}
    <label>ADTS byte coverage
      <select value={mode} onChange={(event) => setMode(event.target.value === 'frame' ? 'frame' : 'header')}>
        <option value="header">Header bytes only</option>
        <option value="frame">Complete frame</option>
      </select>
    </label>
    <label>ADTS hexadecimal bytes
      <textarea value={hex} onChange={(event) => setHex(event.target.value)} maxLength={maxAdtsFrameBytes * 4} spellCheck={false} rows={2} />
    </label>
    <p>Header mode validates the prefix against its declared layout. Complete frame mode also checks the total byte length.</p>
    <div role="status" aria-atomic="true">
      {error && <Issues issues={[{ kind: 'invalid', message: error }]} />}
      {parsed?.header && <AdtsSummary header={parsed.header} />}
      {parsed && <Issues issues={parsed.issues} />}
    </div>
    {parsed && <BitFields name="ADTS" fields={parsed.fields} />}
  </div>
}

interface FileInspection {
  fileName: string
  fileSize: number
  bytesRequested: number
  scan?: AdtsScanResult
  error?: string
}

export function AdtsFileInspector() {
  const active = useRef<AbortController | null>(null)
  const [inspection, setInspection] = useState<FileInspection | null>(null)
  const [selected, setSelected] = useState(0)
  useEffect(() => () => active.current?.abort(), [])

  async function openFile(event: ChangeEvent<HTMLInputElement>) {
    active.current?.abort()
    const file = event.target.files?.[0]
    if (!file) {
      setInspection(null)
      return
    }
    const controller = new AbortController()
    active.current = controller
    setSelected(0)
    const initial = { fileName: file.name, fileSize: file.size, bytesRequested: 0 }
    setInspection(initial)
    try {
      const reader = createBlobByteReader(file, adtsScanLimits, controller.signal)
      const scan = await scanAdts(reader)
      if (!controller.signal.aborted) setInspection({ ...initial, scan, bytesRequested: reader.bytesRequested })
    } catch (error) {
      if (!controller.signal.aborted) setInspection({ ...initial, error: (error as Error).message })
    }
  }

  const record = inspection?.scan?.records[selected]
  return <div className="audio-lab aac-lab">
    <label>Choose a local ADTS file
      <input type="file" accept=".aac,.adts,audio/aac" onChange={openFile} />
    </label>
    {inspection && <div role="status">
      <p><strong>{inspection.fileName}</strong> · {inspection.fileSize} bytes</p>
      {inspection.error && <p>{inspection.error}</p>}
      {!inspection.scan && !inspection.error && <p>Reading ADTS headers…</p>}
      {inspection.scan && <p className="aac-file-result">
        {inspection.scan.status === 'complete' ? 'Complete boundary scan.' : inspection.scan.status === 'limit' ? 'Partial scan.' : 'Stopped on invalid framing.'} {inspection.scan.detail}
        {' '}{inspection.scan.records.length} {inspection.scan.records.length === 1 ? 'frame' : 'frames'} · stop offset {inspection.scan.offset.toString()} B · {inspection.bytesRequested} header bytes read.
      </p>}
    </div>}
    {inspection?.scan && record && <>
      <label>Inspect an ADTS frame
        <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
          {inspection.scan.records.map(({ offset }, index) => <option key={offset.toString()} value={index}>Frame {index + 1} · offset {offset.toString()} B</option>)}
        </select>
      </label>
      <div aria-live="polite">
        <p><strong>Derived file range</strong> [{record.offset.toString()}, {record.end.toString()}) bytes. Coded region begins at byte {(record.offset + BigInt(record.header.headerLength)).toString()}.</p>
        <p><strong>Parsed header bytes</strong> <code>{hexBytes(record.prefix)}</code></p>
        <AdtsSummary header={record.header} />
        <Issues issues={record.issues} />
      </div>
      <BitFields name="File frame" fields={record.fields} />
    </>}
  </div>
}
