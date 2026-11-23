import { useEffect, useRef, useState } from 'react'
import { scaleLinear } from 'd3'
import { createBlobByteReader } from './boundedByteReader'
import { oggScanLimits } from './oggModel'
import type { OggPage } from './oggModel'
import { scanOggOpus } from './oggOpusModel'
import { makeExampleOgg } from './opusExamples'

type Inspection = Awaited<ReturnType<typeof scanOggOpus>>
const example = new Blob([makeExampleOgg()])

function laceLabel(page: OggPage) {
  const laces = Array.from(page.lacing.slice(0, 24)).join(', ')
  return laces + (page.lacing.length > 24 ? ` … (${page.lacing.length} laces)` : '')
}

function crcHex(value: number) {
  return `0x${value.toString(16).padStart(8, '0')}`
}

export function OggPacketExplorer() {
  const [file, setFile] = useState<File | null>(null)
  const [outcome, setOutcome] = useState<{ source: Blob; result?: Inspection; error?: string } | null>(null)
  const [chosenPacket, setChosenPacket] = useState<number | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const source = file ?? example
  const current = outcome?.source === source ? outcome : null
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    const reader = createBlobByteReader(source, oggScanLimits, signal)
    scanOggOpus(reader).then((result) => {
      if (!signal.aborted) setOutcome({ source, result })
    }).catch((error: unknown) => {
      if (!signal.aborted) setOutcome({ source, error: error instanceof Error ? error.message : String(error) })
    })
    return () => controller.abort()
  }, [source])

  const result = current?.result
  const packetIndex = chosenPacket ?? result?.audioPackets[0]?.packetIndex ?? 0
  const packet = result?.ogg.packets[packetIndex]
  const firstPage = packet?.startPageIndex ?? 0
  const lastPage = packet?.endPageIndex ?? Math.min(3, (result?.ogg.pages.length ?? 0) - 1)
  const [extraPages, setExtraPages] = useState(false)
  const visibleFrom = extraPages ? 0 : Math.max(0, firstPage - 1)
  const visibleTo = extraPages ? result?.ogg.pages.length ?? 0 : lastPage + 2
  const pageRows = result?.ogg.pages.slice(visibleFrom, visibleTo) ?? []
  const diagramRows = pageRows.slice(0, 6)
  const activeLace = (pageIndex: number, laceIndex: number) => packet?.fragments.some((fragment) => (
    fragment.pageIndex === pageIndex && laceIndex >= fragment.firstLace && laceIndex < fragment.firstLace + fragment.laceCount
  ))

  return <div className="opus-lab">
    <div className="opus-controls">
      <label>Inspect a local Ogg file
        <input type="file" ref={fileInput} accept=".ogg,.oga,.opus,audio/ogg,application/ogg" onChange={(event) => {
          setFile(event.target.files?.[0] ?? null)
          setChosenPacket(null)
          setExtraPages(false)
        }} />
      </label>
      {file && <button type="button" onClick={() => {
        if (fileInput.current) fileInput.current.value = ''
        setFile(null)
        setChosenPacket(null)
        setExtraPages(false)
      }}>Load the synthetic example</button>}
    </div>
    <p role="status">{file ? file.name : 'Synthetic example · four pages'} · {result
      ? `${result.ogg.message}. ${result.ogg.bytesRequested.toLocaleString('en-US')} bytes read, ${result.ogg.pages.length} pages, ${result.ogg.packets.length} reconstructed packets.`
      : current?.error ?? 'Reading page slices…'}</p>
    {result && <>
      {result.detail && <p className="opus-error" role="status">{result.detail}</p>}
      {result.head && <p><strong>Parsed OpusHead.</strong> Version {result.head.version} · {result.head.channels} output channels · family {result.head.family}{result.head.mapping && ` · ${result.head.mapping.streams} streams / ${result.head.mapping.coupled} coupled`} · pre-skip {result.head.preSkip} ticks · input rate {result.head.inputRate || 'unspecified'}{result.head.inputRate ? ' Hz' : ''} · gain {result.head.gainQ8}/256 dB.</p>}
      {result.tags && <p><strong>Parsed OpusTags.</strong> Vendor {result.tags.vendor || 'empty'} · {result.tags.count} comments · {result.tags.trailingBytes} trailing bytes.</p>}
      {result.timing && <p><strong>Derived timing.</strong> {result.timing.presentedTicks.toString()} PCM samples per channel in the validated prefix{result.timingHasEos && ` · EOS trim ${result.timing.endTrim} ticks`}{result.timing.trimsPastFinalPacket ? ' · trim exceeds the final packet duration' : ''}.</p>}
      {result.ogg.packets.length > 0 && <label>Focus packet
        <select value={packetIndex} onChange={(event) => { setChosenPacket(Number(event.target.value)); setExtraPages(false) }}>
          {result.ogg.packets.map((item) => <option key={item.index} value={item.index}>
            {item.index} · {item.index === 0 && result.head ? 'OpusHead' : item.index === 1 && result.tags ? 'OpusTags' : 'Ogg packet'} · {item.bytes.length} B
          </option>)}
        </select>
      </label>}
      {packet && <div className="opus-result">
        <p aria-live="polite">Packet {packet.index} · {packet.bytes.length} B · {packet.fragments.length} page {packet.fragments.length === 1 ? 'fragment' : 'fragments'}
          {result.audioPackets[packet.index - 2] && ` · ${result.audioPackets[packet.index - 2].durationTicks} ticks`}
        </p>
        <ul className="opus-fragments">
          {packet.fragments.slice(0, 12).map((fragment) => <li key={fragment.pageIndex}>
            Page {fragment.pageIndex}, laces {fragment.firstLace}–{fragment.firstLace + fragment.laceCount - 1}, file bytes [{fragment.start.toString()}, {fragment.end.toString()}){fragment.start === fragment.end ? ' · zero-byte terminator' : ''}
          </li>)}
        </ul>
        {packet.fragments.length > 12 && <p>Showing the first 12 fragments.</p>}
      </div>}
      {diagramRows.length > 0 && <>
        <svg className="opus-chart" viewBox={`0 0 640 ${diagramRows.length * 30}`} aria-hidden="true">
          {diagramRows.map((page, row) => {
            const x = scaleLinear([0, Math.max(1, page.lacing.length)], [112, 640])
            return <g key={page.index} transform={`translate(0 ${row * 30})`}>
              <text x={4} y={17}>Page {page.index}</text>
              <rect x={112} width={528} height={24} className="opus-track" />
              {Array.from(page.lacing, (lace, index) => <rect key={index} x={x(index)} width={x(index + 1) - x(index)} height={24}
                className={`${activeLace(page.index, index) ? 'opus-payload' : 'opus-metadata'} ${lace < 255 ? 'opus-segment' : ''}`} />)}
            </g>
          })}
        </svg>
        <ul className="opus-legend"><li className="opus-key-payload">Focused packet laces</li><li className="opus-key-metadata">Other packet laces</li></ul>
        <p className="opus-note">One cell per lacing entry, including zero-byte terminators. Divider marks an end. The diagram shows up to six page rows.</p>
      </>}
      {result.ogg.pages.length > 0 && <>
        <button type="button" aria-expanded={extraPages} onClick={() => setExtraPages(!extraPages)}>{extraPages ? 'Show nearby pages' : 'Show all scanned pages'}</button>
        <div className="opus-table-scroll" role="region" aria-label="Ogg page fields and checksums" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">Page / seq.</th><th scope="col">File range [start, end)</th><th scope="col">Flags</th><th scope="col">Lacing values</th><th scope="col">Granule</th><th scope="col">CRC</th><th scope="col">Packet endings</th></tr></thead>
            <tbody>{pageRows.map((page) => <tr key={page.index}>
              <th scope="row">{page.index} / {page.sequence}</th>
              <td>[{page.start.toString()}, {page.end.toString()})</td>
              <td>{[page.bos && 'BOS', page.continuation && 'continued', page.eos && 'EOS'].filter(Boolean).join(', ') || '—'}</td>
              <td>{laceLabel(page) || '—'}</td>
              <td>{page.granule.toString()}</td>
              <td>
                {page.calculatedCrc === page.transmittedCrc ? 'Verified' : 'Mismatch'}
                <br />Stored <code>{crcHex(page.transmittedCrc)}</code>
                <br />Computed <code>{crcHex(page.calculatedCrc)}</code>
              </td>
              <td>{page.completedPackets.slice(0, 16).join(', ') || '—'}{page.completedPackets.length > 16 ? ` … (${page.completedPackets.length} endings)` : ''}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p>Parsed logical stream serial {result.ogg.pages[0].serial}.</p>
      </>}
      {result.ogg.partialFragments.length > 0 && <div className="opus-result">
        <p>Unfinished packet · {result.ogg.partialFragments.length} verified page fragments</p>
        <ul className="opus-fragments">
          {result.ogg.partialFragments.slice(0, 12).map((fragment) => <li key={fragment.pageIndex}>
            Page {fragment.pageIndex}, file bytes [{fragment.start.toString()}, {fragment.end.toString()})
          </li>)}
        </ul>
        {result.ogg.partialFragments.length > 12 && <p>Showing the first 12 fragments.</p>}
      </div>}
    </>}
  </div>
}
