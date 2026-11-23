const packetProbe = "ffprobe -v error -select_streams a:0 -show_packets -show_entries packet=pts,dts,duration,pos,size:stream=time_base -of compact input.mp4"
const frameProbe = "ffprobe -v error -select_streams a:0 -show_frames -show_entries frame=pts,nb_samples,sample_fmt,channel_layout -of compact input.mp4"
const streamProbe = "ffprobe -v error -select_streams a:0 -show_streams -show_data input.mp4"
const stats = "ffmpeg -hide_banner -i input.wav -af astats -f null -"

const filters = ['FFmpeg n9.1 filter documentation', 'https://github.com/FFmpeg/FFmpeg/blob/n9.1/doc/filters.texi'] as const
const mov = ['FFmpeg n9.1 MOV demuxer', 'https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavformat/mov.c'] as const
const codec = ['FFmpeg n9.1 send/receive API', 'https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavcodec/avcodec.h'] as const
const callback = ['PortAudio v19.7.0 callback contract', 'https://github.com/PortAudio/portaudio/blob/v19.7.0/include/portaudio.h'] as const
const hls = ['RFC 8216 §4.3.2.3', 'https://www.rfc-editor.org/rfc/rfc8216#section-4.3.2.3'] as const
const aac = ['RFC 6416 §7.4 AAC configuration examples', 'https://www.rfc-editor.org/rfc/rfc6416#section-7.4'] as const
const pcm = ['FFmpeg n9.1 sample format definitions', 'https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavutil/samplefmt.h'] as const
const osc = ['FFmpeg n9.1 sampling and timestamp filters', 'https://github.com/FFmpeg/FFmpeg/blob/n9.1/doc/filters.texi'] as const

interface DiagnosticCase {
  id: string
  title: string
  symptom: string
  causes: string
  evidence: string
  command: string
  fix: string
  source: readonly [string, string]
}

