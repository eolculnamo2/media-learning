import { AacBits, aacChannelCount, aacSampleRates } from './aacBitFields.ts'
import type { AacBitField, AacIssue } from './aacBitFields.ts'

export const maxAscBytes = 64

export interface AudioSpecificConfig {
  fields: AacBitField[]
  issues: AacIssue[]
  signaledObjectType?: number
  coreObjectType?: number
  coreRateHz?: number
  extensionRateHz?: number
  channelConfiguration?: number
  coreChannels?: number
  coreSamplesPerAccessUnit?: number
  sbrPresent?: boolean
  psPresent?: boolean
  remainingBits: number
}

export function aacObjectTypeName(type: number) {
  const names: Partial<Record<number, string>> = {
    1: 'AAC Main', 2: 'AAC-LC', 3: 'AAC SSR', 4: 'AAC LTP', 5: 'SBR',
    17: 'ER AAC-LC', 23: 'ER AAC-LD', 29: 'PS', 39: 'ER AAC-ELD', 42: 'USAC',
  }
  return names[type] ?? `AOT ${type}`
}

function readObjectType(bits: AacBits, name: string) {
  const type = bits.read(name, 5)
  if (type === 0) throw new RangeError(`${name} 0 is reserved`)
  return type === 31 ? 32 + bits.read(`${name} escape`, 6) : type
}

function readRate(bits: AacBits, extension = false) {
  const name = extension ? 'extensionSamplingFrequency' : 'samplingFrequency'
  const index = bits.read(`${name}Index`, 4)
  const rate = index === 15 ? bits.read(name, 24) : aacSampleRates[index]
  if (rate === undefined) throw new RangeError(`${name}Index ${index} is reserved`)
  if (rate === 0) throw new RangeError(`${name} must be positive`)
  return rate
}

function readGaSpecific(bits: AacBits, config: AudioSpecificConfig, type: number) {
  const short = bits.read('frameLengthFlag', 1) === 1
  const depends = bits.read('dependsOnCoreCoder', 1) === 1
  if (depends) {
    bits.read('coreCoderDelay', 14)
    config.issues.push({ kind: 'note', message: 'A core coder dependency is signaled. This field describes a dependency in the coded configuration.' })
  }
  const extension = bits.read('extensionFlag', 1) === 1
  if (type === 23) config.coreSamplesPerAccessUnit = short ? 480 : 512
  if (type === 1 || type === 2 || type === 4 || type === 17) {
    config.coreSamplesPerAccessUnit = short ? 960 : 1024
  }
  if (config.channelConfiguration === 0) {
    config.issues.push({ kind: 'unsupported', message: 'Channel configuration 0 requires parsing a Program Config Element. Later ASC fields depend on its length.' })
    return false
  }
  if (extension) {
    if (type === 17 || type === 23) {
      bits.read('aacSectionDataResilienceFlag', 1)
      bits.read('aacScalefactorDataResilienceFlag', 1)
      bits.read('aacSpectralDataResilienceFlag', 1)
    }
    if (bits.read('extensionFlag3', 1) !== 0) {
      config.issues.push({ kind: 'unsupported', message: 'extensionFlag3 signals unfamiliar configuration data.' })
      return false
    }
  }
  if ((type === 17 || type === 23) && bits.read('epConfig', 2) !== 0) {
    config.issues.push({ kind: 'unsupported', message: 'This inspector handles only epConfig 0 for ER AAC.' })
    return false
  }
  return true
}

function readSyncExtension(bits: AacBits, config: AudioSpecificConfig) {
  if (bits.peek(11) !== 0x2b7) return
  bits.read('syncExtensionType (SBR)', 11)
  const type = readObjectType(bits, 'extensionAudioObjectType')
  if (type !== 5) {
    config.issues.push({ kind: 'unsupported', message: `Sync extension AOT ${type} is outside this inspector’s coverage.` })
    return
  }
  config.sbrPresent = bits.read('sbrPresentFlag', 1) === 1
  if (config.sbrPresent) config.extensionRateHz = readRate(bits, true)
  if (bits.peek(11) === 0x548) {
    bits.read('syncExtensionType (PS)', 11)
    config.psPresent = bits.read('psPresentFlag', 1) === 1
  }
}

export function parseAudioSpecificConfig(bytes: Uint8Array): AudioSpecificConfig {
  const bits = new AacBits(bytes)
  const config: AudioSpecificConfig = { fields: bits.fields, issues: [], remainingBits: 0 }
  try {
    if (bytes.length > maxAscBytes) throw new RangeError(`ASC inspection accepts up to ${maxAscBytes} bytes`)
    const signaled = readObjectType(bits, 'audioObjectType')
    config.signaledObjectType = signaled
    config.coreRateHz = readRate(bits)
    config.channelConfiguration = bits.read('channelConfiguration', 4)
    config.coreChannels = aacChannelCount(config.channelConfiguration)
    if (config.channelConfiguration !== 0 && config.coreChannels === undefined) {
      throw new RangeError(`Channel configuration ${config.channelConfiguration} is reserved`)
    }
    const hierarchical = signaled === 5 || signaled === 29
    let core = signaled
    if (hierarchical) {
      config.sbrPresent = true
      if (signaled === 29) config.psPresent = true
      config.extensionRateHz = readRate(bits, true)
      core = readObjectType(bits, 'coreAudioObjectType')
    }
    config.coreObjectType = core

    if ([1, 2, 3, 4, 17, 23].includes(core)) {
      const complete = readGaSpecific(bits, config, core)
      if (complete && !hierarchical) readSyncExtension(bits, config)
      if (complete && bits.remaining > 0) {
        if (bits.remaining <= 7 && bits.peek(bits.remaining) === 0) {
          bits.read('byte-alignment padding', bits.remaining)
        } else if (!config.issues.some(({ kind }) => kind === 'unsupported')) {
          config.issues.push({ kind: 'unsupported', message: 'Additional ASC bits remain after the supported fields.' })
        }
      }
    } else if (core === 39) {
      const short = bits.read('ELD frameLengthFlag', 1) === 1
      config.coreSamplesPerAccessUnit = short ? 480 : 512
      config.issues.push({ kind: 'unsupported', message: 'Only the ELD frame length flag is read. ELD-specific resilience, LD-SBR and extensions require their own parser.' })
    } else {
      config.issues.push({ kind: 'unsupported', message: `${aacObjectTypeName(core)} needs an object-specific configuration parser.` })
    }
  } catch (error) {
    config.issues.push({ kind: 'invalid', message: (error as Error).message })
  }
  config.remainingBits = bits.remaining
  return config
}
