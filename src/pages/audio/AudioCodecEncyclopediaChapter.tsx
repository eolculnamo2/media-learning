import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { audioCodecAnchor, audioCodecCatalog, audioCodecIds, audioCodecSlug } from '../../components/audio/audioCodecIndex'
import type { AudioCodecId } from '../../components/audio/audioCodecIndex'
import { audioCodecEntries, codecComparisonPair, filterAudioCodecs } from '../../components/audio/audioCodecReference'
import { audioCodecSources } from '../../components/audio/audioCodecSources'
import { codecFamilies, codecFields, codecScenarios } from '../../components/audio/audioCodecTypes'
import type { CodecFamily, CodecField, CodecFieldName, CodecScenario } from '../../components/audio/audioCodecTypes'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import './AudioCodecEncyclopediaChapter.css'

const comparisonViews = {
  framing: { label: 'Rates and framing', fields: ['method', 'profiles', 'rates', 'channels', 'frames', 'packets'] },
  delivery: { label: 'Bitrate, delay and delivery', fields: ['bitrate', 'delay', 'access', 'loss', 'mapping', 'streaming'] },
  deployment: { label: 'Deployment and terms', fields: ['standard', 'applications', 'deployment', 'licensing', 'tradeoffs'] },
} as const satisfies Record<string, { label: string; fields: readonly CodecFieldName[] }>

function codecHref(id: AudioCodecId) {
  return audioChapterHref(audioCodecSlug, audioCodecAnchor(id))
}

function CodecFact({ fact }: { fact: CodecField }) {
  return <>
    <span className="audio-codec-evidence">{fact.evidence}</span>
    <p>{fact.text}</p>
    <ul className="audio-codec-citations">
      {fact.sources.map((source) => {
        const [title, url] = audioCodecSources[source]
        return <li key={source}><a href={url}>{title}</a></li>
      })}
    </ul>
  </>
}

function CodecRecord({ id }: { id: AudioCodecId }) {
  const [title, ...aliases] = audioCodecCatalog[id]
  const entry = audioCodecEntries[id]

  return <div className="audio-codec-record">
    <h3 id={audioCodecAnchor(id)} tabIndex={-1}>{title}</h3>
    <p>{codecFamilies[entry.family]} · {aliases.join(' · ')}</p>
    {(['aac-lc', 'he-aac-v1', 'he-aac-v2', 'aac-ld', 'aac-eld'] as readonly AudioCodecId[]).includes(id) &&
      <p><Link to={audioChapterHref('aac-deep-dive', 'profiles')}>Inspect AAC configuration and access-unit timing</Link></p>}
    {id === 'opus' &&
      <p><Link to={audioChapterHref('opus-deep-dive', 'opus-toc')}>Inspect Opus TOC, duration and frame packing</Link></p>}
    {id === 'flac' &&
      <p><Link to={audioChapterHref('lossless-audio-compression', 'prediction-lab')}>Trace prediction and exact reconstruction</Link></p>}
    {id === 'alac' &&
      <p><Link to={audioChapterHref('lossless-audio-compression', 'alac')}>Follow Apple Lossless packet reconstruction</Link></p>}
    <dl className="audio-codec-facts">
      {(Object.keys(codecFields) as CodecFieldName[]).map((field) => <div key={field}>
        <dt>{codecFields[field]}</dt>
        <dd><CodecFact fact={entry.fields[field]} /></dd>
      </div>)}
    </dl>
  </div>
}

