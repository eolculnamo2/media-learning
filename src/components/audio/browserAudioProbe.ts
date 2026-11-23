export type AudioProbeStatus = 'supported' | 'unsupported' | 'unavailable' | 'rejected' | 'observed'

export interface AudioProbeResult {
  name: string
  request: string
  status: AudioProbeStatus
  detail: string
}

const probeProfiles = [
  { name: 'AAC-LC', mime: 'audio/mp4; codecs="mp4a.40.2"', codec: 'mp4a.40.2', sampleRate: 44100, channels: 2, bitrate: 128000 },
  { name: 'Opus', mime: 'audio/webm; codecs="opus"', codec: 'opus', sampleRate: 48000, channels: 2, bitrate: 96000 },
  { name: 'Unregistered codec', mime: 'audio/mp4; codecs="x-audio-reference-test"', codec: 'x-audio-reference-test', sampleRate: 48000, channels: 2, bitrate: 96000 },
] as const

interface ProbeAnswer {
  status: AudioProbeStatus
  detail: string
}

function reported(value: boolean, detail?: string): ProbeAnswer {
  return { status: value ? 'supported' : 'unsupported', detail: detail ?? String(value) }
}

function observed(detail: string): ProbeAnswer {
  return { status: 'observed', detail }
}

async function check(
  name: string, request: string, run?: () => ProbeAnswer | Promise<ProbeAnswer>,
): Promise<AudioProbeResult> {
  if (!run) return { name, request, status: 'unavailable', detail: 'API or method unavailable in this window' }
  try {
    return { name, request, ...await run() }
  } catch (error) {
    return { name, request, status: 'rejected', detail: error instanceof Error ? error.name + ': ' + error.message : String(error) }
  }
}

async function inspectContext(requestedRate?: number): Promise<ProbeAnswer> {
  const context = requestedRate === undefined ? new AudioContext() : new AudioContext({ sampleRate: requestedRate })
  const worklet = typeof context.audioWorklet?.addModule === 'function' && typeof AudioWorkletNode === 'function'
  const state = context.state
  const rate = context.sampleRate
  const { channelCount, maxChannelCount } = context.destination
  await context.close()
  return observed(`${rate} Hz · destination ${channelCount} channels, maximum ${maxChannelCount} · AudioWorklet ${worklet ? 'available' : 'unavailable'} · ${state} → ${context.state}`)
}

/** Runs only on demand in the page window. No decoder, worker, media element playback or connected audio node. */
export async function probeBrowserAudio(
  signal: AbortSignal, publish: (result: AudioProbeResult) => void,
) {
  const emit = (result: AudioProbeResult) => {
    if (!signal.aborted) publish(result)
  }
  const audio = document.createElement('audio')
  const capabilities = navigator.mediaCapabilities
  const profileChecks = probeProfiles.flatMap(({ name, mime, codec, sampleRate, channels, bitrate }) => {
    const request = { codec, sampleRate, numberOfChannels: channels }
    // AAC-LC, 44.1 kHz, channel configuration 2. WebCodecs interprets this as raw AAC plus ASC.
    const aacDescription = [0x12, 0x10]
    const decoderConfig: AudioDecoderConfig = codec === 'mp4a.40.2'
      ? { ...request, description: Uint8Array.from(aacDescription) }
      : request
    const decoderRequest = codec === 'mp4a.40.2'
      ? JSON.stringify({ ...request, description: aacDescription })
      : JSON.stringify(request)
    const encoderConfig: AudioEncoderConfig = { ...request, bitrate }
    return [
      check(`HTML audio · ${name}`, mime, typeof audio.canPlayType === 'function' ? () => {
        const result = audio.canPlayType(mime)
        return reported(result !== '', result || 'Empty string')
      } : undefined),
      check(`MSE · ${name}`, mime, typeof globalThis.MediaSource?.isTypeSupported === 'function'
        ? () => reported(MediaSource.isTypeSupported(mime)) : undefined),
      ...(['file', 'media-source'] as const).map(type => {
        const config: MediaDecodingConfiguration = {
          type, audio: { contentType: mime, channels: String(channels), samplerate: sampleRate, bitrate },
        }
        return check(`MediaCapabilities ${type} · ${name}`, JSON.stringify(config),
          typeof capabilities?.decodingInfo === 'function' ? async () => {
            const { supported, smooth, powerEfficient } = await capabilities.decodingInfo(config)
            return reported(supported, `supported ${supported} · smooth ${smooth} · powerEfficient ${powerEfficient}`)
          } : undefined)
      }),
      check(`AudioDecoder · ${name}`, decoderRequest,
        typeof globalThis.AudioDecoder?.isConfigSupported === 'function' ? async () => {
          const { supported, config } = await AudioDecoder.isConfigSupported(decoderConfig)
          return reported(supported === true, config ? `Browser returned ${config.codec}, ${config.sampleRate} Hz, ${config.numberOfChannels} channels` : undefined)
        } : undefined),
      check(`AudioEncoder · ${name}`, JSON.stringify(encoderConfig),
        typeof globalThis.AudioEncoder?.isConfigSupported === 'function' ? async () => {
          const { supported, config } = await AudioEncoder.isConfigSupported(encoderConfig)
          return reported(supported === true, config ? `Browser returned ${config.codec}, ${config.sampleRate} Hz, ${config.numberOfChannels} channels` : undefined)
        } : undefined),
    ]
  })
  const contextChecks = (async () => {
    for (const sampleRate of [undefined, 44100, 48000]) {
      if (signal.aborted) break
      emit(await check('Web Audio', sampleRate === undefined ? 'AudioContext()' : `AudioContext({ sampleRate: ${sampleRate} })`,
        typeof globalThis.AudioContext === 'function' ? () => inspectContext(sampleRate) : undefined))
    }
  })()
  emit(await check('Window APIs', 'Current window and origin isolation', () => {
    const features = {
      secureContext: globalThis.isSecureContext,
      crossOriginIsolated: globalThis.crossOriginIsolated,
      SharedArrayBuffer: typeof globalThis.SharedArrayBuffer === 'function',
      Atomics: typeof globalThis.Atomics === 'object',
      Worker: typeof globalThis.Worker === 'function',
      AudioData: typeof globalThis.AudioData === 'function',
      EncodedAudioChunk: typeof globalThis.EncodedAudioChunk === 'function',
      'MediaSource.canConstructInDedicatedWorker': globalThis.MediaSource?.canConstructInDedicatedWorker ?? false,
    }
    return observed(Object.entries(features).map(([name, available]) => `${name} ${available}`).join(' · '))
  }))
  await Promise.all([contextChecks, ...profileChecks.map(async (result) => emit(await result))])
}
