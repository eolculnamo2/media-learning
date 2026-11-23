import type { CodecEntry } from './audioCodecTypes.ts'
import { spec, example, deployment, implementation, license, inference } from './audioCodecTypes.ts'

const mpeg4 = spec('ISO/IEC 14496-3:2019 specifies MPEG-4 Audio and its Audio Object Types (AOTs).', 'aac')
const aacPackets = spec('ISO BMFF supplies AudioSpecificConfig during track initialization and access-unit sizes and timestamps in the sample tables. RFC 3640 defines another configurable AU mapping for RTP.', 'aac', 'aacRtp', 'applePriming')
const aacAccess = inference('Initialize from the containing track or transport config, and decode the required lead-in for overlap and any extension state. Apply encoder priming and end trim according to the packaging.', 'aac', 'applePriming')
const aacLoss = inference('A missing AU loses that interval. Transform overlap and extension state may affect subsequent output. Concealment and packet protection depend on the decoder and transport.', 'aac', 'aacRtp')
const aacRatePolicy = spec('The profile and transport set permitted rates. Encode quality and rate-control choices depend on the encoder and material.', 'aac', 'aacTools')
const aacPool = license('Via LA lists the applicable AAC profile in its patent program. Terms and scope depend on the product, implementation and rights involved.', 'aacLicense')
const lowDelayPackets = spec('Configure the specific Audio Object Type with AudioSpecificConfig. Negotiated MPEG-4 Audio transport can carry configuration separately from coded AUs.', 'aac', 'aacLatm')
const lowDelayAccess = inference('At a decoder restart, restore configuration and allow overlap state to settle. Any additional preroll or trim depends on the carriage and encoder.', 'aac', 'aacEld')
const lowDelayStream = deployment('Low-delay communications can use negotiated MPEG-4 Audio carriage. Endpoint support for the AOT and mapping must be established independently.', 'aacLatm', 'aacEld')
const appleBrowser = deployment('Apple defines this HLS audio option for its devices. Test the exact profile, packaging and playback API on the target OS and browser.', 'hls')
const aacBrowser = deployment('Apple specifies AAC in HLS authoring. Chromium’s pinned decode inventory lists AAC-LC for Google Chrome. These identify candidate paths for an explicit device test.', 'hls', 'chromium')
const lowDelayLicense = license('Via LA’s AAC program lists low-delay AAC profiles including AAC-LD and AAC-ELD. Check the exact profile and product scope against the published terms.', 'aacLicense')

