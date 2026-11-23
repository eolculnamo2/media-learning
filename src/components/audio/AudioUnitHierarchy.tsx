import { hierarchy, linkHorizontal, tree } from 'd3'
import { useState } from 'react'
import { formatDecimal, multiplyRational, rational } from '../../data/exactRational'
import type { Rational } from '../../data/exactRational'
import {
  audioHierarchy, audioUnitLabels, codecRates, opusFrameQuarterMilliseconds, packagingLabels,
} from './audioUnits'
import type { AudioHierarchyConfig, AudioPackaging, AudioUnitKind } from './audioUnits'

const initialConfig: AudioHierarchyConfig = { codec: 'aac', packaging: 'mp4-file', rateHz: 48000, channels: 2 }

const descriptions: Record<AudioUnitKind, string> = {
  'channel-value': 'One PCM amplitude code for one channel at one sample-clock instant.',
  'sample-frame': 'All channel values at the same instant. Advancing one frame advances the clock by one sample period.',
  'pcm-block': 'A batch of consecutive sample frames delivered by a producer such as a capture callback or decoder.',
  'codec-frame': 'One unit of codec syntax covering an interval of decoded audio. The codec configuration determines the supported durations.',
  'access-unit': 'The encoded unit presented to a decoder under the selected mapping. Here, one AAC frame or one complete single-stream Opus packet is supplied at a time.',
  packet: 'A unit with boundaries defined by a codec, API, or transport. The selected mapping determines what it carries.',
  'container-sample': 'One timed media record in a track with a payload location and size. Sample-level metadata or defaults supply its timing.',
  'container-chunk': 'A contiguous run of samples from one track in a flat MP4. The chunk offset locates the run and the sample-to-chunk table identifies which samples it contains.',
  'media-segment': 'A delivery unit that may carry samples from several tracks. The selected MSE mapping uses a movie fragment with its referenced media bytes.',
  'device-buffer': 'PCM queued for an output endpoint. Its available capacity and refill cadence follow the device or audio server.',
}

const representations: Record<AudioUnitKind, string> = {
  'channel-value': 'pcm', 'sample-frame': 'pcm', 'pcm-block': 'pcm', 'device-buffer': 'pcm',
  'codec-frame': 'encoded', 'access-unit': 'encoded', packet: 'encoded',
  'container-sample': 'packaged', 'container-chunk': 'packaged', 'media-segment': 'packaged',
}

const pointsLink = linkHorizontal<{ source: [number, number]; target: [number, number] }, [number, number]>()
const buttonHalf = 64

function millis(seconds: Rational) {
  const value = multiplyRational(seconds, rational(1000n))
  return value.denominator === 1n ? `${value.numerator} ms` : `${formatDecimal(value, 6)} ms (${value.numerator}/${value.denominator} ms exactly)`
}

