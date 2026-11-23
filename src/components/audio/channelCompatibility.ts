export const spatialAssets = {
  aac: {
    label: 'AAC-LC 5.1 in MP4',
    codec: 'MPEG-4 AAC-LC · mp4a.40.2 · 48 kHz · 6 channels',
    container: 'MP4 mp4a sample entry and esds carry AAC decoder configuration. This case uses a declared 5.1 channel configuration.',
    decoded: '6 labeled speaker channels',
    kind: 'speakers',
  },
  opus: {
    label: 'Opus 5.1 in Ogg',
    codec: 'Opus multistream · 48 kHz decoded PCM in this case · 6 channels',
    container: 'Ogg OpusHead family 1 defines the speaker order and maps Opus stream outputs to the six channel slots.',
    decoded: '6 labeled speaker channels',
    kind: 'speakers',
  },
  ambisonic: {
    label: 'First-order Ambisonics in Ogg Opus',
    codec: 'Opus multistream · 48 kHz decoded PCM in this case · 4 components',
    container: 'Ogg OpusHead family 2 supplies SN3D-normalized components in ACN order. This example has no extra stereo pair.',
    decoded: '4 ordered sound-field components',
    kind: 'field',
  },
} as const

export const compatibilityStages = {
  syntax: { label: 'Codec syntax / profile', evidence: 'Inspect the actual bitstream and its decoder configuration.' },
  container: { label: 'Container', evidence: 'Inspect the sample entry or identification header and its channel mapping.' },
  decoder: { label: 'Decoder', evidence: 'Decode a channel-identification fixture and verify the PCM output labels and count.' },
  browser: { label: 'Browser / app', evidence: 'Test the exact playback route and compare channel-identification signals at the application boundary.' },
  os: { label: 'OS audio engine', evidence: 'Inspect the selected endpoint and its negotiated mix format and speaker mapping.' },
  device: { label: 'Output device', evidence: 'Check the active device mode and verify each physical route with a test signal.' },
  configuration: { label: 'Output configuration', evidence: 'Check the selected speaker assignment, downmix or spatial renderer in the actual playback path.' },
} as const

export type CompatibilityStage = keyof typeof compatibilityStages
export type SpatialAsset = keyof typeof spatialAssets

export const spatialEndpoints = {
  surround: 'Matching 5.1 speaker labels',
  stereo: 'Stereo speakers · downmix allowed',
  headphones: 'Headphones · binaural renderer available',
  unmapped: 'Headphones · stereo PCM output, no spatial renderer',
} as const

export type SpatialEndpoint = keyof typeof spatialEndpoints

export const compatibilityFaults = {
  healthy: 'Pass source configuration through',
  syntax: 'Wrong codec configuration',
  container: 'Container mapping unavailable',
  decoder: 'Decoder rejects this configuration',
  browser: 'Browser playback path rejects the asset',
  os: 'OS selects a stereo endpoint',
  device: 'Device rejects the selected endpoint format',
} as const

export type CompatibilityFault = keyof typeof compatibilityFaults

export interface CompatibilityStep {
  stage: CompatibilityStage
  status: 'Pass' | 'Stop' | 'Blocked' | 'Downmix' | 'Render' | 'Preserve'
  detail: string
}

export function traceChannelCompatibility(assetId: SpatialAsset, requestedEndpoint: SpatialEndpoint, fault: CompatibilityFault): CompatibilityStep[] {
  if (!Object.hasOwn(spatialAssets, assetId) || !Object.hasOwn(spatialEndpoints, requestedEndpoint) || !Object.hasOwn(compatibilityFaults, fault)) {
    throw new RangeError('Unknown channel compatibility configuration')
  }
  const asset = spatialAssets[assetId]
  const endpoint = fault === 'os' ? 'stereo' : requestedEndpoint
  const field = asset.kind === 'field'
  const endpointChannels = endpoint === 'surround' ? '6' : '2'
  const steps: CompatibilityStep[] = [
    { stage: 'syntax', status: 'Pass', detail: asset.codec },
    { stage: 'container', status: 'Pass', detail: asset.container },
    { stage: 'decoder', status: 'Pass', detail: `Decoder accepts the configuration and outputs ${asset.decoded}. No output-device conversion occurs here.` },
    { stage: 'browser', status: 'Pass', detail: `The modeled browser and app path accepts the asset and carries ${asset.decoded} and their interpretation to the output stage.` },
    {
      stage: 'os', status: 'Pass',
      detail: fault === 'os' ? 'The active system route negotiates stereo. The app will need to render or downmix to two output feeds.' :
        `The negotiated endpoint accepts ${endpointChannels} PCM feeds. The app configures the output stage to produce that format.`,
    },
    { stage: 'device', status: 'Pass', detail: `The device accepts the negotiated ${endpointChannels}-channel PCM format.` },
  ]
  if (endpoint === 'headphones' || (field && endpoint === 'surround')) {
    steps.push({
      stage: 'configuration', status: 'Render',
      detail: endpoint === 'headphones' ? `The app renders ${asset.decoded} into two binaural ear signals.` :
        'An Ambisonic speaker renderer derives five main speaker feeds from the sound-field components. The modeled LFE feed is silent.',
    })
  } else if (field) {
    steps.push({
      stage: 'configuration', status: 'Stop',
      detail: 'This path lacks a sound-field renderer. ACN components cannot be interpreted as a stereo speaker bed.',
    })
  } else if (endpoint === 'surround') {
    steps.push({
      stage: 'configuration', status: 'Preserve',
      detail: 'The six decoded channels are routed by label to the matching outputs. Slot order can change while speaker assignments survive.',
    })
  } else {
    steps.push({
      stage: 'configuration', status: 'Downmix',
      detail: 'The app mixes six decoded channels into left and right speaker feeds. This scenario drops LFE. A stereo headphone output uses the same two feeds when the renderer is absent.',
    })
  }

  const stopped = steps.findIndex(({ stage }) => fault !== 'os' && fault !== 'healthy' && stage === fault)
  if (stopped < 0) return steps
  return steps.map((step, index) => {
    if (index < stopped) return step
    if (index === stopped) return { ...step, status: 'Stop', detail: `Injected condition. ${compatibilityFaults[fault]}.` }
    return { ...step, status: 'Blocked', detail: `Waiting on ${compatibilityStages[steps[stopped].stage].label}. No signal reaches this stage.` }
  })
}