export const audioCodecAac = {
  'aac-lc': {
    family: 'perceptual',
    fields: {
      standard: mpeg4,
      method: spec('Perceptual transform coding with MDCT windows, scale factors, spectral quantization and Huffman coding.', 'aac', 'aacTools'),
      profiles: spec('Low Complexity is MPEG-4 Audio Object Type 2. MPEG-2 AAC LC also exists under ISO/IEC 13818-7.', 'aac', 'aacLicense'),
      rates: example('44.1 and 48 kHz are common playback configurations. AudioSpecificConfig supplies the sample frequency.', 'aac', 'hls'),
      channels: spec('Mono, stereo and multichannel configurations. Channel configuration or a Program Config Element supplies the payload channel arrangement.', 'aac', 'aacTools'),
      frames: spec('A common MPEG-4 AAC-LC AU spans 1,024 PCM sample frames, or 21.333 ms at 48 kHz. A 960-sample configuration gives 20 ms at the same rate.', 'aac', 'aacTools'),
      packets: aacPackets,
      applications: deployment('Apple HLS stereo baseline audio and MPEG broadcast audio workflows.', 'hls', 'aacTools'),
      delay: inference('Overlap, frame accumulation and encoder lookahead affect codec delay. MP4 presentation can trim priming with file-level timing information.', 'aacDelay', 'applePriming'),
      bitrate: example('A 128 kb/s stereo rendition is one example. Allowed and useful bitrate depend on rate, channel configuration, and encoder.', 'hls', 'aacTools'),
      access: aacAccess,
      loss: aacLoss,
      mapping: spec('MP4 signals MPEG-4 AAC-LC as mp4a.40.2, with decoder initialization carried in AudioSpecificConfig.', 'hls', 'aac'),
      streaming: deployment('HLS supports AAC stereo. RTP MPEG4-GENERIC uses a separately negotiated AU header format.', 'hls', 'aacRtp'),
      deployment: aacBrowser,
      licensing: aacPool,
      tradeoffs: inference('A widely specified delivery profile with a relatively long transform span for interactive latency goals.', 'hls', 'aacDelay'),
    },
    scenarios: {
      'browser-streaming': aacBrowser,
      'live-broadcast': deployment('AAC-LC is a candidate in MPEG broadcast workflows where the profile and receiver set agree.', 'aacTools'),
      'multichannel-contribution': inference('AAC-LC can carry agreed channel configurations as a lossy contribution option. Confirm channel order and acceptable generation loss.', 'aac', 'aacTools'),
    },
  },
  'he-aac-v1': {
    family: 'perceptual',
    fields: {
      standard: mpeg4,
      method: spec('AAC-LC core plus Spectral Band Replication (SBR), which reconstructs upper-band content from the core waveform and parametric side information.', 'aac', 'aacTools'),
      profiles: spec('HE-AAC v1 uses SBR, signaled by AOT 5 for explicit hierarchical configuration. The core remains AAC-LC.', 'aac', 'aacTools'),
      rates: example('A 24 kHz core and 48 kHz output form a dual-rate example. Determine the rate used by each clock and configuration field.', 'aac', 'aacTools'),
      channels: spec('The core supports channel configurations including stereo and multichannel. SBR itself addresses frequency bandwidth.', 'aac', 'aacTools'),
      frames: example('1,024 core samples at 24 kHz correspond to 2,048 output samples at 48 kHz, spanning about 42.667 ms. Other configurations change this count or duration.', 'aac', 'aacTools'),
      packets: aacPackets,
      applications: deployment('Low-bitrate radio and television profiles, and HE-AAC audio in Apple HLS.', 'aacTools', 'hls'),
      delay: inference('Compare core frame collection, transform overlap and SBR filter-bank delay at their respective rates. These are separate from segment and player buffering.', 'aacDelay', 'aacEld'),
      bitrate: aacRatePolicy,
      access: aacAccess,
      loss: aacLoss,
      mapping: spec('Apple HLS lists explicit mp4a.40.5. Inspect AudioSpecificConfig and in-band signaling for the actual core and extension behavior.', 'hls', 'aac'),
      streaming: deployment('Use a compatible HLS or broadcast packaging profile. RFC 6416 describes LATM with MPEG-4 Audio configuration over RTP.', 'hls', 'aacTools', 'aacLatm'),
      deployment: appleBrowser,
      licensing: aacPool,
      tradeoffs: inference('SBR can retain a broad output band at lower rates, in exchange for reconstructed high-band detail and more decoder state.', 'aacTools', 'aacDelay'),
    },
    scenarios: {
      'browser-streaming': appleBrowser,
      'live-broadcast': deployment('Broadcast profiles use HE-AAC where receivers understand SBR signaling.', 'aacTools'),
      'bandwidth-constrained': inference('Consider SBR when a radio or streaming service needs a low-rate rendition. Listen to the resulting high-band reconstruction on target material.', 'aacTools'),
    },
  },
  'he-aac-v2': {
    family: 'perceptual',
    fields: {
      standard: mpeg4,
      method: spec('AAC-LC with SBR and Parametric Stereo (PS). PS uses transmitted spatial parameters to synthesize stereo from a mono core.', 'aac', 'aacTools'),
      profiles: spec('HE-AAC v2 adds Parametric Stereo, AOT 29 in explicit hierarchical configuration.', 'aac', 'aacTools'),
      rates: example('A 24 kHz mono core can supply 48 kHz stereo output in a dual-rate configuration.', 'aac', 'aacTools'),
      channels: spec('The characteristic v2 case is one coded core channel reconstructed as two output channels via PS.', 'aac', 'aacTools'),
      frames: example('With a 1,024-sample, 24 kHz core and 2:1 SBR, each AU spans about 42.667 ms and produces 2,048 samples per output channel at 48 kHz.', 'aac', 'aacTools'),
      packets: aacPackets,
      applications: deployment('Low-rate stereo radio and constrained streaming renditions.', 'aacTools', 'hls'),
      delay: inference('Core collection, transform overlap and extension filter banks contribute to delay. Packet and playout depth remain separate.', 'aacDelay', 'aacTools'),
      bitrate: aacRatePolicy,
      access: aacAccess,
      loss: aacLoss,
      mapping: spec('Explicit MP4 signaling can use mp4a.40.29. Read the actual AudioSpecificConfig and extension signaling to identify the decoded layout.', 'hls', 'aac'),
      streaming: deployment('Apple HLS lists HE-AAC v2. Validate a PS-capable endpoint to obtain stereo.', 'hls', 'aacTools'),
      deployment: appleBrowser,
      licensing: aacPool,
      tradeoffs: inference('PS reduces stereo side information at low bitrates. Stereo separation and localization depend on how well the parametric model fits the material.', 'aacTools'),
    },
    scenarios: {
      'browser-streaming': appleBrowser,
      'live-broadcast': deployment('Useful in radio profiles and receivers that expressly support HE-AAC v2.', 'aacTools'),
      'bandwidth-constrained': inference('A parametric stereo rendition is a candidate when the available bitrate is tight and the receiver supports PS.', 'aacTools'),
    },
  },
  'aac-ld': {
    family: 'perceptual',
    fields: {
      standard: mpeg4,
      method: spec('Low-delay AAC transform coding uses a shorter frame and reduced filter-bank delay to suit interactive use.', 'aac', 'aacEldFamily'),
      profiles: spec('ER AAC LD, Audio Object Type 23.', 'aac', 'ffmpegAac'),
      rates: example('48 kHz is the example rate used for low-delay frame and delay calculations.', 'aacEldFamily'),
      channels: spec('The MPEG-4 Audio configuration specifies channel arrangement. Point-to-point use often selects mono or stereo.', 'aac', 'aacEldFamily'),
      frames: spec('480- and 512-sample modes span 10 ms and about 10.667 ms at 48 kHz.', 'aacEldFamily'),
      packets: lowDelayPackets,
      applications: deployment('Interactive conferencing and communications paths with explicit AAC-LD support.', 'aacEldFamily'),
      delay: example('The cited 480-sample, 48 kHz example uses 480 samples of collection and 480 of transform delay, totaling 20 ms before packet and network delays.', 'aacEldFamily'),
      bitrate: example('Select the bitrate for the implementation and channel count. The codec designers’ low-delay comparison evaluates specific configurations and rates.', 'aacEldFamily'),
      access: lowDelayAccess,
      loss: aacLoss,
      mapping: spec('AOT 23 in AudioSpecificConfig identifies ER AAC LD. Classic ADTS profile bits alone cannot express it.', 'aac', 'ffmpegAac'),
      streaming: lowDelayStream,
      deployment: implementation('FFmpeg n8.0 AAC decoder source contains ER AAC LD configuration handling. This is evidence for that implementation, with decoder behavior dependent on stream details.', 'ffmpegAac'),
      licensing: lowDelayLicense,
      tradeoffs: inference('Shorter frames reduce transform and collection delay. Specialized endpoint support and less frequency resolution at a comparable sample rate are tradeoffs.', 'aacEldFamily'),
    },
    scenarios: {
      'interactive-communication': deployment('A short-frame speech and music option for endpoints that support AOT 23.', 'aacEldFamily'),
      'low-latency': example('The measured quantity in the cited 480-sample configuration is 20 ms of algorithmic delay at 48 kHz.', 'aacEldFamily'),
    },
  },
  'aac-eld': {
    family: 'perceptual',
    fields: {
      standard: spec('MPEG-4 Audio specifies ER AAC ELD. The codec designers documented the enhanced low-delay filter bank in 2008.', 'aac', 'aacEld'),
      method: spec('Low-delay MDCT and optional low-delay SBR with a filter bank designed to reduce latency.', 'aac', 'aacEld'),
      profiles: spec('ER AAC ELD is AOT 39. SBR mode and further AAC-ELD family enhancements depend on configuration.', 'aac', 'aacEldFamily'),
      rates: example('48 kHz decoded PCM in the design paper’s latency example. Read the SBR and frame configuration to establish core and output rates.', 'aacEldFamily'),
      channels: spec('Use the AOT’s channel configuration and receiver feature set. Low-delay stereo extensions are configuration-dependent.', 'aac', 'aacEldFamily'),
      frames: spec('480 and 512 samples in the cited core modes. At a 48 kHz core rate these give 10 and about 10.667 ms. SBR can change the output sample count and rate.', 'aacEld', 'aacEldFamily'),
      packets: lowDelayPackets,
      applications: deployment('Full-band interactive communication in a negotiated ecosystem.', 'aacEldFamily'),
      delay: example('The codec designers give about 15.7 ms algorithmic delay for a specific 48 kHz SBR mode. A device adds buffering, transport and rendering time.', 'aacEldFamily'),
      bitrate: example('Low-delay SBR targets lower-rate operation. The evaluation points in the design paper are codec and test-configuration examples.', 'aacEld', 'aacEldFamily'),
      access: lowDelayAccess,
      loss: aacLoss,
      mapping: spec('The escaped MPEG-4 Audio Object Type field can signal 39. Then parse ELD-specific configuration and any extension data.', 'aac', 'ffmpegAac'),
      streaming: lowDelayStream,
      deployment: implementation('FFmpeg n8.0 contains ER AAC ELD parsing and explicit unsupported branches. Confirm the chosen SBR and extension configuration with the actual decoder.', 'ffmpegAac'),
      licensing: lowDelayLicense,
      tradeoffs: inference('Short algorithmic delay with configuration-sensitive bandwidth and complexity. Generic AAC decode capability does not identify ELD support.', 'aacEldFamily', 'ffmpegAac'),
    },
    scenarios: {
      'interactive-communication': deployment('AAC-ELD targets interactive full-band audio where the encoder and decoder agree on the ELD features.', 'aacEld'),
      'low-latency': example('The cited 48 kHz low-delay SBR design example reports about 15.7 ms of algorithmic delay.', 'aacEldFamily'),
    },
  },
  'xhe-aac': {
    family: 'perceptual',
    fields: {
      standard: spec('ISO/IEC 23003-3:2020 specifies Unified Speech and Audio Coding (USAC). xHE-AAC is the extended high-efficiency profile used in delivery systems.', 'usac', 'xhe'),
      method: spec('USAC combines transform-based perceptual coding and speech source modeling, with bandwidth and spatial extensions.', 'usac'),
      profiles: spec('MPEG-4 Audio Object Type 42 identifies USAC. Profile and service constraints determine the available feature set.', 'aac', 'usac', 'xhe'),
      rates: example('The configuration carries sample-frequency information. An output rate such as 48 kHz alone is insufficient to infer the core frame size or the SBR ratio.', 'usac', 'ffmpegUsac'),
      channels: spec('USAC defines single-channel and multichannel coding. The xHE-AAC delivery profile and receiver can impose narrower limits.', 'usac', 'xhe'),
      frames: spec('The coreSbrFrameLengthIndex selects a core frame length and SBR ratio. Read that configuration to calculate samples per AU and duration.', 'usac', 'ffmpegUsac'),
      packets: spec('Carry USAC-specific decoder configuration with the MPEG-4 Audio initialization. USAC audio preroll can carry config and AUs for starting or transitioning a decoder.', 'usac', 'ffmpegUsac'),
      applications: deployment('Low-rate adaptive streaming and digital radio are named xHE-AAC deployment paths.', 'xhe'),
      delay: inference('Core coding mode, frame length, SBR and startup preroll matter. Infer neither codec nor playback delay from a nominal sampling rate alone.', 'usac', 'ffmpegUsac'),
      bitrate: example('Fraunhofer advertises a delivery range starting at 6 kb/s for mono and 12 kb/s for stereo. These are vendor operating points with no quality guarantee for individual encodes.', 'xhe'),
      access: spec('Use the USAC independence and AudioPreRoll signaling as applicable. A switching point can include earlier AUs to re-establish codec state.', 'usac', 'ffmpegUsac'),
      loss: inference('If a missing packet removes a preroll or configuration update, resume at a suitable independent access point. Concealment depends on decoder behavior.', 'usac', 'ffmpegUsac'),
      mapping: spec('MP4 signaling uses mp4a.40.42 for USAC. The decoder still needs the profile-compatible configuration and AU timing.', 'hls', 'usac'),
      streaming: deployment('Apple HLS authoring lists xHE-AAC. The applicable protocol profile determines initialization, adaptation and fallback.', 'hls', 'xhe'),
      deployment: implementation('The pinned Chromium decode inventory lists xHE-AAC for specific Chrome OS-platform paths. FFmpeg n8.0 includes a USAC decoder with explicit unsupported code paths and a bounded feature set.', 'chromium', 'ffmpegUsac'),
      licensing: license('Via LA lists xHE-AAC and MPEG-D DRC in its AAC program scope. The scope is stated by the pool and applies subject to its terms.', 'aacLicense'),
      tradeoffs: inference('Designed for varied speech and music under constrained rates. Switching, preroll and decoder coverage require explicit checks.', 'usac', 'xhe', 'ffmpegUsac'),
    },
    scenarios: {
      'browser-streaming': deployment('Apple HLS lists xHE-AAC and the Chromium inventory identifies selected platform paths. Verify the target before omitting a fallback.', 'hls', 'chromium'),
      'live-broadcast': deployment('Digital radio is a documented xHE-AAC use case. Establish the system profile and receiver set.', 'xhe'),
      'bandwidth-constrained': deployment('Fraunhofer documents low-rate speech and music delivery configurations for xHE-AAC.', 'xhe'),
    },
  },
} satisfies Record<string, CodecEntry>