export function AudioUnitHierarchy() {
  const [config, setConfig] = useState<AudioHierarchyConfig>(initialConfig)
  const [selected, setSelected] = useState<AudioUnitKind>('sample-frame')
  const model = audioHierarchy(config)
  const { relationships } = model
  const durationQuarterMs = config.codec === 'opus' ? config.durationQuarterMs : 80
  const maxFramesPerPacket = Math.floor(480 / durationQuarterMs)

  const inactive = new Set<AudioUnitKind>()
  if (!model.hasContainer) inactive.add('container-sample')
  if (!model.isFile) inactive.add('container-chunk')
  if (!model.isSegment) inactive.add('media-segment')

  type Node = { unit: 'interval' | AudioUnitKind }
  const allUnits = Object.keys(audioUnitLabels) as AudioUnitKind[]
  const treeRoot = hierarchy<Node>({ unit: 'interval' }, ({ unit }) => {
    if (unit === 'interval') {
      return allUnits
        .filter((kind) => !relationships.some((relation) => relation.kind === 'contains' && relation.firstChild.kind === kind))
        .map((kind) => ({ unit: kind }))
    }
    return relationships.flatMap((relation) =>
      relation.kind === 'contains' && relation.parent.kind === unit ? [{ unit: relation.firstChild.kind }] : [])
  })
  const width = 645
  const height = 342
  const graph = tree<Node>().size([height - 44, width - 2 * (buttonHalf + 7)])(treeRoot)
  const point = (node: typeof graph): [number, number] => [node.y + buttonHalf + 7, node.x + 22]
  const nodes = graph.descendants()
  const packet = nodes.find(({ data }) => data.unit === 'packet')
  const sample = nodes.find(({ data }) => data.unit === 'container-sample')
  const mapping = relationships.find((relation) => relation.kind === 'maps-to')

  const facts: Record<AudioUnitKind, string> = {
    'channel-value': `Selects one of ${model.channels} channels in the modeled sample frame. Its storage width comes from the PCM format.`,
    'sample-frame': `${model.channels} scalar channel ${model.channels === 1 ? 'value' : 'values'} at one instant · ${millis(rational(1n, BigInt(config.rateHz)))} per frame.`,
    'pcm-block': `${model.captureFrames} sample frames · ${millis(model.captureDuration)}.`,
    'codec-frame': `${model.codecFrameFrames} decoded sample frames per codec frame · ${millis(model.codecFrameDuration)}.`,
    'access-unit': `${model.framesPerPacket} codec ${model.framesPerPacket === 1n ? 'frame' : 'frames'} · ${model.packetFrames} decoded sample frames.`,
    packet: `One access unit in this model · ${millis(model.packetDuration)}. ${model.hasContainer
      ? 'One modeled packet maps to one container sample.'
      : `The RTP payload carries one Opus packet. Its duration spans ${model.rtpTimestampTicks} ticks on the 48 kHz RTP clock.`}`,
    'container-sample': model.hasContainer
      ? `One modeled packet maps to each sample · ${millis(model.packetDuration)} before any trimming.`
      : 'This RTP-only path has no MP4 track sample.',
    'container-chunk': model.chunkDuration
      ? `${model.samplesPerChunk} same-track samples in this example · ${millis(model.chunkDuration)}.`
      : 'This path does not use the flat MP4 sample-to-chunk table. The fragment path locates samples with track runs.',
    'media-segment': model.segmentDuration
      ? `${model.samplesPerSegment} audio track samples in the modeled movie fragment · ${millis(model.segmentDuration)} of audio.`
      : 'The selected mapping omits this MSE media segment.',
    'device-buffer': `${model.deviceFrames} sample frames of modeled capacity · ${millis(model.deviceDuration)} at the selected rate.`,
  }

  function chooseCodec(codec: AudioHierarchyConfig['codec']) {
    if (codec === 'opus') {
      setConfig({ codec, channels: Math.min(config.channels, 2), rateHz: 48000, packaging: config.packaging, durationQuarterMs: 80, framesPerPacket: 1 })
    } else {
      setConfig({ ...initialConfig, channels: config.channels, packaging: config.packaging === 'mp4-segment' ? 'mp4-segment' : 'mp4-file' })
    }
  }

  return (
    <div className="audio-lab audio-unit-lab">
      <div className="audio-lab-header audio-unit-controls">
        <label>Codec configuration
          <select value={config.codec} onChange={(event) => chooseCodec(event.target.value as AudioHierarchyConfig['codec'])}>
            <option value="aac">AAC-LC · 1,024 sample frames</option><option value="opus">Opus · single stream</option>
          </select>
        </label>
        <label>Packaging
          <select value={config.packaging} onChange={(event) => {
            const packaging = event.target.value as AudioPackaging
            if (config.codec === 'opus') setConfig({ ...config, packaging })
            else if (packaging !== 'opus-rtp') setConfig({ ...config, packaging })
          }}>
            {Object.entries(packagingLabels).filter(([key]) => config.codec === 'opus' || key !== 'opus-rtp')
              .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>PCM sample rate
          <select value={config.rateHz} onChange={(event) => setConfig({ ...config, rateHz: Number(event.target.value) })}>
            {codecRates[config.codec].map((rate) => <option key={rate} value={rate}>{rate.toLocaleString('en-US')} Hz</option>)}
          </select>
        </label>
        <label>Channel count
          <select value={config.channels} onChange={(event) => setConfig({ ...config, channels: Number(event.target.value) })}>
            {Array.from({ length: config.codec === 'aac' ? 8 : 2 }, (_, index) => index + 1)
              .map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        {config.codec === 'opus' && <>
          <label>Opus frame duration
            <select value={durationQuarterMs} onChange={(event) => {
              const duration = opusFrameQuarterMilliseconds.find((value) => value.toString() === event.target.value)
              if (duration) setConfig({ ...config, durationQuarterMs: duration, framesPerPacket: Math.min(config.framesPerPacket, Math.floor(480 / duration)) })
            }}>
              {opusFrameQuarterMilliseconds.map((duration) => <option key={duration} value={duration}>{duration / 4} ms</option>)}
            </select>
          </label>
          <label>Codec frames per Opus packet
            <select value={config.framesPerPacket} onChange={(event) => setConfig({ ...config, framesPerPacket: Number(event.target.value) })}>
              {Array.from({ length: maxFramesPerPacket }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
            </select>
          </label>
        </>}
      </div>
      <div className="audio-unit-scroll" tabIndex={0} aria-label="Audio unit hierarchy diagram" role="region">
        <div className="audio-unit-tree" style={{ width, height }}>
          <svg width={width} height={height} aria-hidden="true">
            {graph.links().map(({ source, target }) => {
              const [sourceX, sourceY] = point(source)
              const [targetX, targetY] = point(target)
              return <path key={target.data.unit} className="audio-unit-tree-link"
                d={pointsLink({ source: [sourceX + buttonHalf, sourceY], target: [targetX - buttonHalf, targetY] }) ?? undefined} />
            })}
            {mapping && packet && sample && (() => {
              const [packetX, packetY] = point(packet)
              const [sampleX, sampleY] = point(sample)
              return <path className="audio-unit-tree-map" d={pointsLink({
                source: [packetX + buttonHalf, packetY], target: [sampleX - buttonHalf, sampleY],
              }) ?? undefined} />
            })()}
          </svg>
          {nodes.map((node) => {
            const [left, top] = point(node)
            const { unit } = node.data
            return unit === 'interval'
              ? <div key={unit} className="audio-unit-tree-root" style={{ left, top }}>Audio path</div>
              : <button key={unit} type="button" className="audio-unit-tree-button" style={{ left, top }}
                data-representation={unit === 'packet' && config.packaging === 'opus-rtp' ? 'transport' : representations[unit]}
                data-inactive={inactive.has(unit)} aria-pressed={selected === unit} onClick={() => setSelected(unit)}>{audioUnitLabels[unit]}</button>
          })}
        </div>
      </div>
      <ul className="audio-legend">
        <li data-representation="pcm">PCM</li><li data-representation="encoded">Encoded</li>
        <li data-representation="packaged">Container</li>{!model.hasContainer && <li data-representation="transport">Transport</li>}
        <li className="audio-unit-legend-link">{model.hasContainer ? 'Solid links group units · dashed link maps packet to timed sample · muted units are absent' : 'Solid links group units · muted units are absent'}</li>
      </ul>
      <div className="audio-stage-readout">
        <div className="audio-unit-controls">
          <label>Inspect audio unit
            <select value={selected} onChange={(event) => setSelected(event.target.value as AudioUnitKind)}>
              {allUnits.map((kind) => <option key={kind} value={kind}>{audioUnitLabels[kind]}</option>)}
            </select>
          </label>
        </div>
        <div aria-live="polite">
          <p><strong>{audioUnitLabels[selected]}</strong> · {descriptions[selected]}</p>
          <p><strong>{inactive.has(selected) ? 'Outside this mapping' : 'Modeled relationship'}</strong> · {facts[selected]}</p>
        </div>
      </div>
    </div>
  )
}