export const diagnosticCases: readonly DiagnosticCase[] = [
  { id: 'clicks', title: 'Clicks and pops', symptom: 'A short impulse at a cut, seek or buffer boundary.',
    causes: 'A waveform step, a cold filter state, starvation or discontinuous gain.',
    evidence: 'Compare the last and first PCM samples on both sides of the join. A large first difference with continuous DTS points to signal assembly. Correlate a zero block with callback underruns.',
    command: stats,
    fix: 'Preserve filter state or use a short ramp or crossfade for an intentional edit. A crossfade changes the transition and can change programme length.',
    source: filters },
  { id: 'clipping', title: 'Clipping and integer wrap', symptom: 'Loud passages sound harsh or break up.',
    causes: 'Gain or summing exceeded integer range, the source was already clipped, or reconstruction overshot its sample peaks.',
    evidence: 'Compare peak, true peak and counts at the signed integer rails before and after each gain stage. Saturation flattens peaks, while wrapping flips the sign near full scale.',
    command: "ffmpeg -hide_banner -i input.wav -af ebur128=peak=true -f null -",
    fix: 'Lower gain before the first overload or limit with measured headroom. Attenuation downstream preserves a clipped waveform and limiter processing can alter transients.',
    source: filters },
  { id: 'silence', title: 'Silence and missing output', symptom: 'A track starts silently, disappears or produces no audible output.',
    causes: 'Zero-valued source, an incorrect track selection, gain or mute, decoder failure or an empty output queue.',
    evidence: 'Locate the first stage whose PCM RMS becomes zero or whose output frame count stops advancing. Separate silence samples from a missing decode result or device-inserted zeroes.',
    command: "ffmpeg -hide_banner -i input.mp4 -map 0:a:0 -af silencedetect=n=-60dB:d=0.3 -f null -",
    fix: 'Correct routing or recover the stalled stage. Silence detection uses a threshold and minimum duration, so quiet programme content can qualify.',
    source: filters },
  { id: 'speed', title: 'Wrong speed and pitch', symptom: 'A known tone and the entire programme shift together.',
    causes: 'The PCM or decoder configuration signals the wrong rate, or the playback clock has a large calibration error.',
    evidence: 'Compare the measured tone frequency ratio with the indicated rate ratio and check decoded frames divided by rate. A 48 kHz sequence played at 44.1 kHz has a frequency ratio of 0.91875.',
    command: streamProbe,
    fix: 'Correct proven signaling errors or resample to the target output rate. A tempo-only correction leaves a pitch error if the source rate was misinterpreted.',
    source: osc },
  { id: 'channel-order', title: 'Swapped or missing channels', symptom: 'Dialogue is missing or a one-sided cue plays on the opposite side.',
    causes: 'Misordered planes, a channel mask or assignment mismatch, or an omitted route.',
    evidence: 'Send a distinct impulse into each channel. Compare role labels, slot order, nonzero energy by channel, and speaker output. A count such as six alone cannot identify the center or surround positions.',
    command: stats,
    fix: 'Map roles explicitly with channelmap or pan. Preserve the original layout when the downstream system can accept it.',
    source: filters },
  { id: 'downmix', title: 'Cancellation and downmix', symptom: 'Stereo sounds correct but part of the programme vanishes in mono.',
    causes: 'Opposite polarity, a delay between correlated channels, or incorrect downmix coefficients.',
    evidence: 'Compare each channel RMS with the sum and difference before applying gain. Equal opposite-polarity samples null in a 0.5L + 0.5R sum. A delay creates frequency-dependent nulls.',
    command: "ffmpeg -hide_banner -i input.wav -af 'pan=mono|c0=0.5*c0+0.5*c1,astats' -f null -",
    fix: 'Fix accidental polarity or timing and choose documented mix coefficients. Summation with less attenuation leaves less headroom.',
    source: filters },
  { id: 'pcm-format', title: 'Format, rate and byte order', symptom: 'Harsh noise, invalid float values or repeatable corruption across the whole signal.',
    causes: 'Signedness, endian, width, rate or packed/planar mismatch.',
    evidence: 'Inspect known words before and after reinterpretation, byte stride, frame count and file length. Hex bytes 34 12 decode as signed 4660 little-endian or 13330 big-endian.',
    command: "xxd -g1 -l32 capture.pcm\nffmpeg -v error -f s16le -ar 48000 -ac 2 -i capture.pcm -f null -",
    fix: 'Supply the sender’s exact format and packing contract. Byte swapping addresses word order, while a wrong storage width also changes frame boundaries.',
    source: pcm },
  { id: 'gapless', title: 'Priming, padding and gapless joins', symptom: 'Repeated short pauses at track joins or early programme samples disappear.',
    causes: 'Lost or double-applied leading skip, trailing discard or edit metadata.',
    evidence: 'Compare total decoded sample frames, leading skip, ending discard and intended presented count per clip. Container edits or packet side data can expose the trim.',
    command: "ffprobe -v error -select_streams a:0 -show_packets -show_entries packet=pts,duration:packet_side_data=skip_samples,discard_padding -of compact input.m4a",
    fix: 'Apply each clip’s trim once in the correct time base before joining. Copy workflows depend on destination support for the trim metadata.',
    source: ['RFC 7845 §§4.2–4.4 pre-skip and end trimming', 'https://www.rfc-editor.org/rfc/rfc7845#section-4.2'] },
  { id: 'lip-sync', title: 'Fixed lip sync versus drift', symptom: 'Audio leads or lags picture, with a constant or growing offset.',
    causes: 'Initial path latency or origin mismatch, independent sample clocks, or a rate mismatch.',
    evidence: 'Measure matching clap/flash events at several elapsed times. A fixed intercept implies an origin or latency correction. A slope of 1 ms per 10 s represents 100 ppm.',
    command: "ffmpeg -hide_banner -i input.mp4 -vf showinfo -af ashowinfo -f null -",
    fix: 'Correct the fixed offset once. For a persistent rate difference, drive bounded resampling from measured clock error and decide which clock is master.',
    source: osc },
  { id: 'ticks', title: 'Rounding and timestamp discontinuities', symptom: 'Small gaps accumulate or a seek jumps suddenly in time.',
    causes: 'Repeated rounded packet durations, one incorrect conversion, or a real timeline discontinuity.',
    evidence: 'Rescale cumulative boundaries with integers and compare each DTS with previous DTS + duration. Identify isolated one-tick defects separately from continuous growth and explicit discontinuities.',
    command: packetProbe,
    fix: 'Round absolute boundaries consistently and take their differences. Establish a fresh mapping across a marked discontinuity.',
    source: ['FFmpeg n9.1 rational timestamp rescaling', 'https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavutil/mathematics.h'] },
  { id: 'samples', title: 'Duplicate or missing samples', symptom: 'An impulse repeats, a word skips or content is shorter than expected.',
    causes: 'A lost or retried access unit, quantized splice error, or duplicate PCM copy.',
    evidence: 'Compare transport ordinals and content hashes, then check decoded frame totals against the retained timeline. Consecutive duplicate PTS values alone cannot prove identical PCM.',
    command: frameProbe,
    fix: 'Deduplicate by transport identity or restore the intended splice bounds. Conceal unrecoverable intervals when duration must be maintained.',
    source: codec },
  { id: 'queue-faults', title: 'Underruns and overruns', symptom: 'Audio drops intermittently or latency grows until output stalls.',
    causes: 'Slow or bursty production, a fast consumer, or a queue without effective backpressure.',
    evidence: 'Correlate occupancy, deadlines and monotonic read/write counters. An empty queue at a callback implicates starvation. Full occupancy with rejected writes or deferred data implicates overload.',
    command: "rg 'callback_deadline_us|occupancy_frames|underrun_frames|dropped_frames|deferred_frames' playback.log",
    fix: 'Fix sustained throughput and bound queues with a documented policy. Extra capacity covers transient jitter at the cost of more potential latency.',
    source: callback },
  { id: 'configuration', title: 'Invalid codec configuration, layout or ADTS', symptom: 'Decode will not initialize or only some players accept the stream.',
    causes: 'Wrong audio object type, missing extradata, unsupported channel mapping or invalid ADTS header fields.',
    evidence: 'Compare ASC or stream description against the actual payload kind. Check ADTS sync, layer, rate index, channel configuration and frame length through the next boundary. A plausible sync word alone can be accidental.',
    command: "ffprobe -v error -show_streams -show_data input.aac\nxxd -g1 -l32 input.aac",
    fix: 'Generate compatible configuration from the encoder and match the decoder’s expected framing. Remux only when codec payload and target profile are supported.',
    source: aac },
  { id: 'fragment-tables', title: 'Broken sample tables or tfdt', symptom: 'Decode fails on specific packets, or fragments append with gaps despite complete payloads.',
    causes: 'Out-of-range sample offsets, count mismatch between tables, or a wrong fragment base decode time.',
    evidence: 'Validate stsc, stsz and stco/co64 together against mdat. For fragments, compare tfdt with the previous decode end using trun durations and defaults. Packet position can be valid while timing is invalid.',
    command: packetProbe,
    fix: 'Rebuild index entries from trustworthy sample boundaries and fix the decode origin. A duration-only patch cannot repair invalid byte addresses.',
    source: mov },
  { id: 'boundary-gaps', title: 'Segment boundary gaps', symptom: 'A gap, repeated audio or loss of sync at a rendition switch.',
    causes: 'Independent rounding, different timestamp origins, mismatched trim or a missing discontinuity marker.',
    evidence: 'Compare actual sample boundary times against manifest segment times and neighboring DTS spans. A common target duration does not imply a common codec or video frame boundary.',
    command: "ffprobe -v error -show_packets -show_entries packet=stream_index,dts,duration -of compact playlist.m3u8",
    fix: 'Keep a cumulative sample clock, align switch points and signal intentional discontinuities. Quantized boundaries vary around the advertised target duration.',
    source: hls },
  { id: 'reconfiguration', title: 'Reconfiguration and state loss', symptom: 'Audio drops, glitches or changes layout after a seek, source change or variant switch.',
    causes: 'Stale extradata, discarded preroll, incorrect decoder reuse or a lost filter/resampler history.',
    evidence: 'Compare sample descriptions, codec config, output format, preroll and state transition logs at the boundary. Check when the first valid PCM becomes available after reinitialization.',
    command: streamProbe + "\n" + frameProbe,
    fix: 'Reconfigure where format changes, decode required preroll, and rebuild downstream format-dependent state. A reset can discard useful buffered output.',
    source: codec },
  { id: 'flushing', title: 'Drain, flush and missing tail', symptom: 'The last samples vanish or stale audio leaks after a seek.',
    causes: 'Failed drain at end of stream, flushing while pending output is still needed, or failure to reset after seeking.',
    evidence: 'Count delayed frames emitted after the end-of-input signal and timestamp the last decoded and presented frames. Inspect which queues still contain pre-seek data.',
    command: "ffmpeg -loglevel debug -i input.mp4 -af ashowinfo -f null -",
    fix: 'Drain each buffering stage on end of stream and reset stale state on seek. Then decode preroll before exposing output from the new position.',
    source: codec },
]