function CodecComparison({ candidates }: { candidates: readonly AudioCodecId[] }) {
  const [selections, setSelections] = useState<readonly [AudioCodecId, AudioCodecId]>(['aac-lc', 'opus'])
  const [view, setView] = useState<keyof typeof comparisonViews>('framing')
  const [left, right] = codecComparisonPair(candidates, selections)

  if (!left || !right) {
    return <p role="status">Comparison needs two codec matches. <Link to={audioChapterHref(audioCodecSlug, 'codec-directory')}>Change the directory filters</Link>.</p>
  }

  return <>
    <div className="audio-codec-controls">
      <label>
        First codec
        <select id="codec-compare-left" value={left} onChange={(event) => setSelections([event.target.value as AudioCodecId, right])}>
          {candidates.map((id) => <option key={id} value={id} disabled={id === right}>{audioCodecCatalog[id][0]}</option>)}
        </select>
      </label>
      <label>
        Second codec
        <select id="codec-compare-right" value={right} onChange={(event) => setSelections([left, event.target.value as AudioCodecId])}>
          {candidates.map((id) => <option key={id} value={id} disabled={id === left}>{audioCodecCatalog[id][0]}</option>)}
        </select>
      </label>
      <label>
        Compare fields
        <select id="codec-compare-view" value={view} onChange={(event) => setView(event.target.value as keyof typeof comparisonViews)}>
          {Object.entries(comparisonViews).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </div>
    <table className="audio-codec-table">
      <caption>{comparisonViews[view].label}</caption>
      <thead><tr>
        <th scope="col">Field</th>
        {[left, right].map((id) => <th key={id} scope="col"><Link to={codecHref(id)}>{audioCodecCatalog[id][0]}</Link></th>)}
      </tr></thead>
      <tbody>
        {comparisonViews[view].fields.map((field) => <tr key={field}>
          <th scope="row">{codecFields[field]}</th>
          {[left, right].map((id) => <td key={id}><CodecFact fact={audioCodecEntries[id].fields[field]} /></td>)}
        </tr>)}
      </tbody>
    </table>
  </>
}

export default function AudioCodecEncyclopediaChapter() {
  const { hash } = useLocation()
  const [query, setQuery] = useState('')
  const [family, setFamily] = useState<CodecFamily | ''>('')
  const [scenario, setScenario] = useState<CodecScenario | ''>('')
  const candidates = filterAudioCodecs(query, scenario || undefined, family || undefined)
  const active = audioCodecIds.find((id) => hash === `#${audioCodecAnchor(id)}`) ?? candidates[0]

  return <>
    <section className="audio-section" aria-labelledby="codec-selection">
      <h2 id="codec-selection" tabIndex={-1}>Which constraints narrow the choice?</h2>
      <p>Start with the audio representation you need to preserve, then choose a profile, packet or container mapping, and decoder. Record the frames per access unit, the timestamp clock, and what the endpoint will render. A codec name by itself cannot tell you whether an endpoint can play a particular track or how long playback will take to start.</p>
      <p>Take two stereo streams at 48,000 sample frames/s. A 1,024-sample AAC-LC access unit advances one stream by 1,024/48,000 s, about 21.333 ms. A 20 ms Opus packet advances the other stream by 960 frames and, in RTP, 960 timestamp ticks. Two channels double the number of scalar sample values. Both elapsed times stay the same. AAC frame-length variants, SBR and Opus frame aggregation change the counts you need to track. <a href={audioCodecSources.aac[1]}>{audioCodecSources.aac[0]}</a> · <a href={audioCodecSources.opusRtp[1]}>{audioCodecSources.opusRtp[0]}</a></p>
      <p>Frame duration measures how much audio one coded interval represents. An end-to-end latency budget also includes any encoder lookahead, packet or segment accumulation, transport, receiver buffering, and rendering. A profile can be legal in a bitstream while the target decoder, container path, or speaker configuration lacks the features required to play it.</p>
      <ul className="audio-related">
        <li><Link to="/audio/samples-frames-packets-and-buffers#unit-hierarchy">Audio units</Link></li>
        <li><Link to="/audio/audio-compression-fundamentals#rate-control">Rate control and delay</Link></li>
        <li><Link to="/audio/channels-and-spatial-audio#compatibility">Playback stages</Link></li>
        <li><Link to="/webcodecs#capabilities">Browser capability probes</Link></li>
        <li><Link to="/codecs">Video codec reference</Link></li>
      </ul>
    </section>

    <section className="audio-section" aria-labelledby="codec-directory">
      <h2 id="codec-directory" tabIndex={-1}>Find codecs by workflow</h2>
      <p>Search names, aliases, and record text. Scenario matches have a documented use or a relevant format property. Each describes the conditions to check for your path.</p>
      <div className="audio-codec-controls">
        <label>
          Search codec records
          <input id="codec-directory-query" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label>
          Scenario
          <select id="codec-directory-scenario" value={scenario} onChange={(event) => setScenario(event.target.value as CodecScenario | '')}>
            <option value="">All scenarios</option>
            {Object.entries(codecScenarios).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label>
          Coding family
          <select id="codec-directory-family" value={family} onChange={(event) => setFamily(event.target.value as CodecFamily | '')}>
            <option value="">All families</option>
            {Object.entries(codecFamilies).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      {scenario && <p>{codecScenarios[scenario].condition}</p>}
      <p id="codec-directory-count" role="status">{candidates.length} {candidates.length === 1 ? 'codec match' : 'codec matches'}</p>
      <ul className={scenario ? 'audio-codec-results audio-codec-scenario-results' : 'audio-codec-results'}>
        {candidates.map((id) => {
          const match = scenario ? audioCodecEntries[id].scenarios[scenario] : undefined
          return <li key={id}>
            <Link to={codecHref(id)} aria-current={hash === `#${audioCodecAnchor(id)}` ? 'location' : undefined}>{audioCodecCatalog[id][0]}</Link>
            {match && <CodecFact fact={match} />}
          </li>
        })}
      </ul>
      <p><Link to={audioChapterHref(audioCodecSlug, 'codec-compare')}>Compare matching codecs</Link></p>
    </section>

    <section className="audio-section" aria-labelledby="codec-compare">
      <h2 id="codec-compare" tabIndex={-1}>Compare codec records</h2>
      <CodecComparison candidates={candidates} />
    </section>

    <section className="audio-section" aria-labelledby="codec-reference">
      <h2 id="codec-reference" tabIndex={-1}>Inspect a codec record</h2>
      <p>Each field names its evidence. Specification entries describe the cited syntax or mapping. Examples give selected operating points. Deployment and implementation entries describe a specific profile, codebase, or documented device path.</p>
      {active ? <CodecRecord id={active} /> : <p>Choose a codec from the directory to see its record.</p>}
    </section>

    <section className="audio-section" aria-labelledby="practice">
      <h2 id="practice" tabIndex={-1}>Predict the payload and packet rates</h2>
      <p>Assume one mono G.711 RTP stream over IPv4 and UDP, with 20 ms of audio in every packet and 40 bytes of combined IPv4, UDP and RTP headers. What is the encoded payload bitrate and the IP-layer bitrate? How do those numbers change when you packetize 10 ms at a time?</p>
      <details className="audio-exercise">
        <summary>Reveal the packet budget</summary>
        <p>G.711 carries one byte per 8 kHz sample. At 20 ms that is 160 payload bytes and 50 packets/s. The payload is 64 kb/s and the IP-layer rate is (160 + 40) × 8 × 50 = 80 kb/s. At 10 ms it is 80 payload bytes and 100 packets/s. The payload stays at 64 kb/s while the IP-layer rate rises to 96 kb/s. The shorter interval saves 10 ms of collection per packet and doubles header traffic in this model. <a href={audioCodecSources.rtp[1]}>{audioCodecSources.rtp[0]}</a></p>
      </details>
    </section>
  </>
}
