# Audio engineering reference implementation backlog

Implement the audio reference as a sequence of working additions to the existing media-learning app. This backlog covers all 29 proposed chapters, the frequency transforms material, the shared workbench, and the final verification pass. The numbered order below is the implementation order. The chapter navigation can follow the curriculum order in the brief.

## Agent handoff

1. Pick the first unchecked task. Confirm its prerequisites and read any implementation notes left by the preceding agent. Carry forward the shared models and public links.
2. Deliver the chapter content, working visualizations, sources, and relevant tests together. Each nested checkbox describes an independently verifiable deliverable. Check it only when it works from the application and its acceptance evidence is available.
3. Add a short handoff under the task with routes and anchors, modules or fixtures the next task should reuse, checks run and their results, and any remaining work. Leave an incomplete item unchecked and document the specific gap. A later task can proceed if it does not depend on that gap.
4. Keep the application buildable after every handoff. Register a chapter in public navigation and search when its content is ready. Preserve an inventory of all intended chapters in this file throughout implementation.

## Repository starting points

| Concern | Existing code and decision to carry forward |
| --- | --- |
| Routes and navigation | `src/App.tsx` owns the top navigation and React Router route table. Add an Audio engineering entry and a nested reference under the proposed `/audio` path. Use chapter slugs and section anchors as stable link targets. |
| Educational layout | `src/pages/ColorSciencePage.tsx` and `src/pages/WebCodecsPage.tsx` provide chapter navigation, disclosure, and interactive reference precedents. Follow their existing design language. |
| Data, simulations, and D3 | `src/components/color/colorModel.ts`, `src/components/webcodecs/bufferModel.ts`, and `src/data/audioPipeline.ts` show standalone model patterns. `src/components/containers/ContainerExplorer.tsx` and `src/pages/ManifestExplorerPage.tsx` show D3 hierarchy, inspection, and timeline patterns. |
| MP4 and containers | Link to `/boxes`, `/samples`, `/containers`, and `/dash-fragments`. Review `src/data/containerExamples.ts` before extracting common logic. Its current sample offset helper starts with a known chunk, so the audio chapter needs full sample-to-chunk and timestamp reconstruction. |
| Browser and delivery | Link to `/webcodecs#capabilities`, `/webcodecs#api-pipelines`, `/browser-dash-mse`, and `/manifests` at relevant explanations. Reuse or adapt the existing worklet and sync examples where their assumptions match. |
| Codecs and FFmpeg | Review `src/data/codecs.ts`, `src/pages/FFmpegPage.tsx`, and `src/data/ffmpeg-internals/`. Extend structured data where it fits and use the FFmpeg source inventory and reference patterns. Verify the FFmpeg version used for any new concrete source claim. |
| Checks | Run `npm exec -- tsc -b`, `node --experimental-strip-types --test tests/*.test.mjs`, `npm run lint`, and `npm run build`. The build also runs TypeScript. Run focused ESLint for files owned by the slice. Before implementation, TypeScript, all nine existing Node test files, and the production build passed. The build reported a chunk-size warning. Repository lint reported five pre-existing errors and six warnings in `Visualizations.tsx`, `CodecViz.tsx`, `BrowserDashMsePage.tsx`, and `DesktopPlayerPage.tsx`. Use `tests/webcodecs.browser.mjs` as a precedent for browser acceptance. |

## Acceptance shared by all tasks

- Start from the engineering question and give the essential explanation in the reading flow. Add a worked example with units, a misconception or failure mode, a predict-before-reveal exercise, and mathematical or implementation detail where appropriate. Write for an experienced engineer.
- Cite primary sources near the claims. Record applicable edition or version, and distinguish normative behavior, common practice, implementation behavior, and runtime observations. Treat codec quality and compatibility claims as evidence-dependent. Paraphrase standards.
- Keep calculations and simulations in deterministic TypeScript modules independent of React and D3 where practical. Establish explicit units, validated input boundaries, exact integer or rational timing and file offsets where required, and documented rounding and serialization. Use floating point for signal processing and chart display as appropriate.
- Use D3 to show meaningful changes in signals, bits, memory, timelines, and queues. Apply consistent semantics for PCM, encoded data, metadata, payloads, decode and presentation time, trim regions, clock domains, and faults. Give interactive graphics keyboard-operable controls and an accessible textual readout. Include legends and focused inspection, with zoom or pan where it aids dense displays.
- Where animation is useful, provide deterministic stepping, pause, reset, and speed control and respect reduced motion. Stop timers and release resources when the chapter or visualization is left. Audio starts after an explicit user action, with conservative default gain and a stop control.
- Label parsed metadata, derived values, decoded audio, modeled behavior, and unsupported fields beside the relevant results. Synthetic packet sizes and codec behavior need explicit simulation labels. All file inspection stays client-side. Bound bytes read per operation and in total, as well as scan depth, record count, and displayed output. Cancel or disregard stale reads after file replacement or navigation.
- Run relevant model and malformed-input tests plus a browser check of the changed entry points, deep links, interactions, and mobile layout. Prefer reproducible fixtures and independent expected values. When useful, record an FFmpeg fixture generation command, the tool version, and ffprobe output alongside the case. A route, heading, or placeholder does not satisfy a deliverable.

## Sequential tasks

### 01 Audio reference foundation and The Audio Universe

- [x] Build the reference shell and its first complete chapter. Add persistent chapter navigation, next and previous links, stable deep links with heading focus, and a chapter/section search index designed to accept glossary and formula records. Use scoped styles and a chapter-level loading boundary so the reference can grow without loading all chapter code up front.
- [x] Deliver the selectable microphone-to-speaker pipeline in D3. Follow the same signal through pressure, analog voltage, PCM, processing, encoded access units, muxing, transport, demuxing, decoding, buffered PCM, and output. Each stage shows input, output, units, responsibilities, algorithms, common errors, and available cross-links.
- [x] Include WAV recording, AAC/MP4, live A/V, DASH playback, low-latency communication, transcoding versus remuxing, and multichannel presets. Demonstrate which stages and representations each path uses.
- [x] Define chapter metadata, accessible visualization conventions, and the first shared pipeline/timeline controls as needed by this slice. Verify direct navigation, search, back/forward, keyboard selection, and reset.

**Handoff**

- `/#/audio` opens `/#/audio/the-audio-universe`. The chapter exposes `#signal-chain`, `#pipeline`, `#worked-example`, and `#practice`. For task 02, add the chapter and its section metadata to `src/components/audio/referenceIndex.ts`, then register its lazy component in `chapterViews` in `src/pages/audio/AudioReferencePage.tsx`. Use `AudioSection` for heading anchors and `audioChapterHref` for audio links. The ordered registry drives chapter navigation and the pager. The second argument to `buildAudioSearchIndex` accepts glossary and formula records with chapter and anchor destinations.
- Reuse `AudioTraceControls` for discrete previous, next, and reset actions. The scoped audio palette maps pressure/voltage, PCM, codec payload, packaging, and transport to named CSS variables. Pair any graphic with native controls, a legend where needed, and a textual inspection readout. The first chapter traces nine presets, including two multichannel paths. `universePipeline.ts` holds the deterministic presets, tone, and byte budgets. Payload sizes are modeled and reference waveforms represent a tagged interval.
- TypeScript, all 10 Node test files, focused ESLint, and the production build passed. The build emitted a separate chapter chunk and retained the existing chunk-size warning. Repository lint retained its baseline five errors and six warnings.
- `node tests/audioUniverse.browser.mjs` passed with a Vite server on port 5178 and Chrome 158 CDP on port 9230. It covered direct links and heading focus, keyboard choices, browser history, search, all nine presets, reset, the exercise disclosure, primary navigation, and the 390 px layout. A temporary second chapter verified actual previous/next navigation and focus in Chrome. The workspace pager gains its first adjacent link when task 02 publishes.

### 02 Digital Audio and PCM

Prerequisite 01.

- [x] Add reusable sample rate, channel count, sample index, samples-per-channel, sample-frame count, sample format, byte size, and storage width types and calculations. Document signed, unsigned, and floating-point PCM, endian order, clipping, dynamic range, SNR, dither, noise shaping, and valid bits versus storage bits.
- [x] Implement the ADC simulator with signal, frequency, amplitude, sample rate, and bit depth controls. Show the continuous reference, measured samples, quantized points, error, and a band-limited reconstruction demonstration. Compare an above-Nyquist tone with an alias that produces the same discrete samples at the same phase convention. Teach anti-alias and reconstruction filtering.
- [x] Build an editable PCM inspector with decimal, hex, binary, signed values, normalized amplitude, and both byte orders. Explain endpoint normalization and identify formats and precisions supported by the inspector.
- [x] Test known bytes and extrema, packed 24-bit versus 24 valid bits in 32-bit storage, duration invariance with channel count, clipping, quantizer bounds, and alias equivalence. Publish and link the chapter.

**Handoff**

- `/#/audio/digital-audio-and-pcm` is registered in the chapter nav, pager, and search. Its anchors are `#sample-frames`, `#adc-simulator`, `#quantization`, `#pcm-inspector`, and `#practice`.
- Tasks 03–05 can reuse `src/components/audio/pcmModel.ts` for validated sample rates and channel counts, exact bigint positions and payload sizes, and integer and float PCM words. `pcmTimeSeconds` returns an unreduced numerator and denominator in seconds. `pcmMetrics` assumes tightly stored channel values and counts bytes using storage width. Serialize bigint fields as decimal strings at JSON boundaries. The integer word helpers use high-aligned valid bits, expose raw low padding, and preserve endianness separately from the numeric word.
- `adcModel.ts` provides signed quantization through the PCM model, zero-phase cosine alias folding, and finite-record sinc reconstruction. The ideal anti-alias filter removes modeled tones at or above Nyquist. The finite record adds 32 samples on each side and treats the remainder as zero. ADC amplitudes and chart calculations use floating point.
- TypeScript, all 11 Node test files, focused ESLint, and the production build passed. The build emitted a separate PCM chapter chunk and the existing large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/digitalAudioPcm.browser.mjs` and `node tests/audioUniverse.browser.mjs` passed with Vite on port 5178 and headless Chrome 158 CDP on port 9230. The PCM check covers direct links, keyboard ADC controls and reset, packed and padded PCM, malformed byte counts, float codes, search, pager and history focus, the exercise, and 390 px layout. `tests/audioBrowser.mjs` holds the shared CDP driver. Run the scripts sequentially when sharing a Chrome tab.

### 03 Physics of Sound

Prerequisite 02.

- [x] Teach pressure, amplitude, frequency, period, wavelength, phase, superposition, harmonics, fundamentals, timbre, hearing sensitivity, and linear versus logarithmic measures with explicit units.
- [x] Build waveform controls and selectable period, peak, and zero-crossing markers. Build multitone superposition with constructive, destructive, and phase cancellation presets.
- [x] Build adjustable square, triangle, and sawtooth harmonic synthesis. Link the selected component between time and frequency views. If the spectrum uses the configured component list, label it accordingly and link the measured FFT view when task 08 lands.
- [x] Add opt-in audible playback where practical and verify start, stop, and cleanup. Test representative period, wavelength, harmonic, and phase cancellation examples.

**Handoff**

- `/#/audio/physics-of-sound` is registered in the chapter navigation, pager, and search. Its anchors are `#waveform`, `#superposition`, `#harmonics`, `#levels-and-hearing`, and `#practice`.
- Reuse `src/components/audio/soundModel.ts` for period and wavelength, pressure and SPL, tone summation, and signed Fourier sine coefficients in Pa. Phase inputs are in degrees and model time is in seconds. Mix RMS assumes an interval containing complete cycles of both tones. The harmonic spectrum displays configured peak magnitudes, and its inspector preserves signed coefficients and phase. When task 08 publishes, link from `#harmonics` to the measured FFT lab.
- `useSoundPreview.ts` owns one preview at a time. Each user action snapshots current settings into a two-second, 48 kHz mono buffer with fixed gain and short edge fades. The context closes on Stop, another preview, natural completion, or chapter exit.
- TypeScript, all 12 Node test files, focused ESLint, and production build passed. The build emitted a separate Physics of Sound chapter chunk and the existing large-chunk warning. Repository lint retained its baseline five errors and six warnings.
- `node tests/physicsOfSound.browser.mjs`, `node tests/digitalAudioPcm.browser.mjs`, and `node tests/audioUniverse.browser.mjs` passed sequentially with Vite on port 5178 and Chrome CDP on port 9230. The Physics of Sound check covers deep links, search, the three labs, keyboard controls, native Web Audio samples and context lifecycle, the exercise disclosure, and a 390 px layout with reduced motion enabled. Audio verification covers the browser graph and sample data.

### 04 Audio Mathematics and exact units

Prerequisite 02.

- [x] Build shared exact rational time-base arithmetic with named rounding policies, signed timestamps, large sample counts and offsets, and explicit conversion between exact values and formatting. Reuse the FFmpeg time helper where its semantics fit.
- [x] Build the formula reference and calculators for count and duration, bytes per sample frame, PCM storage and bitrate, encoded average bitrate, codec frame duration and cadence, sample-index/time conversion, time-base conversion, channel memory, peak/RMS/dB/dBFS, dynamic range, resampling ratio, ppm drift, cumulative error, and segment sample alignment.
- [x] For each entry include purpose, variables and units, assumptions, a worked example, common mistakes, and related formulas. Verify the 48 kHz, 16-bit stereo example with 48,000 sample frames, 96,000 channel values, 192,000 bytes, and 1,536,000 bits per second.
- [x] Test positive and negative rounding, ties, exact and inexact conversions, large values beyond safe Number integers, invalid inputs, and channel-count invariants. Expose formula metadata to reference search.

**Handoff**

- `/#/audio/audio-mathematics` is registered in navigation, the pager, and search. The overview anchors are `#exact-units`, `#worked-example`, `#formulas`, and `#practice`. The 14 formula headings have stable anchors listed in `src/components/audio/audioFormulaIndex.ts`. Later chapters can link directly to `#time-base`, `#channel-memory`, `#cumulative-error`, and `#segment-alignment`. Formula search metadata stays lightweight and the calculators load with the chapter.
- Reuse `src/data/exactRational.ts` for reduced bigint fractions, seconds-per-tick bases, rescaling, signed rounding, and exact/error readouts. Rescale error is the rounded destination instant minus the original instant. Six policies include nearest with ties away from zero and nearest with ties to even. Serialize counts as decimal strings and fractions with `serializeRational`. `formatDecimal` is display-only and defaults to 12 places. FFmpeg's `formatSeconds` delegates to it. The FFmpeg reader retains its signed C range, unreduced return values, and missing-timestamp handling.
- `src/components/audio/audioMathModel.ts` reuses the PCM model and adds fixed-cadence, packed/contiguous-planar offsets, bitrate, drift, level, and alignment calculations. The channel offsets assume tightly stored values and no plane padding. The alignment lab assumes a shared zero origin and constant decoded sample frames per codec unit. It shows fixed-count and absolute-boundary rounding with exact readouts and an eight-boundary D3 window. Only plot coordinates and signal levels use floating point. Signal level uses the normalized sample peak of 1 as its dBFS reference for both peak and RMS.
- TypeScript, all 13 Node test files, focused ESLint, and production build passed. The build emitted a separate Audio Mathematics chapter chunk and the existing large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/audioMathematics.browser.mjs` and the three earlier audio browser scripts passed sequentially with Vite on port 5178 and headless Chrome CDP on port 9230. The new check covers signed rounding, invalid input recovery, all calculator defaults, the stereo PCM example, large byte offsets and alignment positions, search and heading focus, keyboard controls, history, and 390 px layout.

### 05 Samples, Frames, Packets and Buffers

Prerequisites 02 and 04.

- [x] Publish terminology and a selectable D3 hierarchy for scalar channel values, sample frames, PCM blocks, codec frames, access units, packets, container samples, chunks, segments, and device buffers. Include AVFrame, AVPacket, AudioData, and EncodedAudioChunk. Define typed identities and relationships that later chapters can reuse. Vary codec configuration, rate, channels, and frame duration, showing where relationships depend on mapping or packetization.
- [x] Build a packed/planar memory inspector with strides, plane pointers, ownership, alignment, padding, and highlighted byte offsets for mono, stereo, 5.1, 7.1, and 16-channel cases.
- [x] Build the capture-block-to-encoder FIFO simulator with residual carry, fixed and variable input examples, and explicit final partial frame and end-of-stream policy. Test byte offsets, frame emission across block boundaries, and partial-block behavior.

**Handoff**

- `/#/audio/samples-frames-packets-and-buffers` is registered in chapter navigation, the pager, and search. The anchors are `#unit-hierarchy`, `#api-boundaries`, `#pcm-memory`, `#capture-fifo`, and `#practice`. The hierarchy compares native AAC-LC and single-stream Opus examples through flat MP4, fragmented MP4, and Opus RTP. Codec and container counts describe modeled, untrimmed intervals.
- Reuse `src/components/audio/audioUnits.ts` for zero-based, kind-specific `AudioUnitId` values, typed `AudioUnitRelationship` groups and mappings, and exact codec frame and packet duration. Unit identities are stream-local and ordinals from different kinds require a mapping. For task 06, `pcmMemory.ts` accepts ordered channel counts, PCM formats, frame counts, backing mode, base bytes, and plane alignment. `address(frameIndex, channelIndex)` returns the allocation identity, plane pointer, and half-open bigint byte range. The inspector uses illustrative channel orders. `captureFifo.ts` records sample-clock spans and their capture block offsets across full and partial submissions, models pad/short/drop, and signals when to drain. Serialize bigint quantities as decimal strings at JSON boundaries.
- TypeScript, all 14 Node test files, the seven focused model tests, focused ESLint, and the production build passed. The build emitted a separate chapter chunk and retained the existing large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/audioUnits.browser.mjs` and the four preceding audio browser checks passed sequentially with Vite on port 5178 and headless Chrome CDP on port 9230. Task 05 covers the mapping and configuration controls, all five channel presets, exact address changes, fixed and variable carry, pad/short/drop, play and pause, search, history and anchor focus, and the 390 px layout.

### 06 Channels and Spatial Audio

Prerequisite 05.

- [x] Document channel count versus semantic layout and order, masks and mapping, stereo, dual mono, surround, LFE, objects, ambisonics, binaural audio, mid-side, correlation, and coupling.
- [x] Build a D3 speaker layout and channel memory explorer with ordering conventions, assignment, reordering, mute, and solo. Build editable mixing matrices for stereo to mono, 5.1 and 7.1 to stereo, and custom layouts. Display each multiply and sum, coefficients, LFE policy, gain and headroom.
- [x] Build the compatibility explorer through codec syntax/profile, container, decoder, browser, OS, device, and output configuration. Explain preservation, decoding, rendering, and downmixing. Test identity, reorder, cancellation, expected matrix products, and clipping.

**Handoff**

- `/#/audio/channels-and-spatial-audio` is registered in chapter navigation, the pager, and search. Its anchors are `#channel-layouts`, `#speaker-memory`, `#mixing-matrix`, `#spatial-formats`, `#compatibility`, and `#practice`. The speaker lab can reorder tagged PCM between WAVE and Ogg Opus orders, assign and monitor routes, and show exact packed and contiguous planar addresses through `pcmMemory.ts`.
- Reuse `src/components/audio/channelModel.ts` for named WAVE speaker bits, example speaker orders, zero-based source-slot permutations, and one-frame matrix mixing. A permutation requires the same set of distinct labels. The mask decoder returns an empty label list for zero and rejects bits outside the 18 named positions. Matrix rows select outputs and columns select normalized scalar inputs in ±1. The result exposes products, sum before gain, raw output, hard-clamped output, and separate frame and worst-case headroom in dB. Gains are linear and clipping is sample-based. The default 5.1 matrix drops LFE, the editor seeds an editable half-weight when opting in, and the 7.1 coefficients are illustrative.
- `channelCompatibility.ts` models AAC-LC 5.1 in MP4, Opus 5.1 in Ogg, and first-order Ambisonics in Ogg Opus through seven playback stages. It reports preservation, downmixing, rendering, and failures for selected assumptions. Runtime capability probes belong to the Browser Audio chapter.
- TypeScript, all 15 Node test files, the seven focused model tests, focused ESLint, and the production build passed. The build emitted a separate Channels and Spatial Audio chapter chunk and retained the existing large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/channelsSpatialAudio.browser.mjs` passed with Vite on port 5178 and headless Chrome CDP on port 9230. It covers cross-convention reordering and exact offsets, source assignment, mute and solo, editable matrix products and clipping, modeled compatibility outcomes, search, history and anchor focus, keyboard access, the exercise, and the 390 px reduced-motion layout.

### 07 Digital Signal Processing

Prerequisites 03 and 06.

- [x] Teach time and frequency processing, LTI systems, impulse response, convolution, FIR/IIR, low/high/band-pass, EQ, gain, mixing, normalization, dynamics, limiting, gating, transient response, windows, leakage, phase, and group delay.
- [x] Build a filter lab with adjustable parameters, original and filtered waveforms and spectra, response and impulse views. Implement the basic shared DFT spectrum calculation here so task 08 can extend it with FFT and windowing controls.
- [x] Build a stepwise convolution lab showing alignment, each product, sum, and output. Build a dynamics lab with threshold, ratio, knee, attack, release, and makeup gain. Show static transfer and a time-dependent envelope.
- [x] Test convolution impulse and boundary cases, representative response values, and dynamics transfer and envelope behavior.

**Handoff**

- `/#/audio/digital-signal-processing` is registered in chapter navigation, the pager, and search. Its anchors are `#signal-processing`, `#convolution`, `#filter-lab`, `#windows-and-leakage`, `#dynamics`, and `#practice`. Task 08 can add its sections to this chapter and link from `#windows-and-leakage` and Physics of Sound’s `#harmonics`.
- Reuse `src/components/audio/dftSpectrum.ts` for `directDft(samples)` and `oneSidedSpectrum(coefficients, sampleRateHz, normalization?)`. The direct DFT accepts 1 to 4096 finite real samples, including typed arrays, and returns all natural-order bins as unscaled `{ real, imaginary }` coefficients using a negative forward exponent. The projection defaults to division by transform length, doubles paired positive bins, and leaves DC and even-length Nyquist undoubled. Pass the sum of window weights for coherent-amplitude normalization, including for zero-padded transforms. Projected bins include `index`, `frequencyHz`, and `peakAmplitude`.
- `dspModel.ts` holds the normalized biquads, FIR moving average, analytic frequency response and group delay, zero-extended full linear convolution, and feed-forward gain smoothing. The filter lab analyzes a 256-sample rectangular record at 8 kHz from rest and shows the first 64 impulse samples. The compressor applies its attack and release constants to gain in dB at a 1 kHz envelope update rate. The labs use synthetic samples and deterministic controls.
- TypeScript, all 16 Node test files, seven focused model cases, focused ESLint, and the production build passed. The build emitted a separate DSP chapter chunk and retained the existing large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/digitalSignalProcessing.browser.mjs` passed all 30 checks with Vite on port 5178 and headless Chrome CDP on port 9230. It covers the filter types, leakage and ringing, convolution boundaries and keyboard steps, compressor transfer and timing, search, history and heading focus, pager, the exercise, and 390 px reduced-motion layout.

### 08 Frequency Transforms

Prerequisites 03 and 07. Publish this material as a linked section of Digital Signal Processing with stable anchors.

- [x] Explain DFT, FFT, DCT, MDCT, complex coefficients, magnitude/phase, bins, windowing, time-frequency resolution, overlap-add, and time-domain aliasing cancellation.
- [x] Build FFT and spectrogram labs with adjustable transform size, sample rate, tones, amplitudes, and window. Show bin spacing distinct from practical resolving power. Supply constant tone, sweep, harmonics, impulse, noise, and transient-rich presets. Add locally decoded audio input if it fits the bounded inspection model and report decoding support.
- [x] Build the MDCT inspector using overlapping windows, coefficient editing or quantization, inverse transform, and synthesis/window recombination. Show window length, coefficients, advance, overlap, and latency. Verify reconstruction with quantization disabled and explain edge handling.

**Handoff**

- `/#/audio/digital-signal-processing` now exposes `#fft-lab`, `#spectrogram`, and `#mdct` in chapter navigation and search. `#windows-and-leakage` and Physics of Sound’s `#harmonics` link to the FFT lab.
- `frequencyTransforms.ts` implements the unscaled radix-2 forward FFT with natural bin order and a negative exponent. Model tests compare every complex bin against `dftSpectrum.ts`’s direct DFT. STFT projection reuses `oneSidedSpectrum` with the sum of periodic window weights. Bins report coherent peak amplitude in FS. The spectrogram uses time centers of complete windows, with up to 8,192 samples, a maximum FFT of 4,096, and a budget of 262,144 projected bins. The labs use deterministic synthetic PCM. Optional local decoding is deferred because the reference has no preflight parser to bound decoded duration and PCM size before browser decode. The labs expose no file input or runtime decode support claims.
- Reuse `mdctModel.ts`’s `lappedMdct` for task 09’s modeled block trace. It returns the signed analysis coefficients, rounded coefficients, inverse, windowed synthesis, and retained PCM. A sine analysis and synthesis window spans twice the even advance. Off mode preserves the coefficients, and quantization rounds to the nearest multiple of the selected step, with ties away from zero. The start and end are zero-extended for both overlap contributions. The reported one-hop lookahead measures input needed beyond the output interval in this model.
- TypeScript, all 17 Node test files, seven focused transform model cases, focused ESLint, and the production build passed. The build retained the existing large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/frequencyTransforms.browser.mjs`, `node tests/digitalSignalProcessing.browser.mjs`, and `node tests/physicsOfSound.browser.mjs` passed sequentially with Vite on port 5178 and headless Chrome 158 CDP on port 9230. The transform check covers deep links and heading focus, FFT controls and plot resolution, the sweep image and shared frame selection, presets, search, MDCT reconstruction and edges, history, and the 390 px reduced-motion layout.

### 09 Audio Compression Fundamentals

Prerequisite 08.

- [x] Cover entropy, prediction/residuals, statistical and perceptual redundancy, transforms, masking and bands, quantization, entropy/Rice/Huffman/range coding distinctions, bit allocation and reservoirs where applicable, joint stereo, SBR/PS, transients and pre-echo, complexity, delay, and CBR/ABR/constrained VBR/VBR.
- [x] Build a labeled educational masking model and limited-budget band allocation lab. Show reconstruction error changing with allocation.
- [x] Trace one modeled block through encoding and reverse decoding, including windowing, transform, analysis, quantization, entropy representation, and reconstruction. Test determinism, budget conservation, and expected error relationships under stated assumptions.

**Handoff**

- `/#/audio/audio-compression-fundamentals` is in chapter navigation, the pager, and search. It exposes `#redundancy`, `#entropy-coding`, `#masking-lab`, `#block-trace`, `#stereo-and-transients`, `#rate-control`, and `#practice`. The entropy, stereo tools, and rate-policy sections are link targets for the codec chapters.
- `compressionModel.ts` encodes three deterministic 64-sample PCM presets at 8 kHz. For each lapped MDCT block, the allocator searches band quantizer levels under a 12–192-bit cap with either masking-weighted or unweighted squared coefficient error. Each result exposes 12 header bits, actual signed Rice words, and unused capacity. `decodeCompressionBlock` decodes the teaching format, and `mdctModel.ts` exports `synthesizeMdctBlock` for the inverse and sine synthesis window. The format uses fixed Rice parameter 2 and known block boundaries. The modeled allowance uses coefficient-squared units, with no SPL calibration or audibility claims.
- TypeScript, all 18 Node test files, six focused model cases, focused ESLint, and the production build passed. The build retained the existing large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/audioCompression.browser.mjs`, `node tests/frequencyTransforms.browser.mjs`, and `node tests/digitalSignalProcessing.browser.mjs` passed with Vite on port 5178 and Chrome CDP on port 9230. The compression test covers the allocation and error changes at a fixed cap, keyboard budget bounds, both directions of the block trace, search, deep links and history, pager, the exercise, and 390 px reduced-motion layout.

### 10 Audio Codec Encyclopedia

Prerequisites 05 and 09.

- [x] Build structured, searchable records for PCM, G.711, G.722, ADPCM, MP3, MP2, AAC-LC, HE-AAC v1/v2, AAC-LD, AAC-ELD, xHE-AAC/USAC, Opus, Vorbis, FLAC, ALAC, AC-3, E-AC-3, AC-4, MPEG-H 3D Audio, LC3, and relevant immersive extensions.
- [x] Include standard/history, family and coding method, profiles, rates, channels, frame sizes and durations, packets and decoder config, applications, delay, bitrate, random access/preroll, error and loss behavior, mappings and signaling, streaming, implementation/deployment, licensing, and tradeoffs wherever applicable. Use explicit applicability and evidence for each field. Separate syntax limits from tested environments.
- [x] Build comparison and scenario filters for browser streaming, live broadcast, interactive communication, archival, multichannel contribution, low latency, and bandwidth constraints. Review the existing codec reference for reusable data and links. Test record coverage and filter behavior.

**Handoff**

- `/#/audio/audio-codec-encyclopedia` is in chapter navigation and search. It exposes `#codec-selection`, `#codec-directory`, `#codec-compare`, `#codec-reference`, `#practice`, and 25 record anchors, including `#codec-aac-lc`, `#codec-opus`, `#codec-flac`, and `#codec-alac`. The video codec reference links to the encyclopedia, which links back to `/codecs` and to `/webcodecs#capabilities`.
- Reuse `audioCodecIndex.ts` for stable codec IDs, anchors, and search aliases. `audioCodecReference.ts` combines the sourced records and scenario evidence. For the next codec deep dives, `audioCodecAac.ts`, `audioCodecTransports.ts`, and `audioCodecSources.ts` provide the profile, framing, and mapping references. The data distinguishes specification, example, implementation, deployment, licensing, engineering inference, and inapplicability. Scenario matches are documented starting points whose conditions still need checking on the target path. The browser acceptance verifies the reference UI.
- All 19 Node test files passed. `tests/audioCodecReference.test.mjs` covers all 25 records, their 17 sourced fields, the seven scenarios, exact MP4 codec-string search, and comparison selection. The production build, including TypeScript, and focused ESLint passed. The build retained the large-chunk warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/audioCodecEncyclopedia.browser.mjs` and `node tests/audioUniverse.browser.mjs` passed with Vite on port 5178 and headless Chrome 158 CDP on port 9230. The encyclopedia check covers direct record links and focus, scenario and coding-family intersection, comparison and its empty state, directory and global search, history, the video codec cross-link, and keyboard operation at 390 px.

### 11 AAC Deep Dive

Prerequisites 08–10.

- [x] Cover MPEG-2/MPEG-4 AAC, Audio Object Types, LC/HE/LD/ELD, SBR and PS, long/short windows, TNS, scale factors, Huffman coding, SCE/CPE/LFE/PCE, raw data blocks, access units, decoder configuration, and priming. Treat access-unit duration as profile/configuration-dependent and explain 960-sample variants and core versus SBR output rates.
- [x] Build editable AudioSpecificConfig and ADTS bit-field inspectors with real hex examples, bit spans, validation, and informative unsupported cases. Include escaped object types, explicit frequencies, channel config, GASpecificConfig/frame length flags, and extensions as applicable. Include ADTS sync, ID, layer, protection, profile, rate, channels, frame length, fullness, raw-data-block count and CRC-dependent layout.
- [x] Compare raw AAC, ADTS, MP4, fMP4, MPEG-TS, and LATM/LOAS framing, timing, and decoder config. Show transform overlap, decoded output, priming, and trim in a modeled encoder/decoder trace.
- [x] Support bounded local ADTS inspection and establish the byte reader contract for reuse by other format inspectors. Test supported config fixtures, truncation, reserved fields, declared length, CRC cases, and boundaries. Cite MPEG-4 Audio and relevant carriage specifications and implementations.

**Handoff**

- `/#/audio/aac-deep-dive` is registered in chapter navigation, search and the pager. The codec encyclopedia's LC, HE, LD and ELD records link into the chapter. Its anchors are `#profiles`, `#coded-tools`, `#audio-specific-config`, `#adts-header`, `#framing`, `#overlap-and-trim`, `#local-adts` and `#practice`.
- For tasks 12 and 14–17, reuse `src/components/audio/boundedByteReader.ts`. Its read contract takes an exact bigint byte offset and a bounded integer length and returns an exact slice or rejects. It reserves per-operation and cumulative byte spending before I/O and checks the abort signal on either side of the read. Scanners supply their own scan depth and record cap. ADTS follows a contiguous header chain from byte zero, reads at most 1,920 bytes and scans at most 128 frames or 512 KiB of file span. The inspector reports CRC placement and the transmitted header CRC, with checksum verification, payload decoding, leading tags and resynchronization outside its scope.
- Task 15 can reuse `audioSpecificConfig.ts` for common GA syntax, indexed or explicit rates, hierarchical SBR/PS and trailing SBR/PS sync extensions. PCE-specific layouts and unfamiliar extensions return an explicit partial or unsupported result. ELD exposes only the prefix and frame-length flag. Task 21 can reuse `aacTrimTimeline` from `aacTraceModel.ts` for whole-AU rounding and exact half-open trim ranges at one PCM rate. The trace's window drawing is a teaching model. The real FFmpeg n9.1 fixture and generation and ffprobe evidence live in `tests/fixtures/aac-lc-48k.aac` and `tests/fixtures/aac-lc-48k.md`. The dual-rate ASC examples use RFC 6416 bit strings.
- TypeScript, focused ESLint, all 20 Node test files and production build passed. The AAC test file covers 11 cases, including independent config and frame examples, malformed syntax, CRC layouts, scan budgets, in-flight cancellation and exact trim. The build retained the existing chunk-size warning. Repository lint retained the baseline five errors and six warnings.
- `node tests/aacDeepDive.browser.mjs` and `node tests/audioCodecEncyclopedia.browser.mjs` passed with Vite on port 5178 and headless Chrome 158 CDP on port 9230. The AAC check covers direct links, bit-field focus and validation, CRC layout and declared length, keyboard trace stepping and reset, real-file inspection and replacement during an active read, search and history, and the 390 px layout with reduced motion.

### 12 Opus Deep Dive

Prerequisites 09 and 10.

- [x] Cover SILK/CELT/hybrid, configurations, frame timing and packing, channel maps, Ogg/MP4/Matroska carriage, OpusHead, OpusTags, dOps, pre-skip, preroll, granule position, end trim, PLC, FEC, and DTX. Explain the fixed 48 kHz units in applicable mappings.
- [x] Build TOC and packet-duration inspectors, aggregation and Ogg page-to-packet visualization, a pre-skip/granule/end-trim simulator, and an illustrative loss recovery lab.
- [x] Test TOC configurations and packing codes, duration limits and malformed packets, trim and seek cases, and packets crossing page boundaries. Define the Ogg parser output reused by task 14. Use RFC 6716 and RFC 7845 plus mapping sources.

**Handoff**

- `/#/audio/opus-deep-dive` is registered in chapter navigation, the pager, and search. The codec encyclopedia links to the TOC inspector. The anchors are `#opus-configurations`, `#opus-toc`, `#opus-aggregation`, `#opus-carriage`, `#ogg-packet-lacing`, `#opus-granule-trim`, `#opus-loss-recovery` and `#practice`.
- For task 14, use `scanOggPages(reader)` and `oggScanLimits` from `src/components/audio/oggModel.ts` with the bounded byte reader from task 11. `OggScanResult` contains the scan status and bytes requested, pages with bigint positions and granules, serials, sequence, laces, flags, both CRC values and completed packet IDs, plus reconstructed packets and any unfinished fragment ranges. Fragments have exact half-open file ranges and lacing coordinates, including zero-byte terminators. The parser scans one contiguous Ogg v0 logical stream. It stops on an invalid CRC or sequence gap and reports chaining and multiplexing as unsupported. Guard JSON boundaries with decimal bigint serialization.
- `scanOggOpus(reader)` and `inspectOggOpus(ogg)` in `oggOpusModel.ts` layer OpusHead, OpusTags, packet durations and granule arithmetic over the generic scan. `opusPacket.ts` parses ordinary and Appendix B framing with exact 48 kHz durations. `opusTimeline.ts` derives exact trim and seek intervals. `OggPacketExplorer.tsx` uses the same scanner for synthetic and local examples, with per-operation and cumulative limits and abort on replacement or unmount. The real n9.1 fixture and independent ffprobe observations are in `tests/fixtures/opus-mono-48k.opus` and `tests/fixtures/opus-mono-48k.md`.
- TypeScript, the 13 focused model cases, all 21 Node test files, focused ESLint and production build passed. The existing chunk-size warning and repository lint baseline of five errors and six warnings remain.
- `node tests/opusDeepDive.browser.mjs` passed with Vite on port 5182 and headless Chrome CDP on port 9232. It covers focus and deep links, packet validation, keyboard aggregation and seek, zero-lace continuation, CRC and real-file timing, in-flight replacement and same-file reselection, loss decisions, search, history, the encyclopedia link and the 390 px layout. The orchestrator independently passed the suite before the same-file reselection case was added, using Vite 5184 and Chrome 9234.

### 13 Lossless Audio Compression

Prerequisites 08–10.

- [x] Teach FLAC and ALAC prediction, fixed versus linear predictors, residuals, Rice coding where applicable, blocking, decorrelation, variable-size frames, integrity checks, and exact reconstruction.
- [x] Build a selectable prediction/residual lab with the original, predicted, residual, distribution, and reconstructed views. Show why residuals can be easier to encode, including a case with weak prediction. Test exact reconstruction across strategies, sample extremes, and block beginnings. Cite RFC 9639 and primary ALAC references.

**Handoff**

- `/#/audio/lossless-audio-compression` is in chapter navigation, search, and the pager. Its anchors are `#prediction`, `#rice-residuals`, `#prediction-lab`, `#blocking-and-decorrelation`, `#alac`, `#integrity`, and `#practice`. The encyclopedia FLAC and ALAC records link to the lab and Apple packet section. Tasks 14–15 can link to blocking and integrity for native FLAC and to the Apple section for the ALAC configuration and mapping.
- `losslessPrediction.ts` implements an integer teaching format with fixed orders 0–4 and a two-tap linear predictor. It serializes one Rice payload per 1–64-sample mono block, starting with separate warm-up values, and reads the payload back to recover PCM. The model allows signed 32-bit input and a wider residual and parameter range than FLAC so even the extreme-value cases round-trip across all strategies. The browser lab uses 16-bit PCM at 48 kHz and exposes raw PCM bits alongside modeled warm-up, Rice and coefficient bits. Frame overhead and ALAC entropy syntax are outside the model.
- `npm exec -- tsc -b`, all 22 Node test files, focused ESLint, and `npm run build` passed. Six focused model cases cover hand-written signed Rice words, a BigInt oracle for predictor arithmetic at signed PCM extremes, independent starts, distribution and encoding costs, and malformed data. The build retained its large-chunk warning and repository lint retained the baseline five errors and six warnings.
- `APP_URL=http://127.0.0.1:5183 CDP_URL=http://127.0.0.1:9233 node tests/losslessAudioCompression.browser.mjs` passed all 19 checks with an isolated Vite and Chrome instance. It covers the four labeled D3 plots, the distribution table, warm-up and Rice-word inspection, noise and tone comparisons, chapter and codec links, search and history, keyboard operation, the exercise, and the reduced-motion 390 px layout.

### 14 Audio Containers and Bitstreams

Prerequisites 05 and 11–13.

- [x] Build the format anatomy explorer for PCM, RIFF/WAV, RF64, AIFF, ADTS, LATM/LOAS, MP3 elementary, Ogg, native FLAC, MP4/M4A, fMP4, MPEG-TS, and Matroska/WebM. Show where format-specific headers, byte ranges, timing, config, payload, and seek structures live. Distinguish format, file extension, MIME, codec string, transport, and manifest.
- [x] Build local WAV inspection and explain RIFF/WAVE, fmt, data, fact, chunk padding, block alignment, average byte rate, WAVE_FORMAT_EXTENSIBLE, channel mask, and valid bits. Document RF64 fields and the local inspector's supported variants.
- [x] Build bounded local Ogg Opus inspection with pages, lacing, continuation, reconstructed packets, stream serial and sequence, granule positions, and checksum status. Describe what was verified and any unsupported stream structure.
- [x] Test WAV and Ogg with fixtures and malformed inputs, including odd-sized chunks, truncation, bounds errors, continuation, lacing termination, and checksum behavior. Reuse one bounded reader contract for MP4 work where practical.

**Handoff**

- `/#/audio/audio-containers-and-bitstreams` is registered in navigation, search and the pager. Anchors are `#format-identities`, `#format-anatomy`, `#wave-structure`, `#local-wav`, `#local-ogg-opus` and `#practice`. The anatomy explorer uses proportional D3 byte regions and a keyboard-selectable readout for all 13 models. The modeled MP4 and fMP4 entries complement the links to the existing box, sample and fragment views.
- For Tasks 15–17, use the exact-offset contract from `boundedByteReader.ts`. `scanWave(reader)` in `waveModel.ts` demonstrates size-checked metadata reads and forward jumps over payloads. Chunk start, payload bounds and next header are bigint offsets. Use decimal strings for bigint at JSON boundaries. The scan has a 40 B per-read and 2 KiB cumulative read budget, a 128-chunk limit, a 32-entry RF64 size-table limit and a 16 GiB metadata read boundary. It supports a single top-level fmt/data pair for integer PCM and IEEE float including extensible GUIDs, and resolves RF64 ds64 fields and table entries. It skips PCM and checks padding extent. RIFX, BW64, compressed formats, multiple data chunks and nested wavl are outside scope.
- The shared `OggPacketExplorer` calls Task 12's `scanOggOpus(reader)` and shows transmitted and computed CRC values, packet ranges and unfinished fragments across both chapters. The model derives EOS trim only when valid timing includes EOS. The scan follows one contiguous Ogg v0 logical stream and supports Opus framing for mapping families 0, 1 and 255. It stops on malformed pages or checksum mismatches and reports chained or multiplexed streams as unsupported.
- The two WAV fixtures and their FFmpeg n9.1 commands and ffprobe results are in `tests/fixtures/wave-containers.md`. The Ogg inspector reuses `tests/fixtures/opus-mono-48k.opus` with Task 12's synthetic cross-page example. The 10 focused model cases cover exact byte ranges, padding, extensible and float metadata, ordinary and sparse RF64 bounds, count and size limits, cancellation, real Ogg Opus, continuation and corrupt CRC/EOS behavior.
- All 23 Node test files, TypeScript, focused ESLint and production build passed. Repository lint reported the baseline five errors and six warnings. The build retained its existing chunk-size warning. `APP_URL=http://127.0.0.1:5186 CDP_URL=http://127.0.0.1:9236 node tests/audioContainers.browser.mjs` passed 23 checks covering deep links, keyboard D3 inspection, real file uploads, in-flight replacement, malformed files, search, history and the reduced-motion 390 px layout. The Task 12 browser regression also passed on the same endpoints. The orchestrator independently reran both browser suites with Vite 5184 and Chrome 9234.

### 15 Audio Inside ISO BMFF and MP4

Prerequisites 04, 05, 11, 12, and 14.

- [x] Cover the audio track hierarchy from ftyp/moov to mdat, including movie, track, media and edit timing, sound media header, data references, sample descriptions, size/chunk/time/composition tables, sync samples, and sample groups. Explain field versions and relevant presence rules.
- [x] Document mp4a/esds/DecoderSpecificInfo/AudioSpecificConfig, Opus/dOps, ac-3/dac3, ec-3/dec3, fLaC/dfLa, ALAC and channel signaling. Distinguish ISO BMFF, codec mappings, and QuickTime extensions. Link the existing box and sample-table references.
- [x] Build a sample-table explorer and step-through demuxer with realistic inputs. Trace a selected sample, including sample 10,000, through stsc and description selection, stsz/stz2, stco/co64, stts, optional ctts, duration and presentation mapping. Show decoder configuration, mdat byte range, DTS/PTS, track duration, packet submission, and the effect of seeking.
- [x] Test multiple chunks and stsc runs, compact and common-size tables, co64 offsets, signed composition offsets where applicable, edit mapping, and malformed and out-of-range indexes. Keep the reconstruction model independent of the file reader.

**Handoff**

- `/#/audio/audio-inside-iso-bmff-and-mp4` is registered in navigation, search and the pager. Anchors are `#mp4-audio-track`, `#mp4-timing-and-indexes`, `#mp4-sample-entries`, `#sample-table-explorer`, `#demux-trace` and `#practice`. The D3 diagrams show proportional sample bytes within a bounded chunk window and the selected sample’s decode, composition and edited intervals. The four examples distinguish the published Xiph Opus metadata from synthetic AAC-LC, compact-table and PCM examples.
- Task 16 can pass bounded, parsed flat-track metadata to `buildMp4SampleIndex(tables)` in `src/components/audio/mp4SampleTable.ts`. Counts, timescales and one-based indexes use integers. `stz2` takes unpacked 4-, 8- or 16-bit values and `stsz` accepts common or per-sample byte sizes. File locations and edit fields take bigint. Supply the optional half-open `mdatPayloads` ranges to validate self-contained chunks. Descriptions can extend the exported base type with parsed mapping details. `sample(n)` returns exact half-open byte bounds, DTS, PTS and duration in media ticks, and edit intersections in exact rational movie ticks. Its time mapping uses the nominal audio packet duration and supports rate-one edits. The model indexes optional `stss` and exposes `previousSync(n)`. The Opus seek trace uses the example’s two-packet roll distance.
- Keep file scanning and record limits in the caller, and use decimal strings at JSON boundaries. Convert nested bigint model values to primitives at React component boundaries to avoid serialization by React’s development render instrumentation. The model leaves dwell edits, group interpretation, payload parsing and decoding to the caller.
- The 12 focused cases in `tests/mp4SampleTable.test.mjs` and all 24 Node test files passed. TypeScript, focused ESLint and production build passed. The build retained the existing chunk-size warning. Repository lint reported its established five errors and six warnings. `APP_URL=http://127.0.0.1:5187 CDP_URL=http://127.0.0.1:9237 node tests/mp4Audio.browser.mjs` passed 24 browser checks with no runtime exceptions, including keyboard navigation, sample 10,000, description changes, signed PTS and exact co64, Opus seek and reset, search, history and the 390 px reduced-motion layout.

### 16 Local MP4 and M4A audio inspection

Prerequisite 15. Extend the ISO BMFF chapter.

- [x] Parse real audio track metadata, sample descriptions and supported sample tables from bounded file slices. Show the actual tree, timing, selected sample's exact byte range, and a bounded payload preview. Reuse task 15 for reconstruction and distinguish parsed metadata from derived timestamps and offsets.
- [x] Test a small independently probed fixture, non-audio tracks, multiple audio tracks, box size variants, offsets beyond 32 bits, truncated boxes, invalid table counts, and unsupported features. Preserve cancellation, selection behavior and error recovery across file changes.

**Handoff**

- `/#/audio/audio-inside-iso-bmff-and-mp4#local-mp4` opens the local inspector. It shows parsed brands, box bounds, track clocks, data references, sample descriptions and tables. The existing `buildMp4SampleIndex` derives the selected sample’s byte range, DTS, PTS and edited movie interval. The browser reads the first 64 payload bytes on request with a separate 4 KiB budget per file.
- `scanLocalMp4(reader)` takes the bounded byte reader from Task 14 and caps reads at 768 KiB per operation and 4 MiB total. It also caps boxes, nesting, tracks, descriptions and stored table rows. Shared helpers in `mp4BoxReader.ts` read bounded headers and payload fields with exact bigint addresses. The flat inspector flags fragmented media, external references, protected entries, unsupported QuickTime layouts and unsupported sample group semantics. It indexes valid audio tracks alongside visible non-audio track metadata.
- Both real fixtures and their independent FFprobe n9.1 results are recorded in `tests/fixtures/mp4-local.md`. The nine cases in `tests/mp4Local.test.mjs` cover real and synthetic tables, 32-bit and extended sizes, UUID and EOF headers, sparse `co64` above 2^53, malformed and unsupported files, read budgets and cancellation. The focused ESLint check, Task 15 and 16 model suites and production build passed.
- `APP_URL=http://127.0.0.1:5188 CDP_URL=http://127.0.0.1:9238 node tests/mp4Local.browser.mjs` passed 15 browser checks and a byte-for-byte preview comparison with no runtime exceptions. It covers both real uploads, keyboard navigation, track and sample selection, delayed scan replacement, truncated-file recovery, clearing the picker and the reduced-motion 390 px layout.

### 17 Fragmented MP4 and CMAF Audio

Prerequisites 15 and 16.

- [x] Explain init/media segments, moov/mvex/trex, moof/mfhd/traf/tfhd/tfdt/trun/mdat, sidx, timing and addressing, multiple fragments and tracks, sequence numbers, CMAF chunks/fragments/segments and switching sets, random access and preroll, and encryption auxiliary metadata at a conceptual level. Cite ISO BMFF and CMAF separately.
- [x] Build an editable fragment timeline with resolved sample durations/sizes, tfdt decode time, timestamps, and payload offsets. Show property provenance through trun, tfhd, and trex and the rules for base and relative data offsets. Build a continuity lab for gaps, overlaps, duplicates, missing fragments, wrong duration/time/offset, and discontinuities.
- [x] Add bounded local fragment metadata inspection, with optional matching initialization input as needed. Test multi-run and multi-track resolution, signed offsets, large tfdt, inherited versus explicit values, missing defaults, contradictory byte ranges, and known ffprobe-checked fixtures.

**Handoff**

- `/#/audio/fragmented-mp4-and-cmaf-audio` is registered in navigation, search and the pager. Anchors are `#fragment-addressing`, `#fragment-timeline`, `#fragment-continuity`, `#cmaf-audio` and `#local-fragment-inspection`. The chapter treats ISO BMFF addressing, CMAF profiles and the W3C MSE byte-stream constraints as separate specifications.
- Use `resolveMovieFragments` in `mp4FragmentModel.ts` for normalized metadata. It resolves duration, size, sample description and byte-base provenance, returns bigint DTS/PTS and half-open byte ranges, and keeps continuity diagnostics separate. `inspectMp4Fragments` in `mp4FragmentReader.ts` reuses the bounded box reader and accepts a companion initialization reader. Sample offsets are relative to the selected media file, with track timing in media ticks before edits. The two-track fixture, companion files and independent FFmpeg n9.1 observations are documented in `tests/fixtures/fragmented-audio.md`.
- Six model cases and 16 checks in `tests/mp4Fragments.browser.mjs` passed, including exact large positions, continuity faults, whole and split fixtures, malformed replacement, deep-link focus, search and 390 px reduced-motion layout. TypeScript, focused lint and production build passed. Repository lint retained five baseline errors and six warnings.

### 18 Audio Timing and Timestamps

Prerequisites 04, 15, and 17.

- [x] Explain sample clocks, indices, media timescales, time bases, DTS, PTS, packet/decode/presentation/track/movie durations, origins, negatives, rescaling, edit lists, and mappings. Link exact arithmetic and container examples already delivered.
- [x] Build the rational calculator for PCM indices, audio and video ticks, seconds, ms, µs, and 90 kHz. Show exact values, rounding, and error. Compare rounded per-frame increments, cumulative sample-derived times, rational timestamps, and remainder carry over seconds to days. Explain timestamp error separately from hardware drift.
- [x] Test signed offsets, time bases different from sample rate, long horizons, and agreement of methods under equivalent rounding assumptions.

**Handoff**

- `/#/audio/audio-timing-and-timestamps` is registered in navigation, search and the pager. Anchors are `#timestamp-domains`, `#rational-calculator` and `#timestamp-accumulation`. The examples cross-link exact arithmetic, edited flat MP4 and fragment fields.
- `audioTimingModel.ts` exposes `videoClockRates`, `convertAudioTime` and `compareTimestampAccumulation` using `src/data/exactRational.ts`. Positive time bases are exact seconds per tick. The accumulated comparison computes the exact remainder directly and applies the selected rounding policy at the observation, so the carry and cumulative paths agree across signed origins. The D3 plots use approximate coordinates and the tables retain exact values.
- Three model cases and 10 checks in `tests/audioTiming.browser.mjs` passed, including signed rescaling between unequal clocks, invalid timescales, nearest and floor rounding, seven-day accumulation, keyboard prediction, search and 390 px layout. TypeScript, focused lint and build passed.

### 19 Audio Streaming with DASH and HLS

Prerequisites 10, 17, and 18.

- [x] Explain DASH audio sets/representations and HLS rendition groups, language, roles, accessibility, alternate/commentary and multichannel tracks, codec and bitrate signaling, initialization, timelines, alignment, switching, discontinuities, live edge, low latency, and CMAF. Cross-link the manifest reference.
- [x] Build the priority segment alignment simulator for 48 kHz AAC-LC with 1,024 samples per access unit and a two-second target. Show why the ideal is 93.75 units. Compare fixed counts and a timeline-aware strategy with target, audio, and video boundaries, access-unit counts, durations, cumulative error, manifest entries, and tfdt. Describe strategy assumptions and avoid presenting one as mandatory.
- [x] Build a representation switching lab covering bitrate, rate, codec and layout changes, config, priming/preroll, and continuity. Distinguish the impact on modeled media from support in a specified player.
- [x] Verify whole-unit boundaries, long-run bounded alignment error for the selected policy, consistency among sample counts/manifest durations/tfdt, and discontinuity behavior.

**Handoff**

- `/#/audio/audio-streaming-with-dash-and-hls` is registered in navigation, search and the pager. Anchors are `#audio-renditions`, `#segment-alignment`, `#audio-representation-switch` and `#audio-live-edge`. The simulator shows whole AAC access-unit counts, target/audio/video boundaries, cumulative error, exact DASH timing, rounded HLS durations and the local `tfdt` origin. The cumulative policy rounds each boundary independently to the nearest unit, with ties upward, and the optional clock reset preserves continuous presentation through a mapping offset.
- `audioStreamingModel.ts` exposes `audioSegment` for one-based bigint segment numbers and `audioSwitch` for modeled setup, priming/preroll discard and continuity. The switch lab checks the selected MIME string through this browser’s native MSE API. The result is type support evidence. It does not attempt to append or play a switched stream.
- Four model cases and 12 checks in `tests/audioStreaming.browser.mjs` passed, including 10,000 whole-unit boundaries, manifest and fragment agreement, discontinuities, modeled Opus preroll, the native MSE query, search and 390 px layout. TypeScript, focused lint and build passed.

### 20 A/V Synchronization and Clock Domains

Prerequisites 05 and 18.

- [x] Explain sample, capture, device, monotonic, and wall clocks, offsets, drift, anchors, master selection, buffering and jitter, latencies, deadlines, lip sync, speed adjustment, video frame drop/repeat, and audio resampling.
- [x] Build a linked A/V timeline with 24, 25, 30000/1001, 30, 50, 60000/1001, and 60 fps, common audio rates and codec frame sizes. Derive shared boundaries for the configured origins and periods.
- [x] Build the playback scheduler with encoded and decoded queues, device consumption, selectable latency/drift/jitter, and display decisions. Build the independent-clock explorer showing offset and drift error in ms, PCM samples, and frame durations.
- [x] Test aligned and offset origins, positive/negative drift, timing around presentation deadlines, and queue behavior. Adapt existing WebCodecs sync model only where its clock assumptions fit.

**Handoff**

- `/#/audio/av-synchronization-and-clock-domains` is registered in navigation, search and the pager. Anchors are `#clock-domains`, `#audio-video-boundaries`, `#audio-playback-scheduler` and `#independent-audio-clocks`. The shared timeline supports all seven requested video rates, seven coded-unit sizes and six PCM rates, with signed microsecond origins.
- `audioSyncModel.ts` exposes the exact rational `audioVideoGrid` and `independentClockError` models. Positive ppm means the device clock leads. `simulatePlayback` provides a deterministic 10 ms callback trace with integral PCM counts, encoded and decoded queue snapshots, time-varying arrivals, per-callback underrun and video display decisions. It models an audio master and trades late PCM for silence to preserve media position. The older WebCodecs clock example remains linked for its output-clock mapping.
- Five model cases and 14 checks in `tests/audioSync.browser.mjs` passed, including fractional frame rates, offset origins, negative drift, before/at-deadline display, late-arrival handling, keyboard stepping and reset, search and 390 px layout. TypeScript, all 29 Node test files, focused lint and build passed. The build retained its baseline chunk-size warning and repository lint retained five errors and six warnings. The four browser suites passed against isolated Vite `5191` and Chrome CDP `9241`, and the orchestrator independently reran them against Vite `5184` and Chrome CDP `9234`.

### 21 Encoder Delay, Priming and Padding

Prerequisites 11, 12, and 18.

- [x] Explain lookahead, algorithmic and decoder delay, transform overlap, priming, final padding, pre-skip, preroll, gapless playback, trim and signaling. Connect AAC, Opus, and MP4 examples.
- [x] Build a priming and padding simulator from PCM input to encoded units, decoded output and intended presentation. Build the independent-clip concatenation variants with no trim, front trim, end trim, and full timeline metadata. Show gaps and joins and explain potential state dependencies.
- [x] Test zero and exact-frame input, residual padding, invalid trim intervals, and preservation of intended presentation count under the model. Expose the trim model to streaming diagnostics and the workbench.

**Handoff**

- `/#/audio/encoder-delay-priming-and-padding` is registered in navigation, search and the pager. Anchors are `#codec-delay`, `#priming-padding-simulator`, `#trim-signaling` and `#gapless-concatenation`. The two labs show retained playback positions and exact join gaps from modeled decoded frame counts.
- Tasks 29 and 30 can reuse `trimDecodedFrames`, `fixedUnitTrimTimeline` and `concatenateTrimmedClips` in `audioTrimModel.ts`. Inputs and outputs are half-open bigint ranges at one PCM rate. The fixed-unit model rounds the configured lead plus source length up to a whole unit, even when source length is zero, and retains the exact source count. The concatenation model appends each retained range and reports per-clip decoded retention, playback placement, program position and non-program intervals at joins. Serialize frame counts as decimal strings at JSON boundaries. The AAC trace delegates its existing calculation to the shared model. Format-specific interpretation remains in the MP4 and Ogg models.
- Five cases in `tests/audioTrim.test.mjs` passed, including malformed trim intervals, empty and exact-unit boundaries, all four join policies, positions above 2^53 and agreement with the existing AAC/M4A and Opus/Ogg fixtures and their FFprobe n9.1 evidence. TypeScript, all 30 Node test files, focused ESLint, `git diff --check` and the production build passed. The build retained its chunk-size warning and repository lint retained five baseline errors and six warnings.
- `tests/audioTrim.browser.mjs` passed 21 checks, including fixture presets, keyboard unit inspection and zoom, large unit counts, all trim policies, reset, search, bidirectional streaming links and 390 px reduced-motion layout. The new test and the AAC and streaming browser regressions passed on isolated Vite `5192` and Chrome CDP `9242`. The orchestrator independently reran the new browser test on Vite `5184` and Chrome CDP `9234`.

### 22 Resampling and Clock Drift

Prerequisites 07, 18, and 20.

- [x] Explain interpolation, decimation, filters and ratios, fractional position, nearest/linear/band-limited methods, polyphase filtering, delay, cross-buffer state and flushing, and asynchronous conversion.
- [x] Build the resampling comparison with squared or otherwise specified reconstruction error and spectra. Build the state visualization for history, fractional read position, buffering, and delayed output.
- [x] Build a two-clock correction simulator with ppm inputs, occupancy, accumulated error, underruns/overruns, and controlled ratio adjustment. Show its assumptions and limitations.
- [x] Test ratios, state across split input versus equivalent contiguous input, finite flush behavior, and ppm sign/magnitude and occupancy bounds.

**Handoff**

- `/#/audio/resampling-and-clock-drift` is registered in navigation, search and the pager. Its anchors are `#resampling-ratios`, `#resampling-comparison`, `#resampler-state` and `#clock-drift-correction`. The three D3 labs compare coherent spectra and mean squared error, inspect phase and filter support at each chunk and flush, and compare fixed and adjusted queue trajectories.
- Reuse `resamplingRatio`, `createAudioResampler` and `simulateClockCorrection` from `audioResamplingModel.ts`. Ratio terms express output/input. The converter accepts mono PCM values. Split blocks share exact integer input indices and phase remainders. A final flush zero-extends the ends, emits only centers inside the source interval and releases the retained state. The teaching sinc computes each phase directly. The clock model derives whole frame counts at 100 ms intervals and carries fractional demand at one-millionth of an input frame. Positive correction advances the read cursor faster. Its faults count missing or dropped input frames, and the controller models queue behavior without generating audio.
- Seven cases in `tests/audioResampling.test.mjs` passed. TypeScript, all 31 Node test files, focused ESLint, `git diff --check` and production build passed. Repository lint retained five baseline errors and six warnings, and the build retained the baseline chunk-size warning.
- `tests/audioResampling.browser.mjs` passed 22 checks on Vite `5193` and Chrome CDP `9243`, with an independent orchestrator run on Vite `5184` and Chrome CDP `9234`. Checks cover alias amplitude, keyboard phase and state inspection, finite flush, both signs of drift, fixed and corrected queue faults, reset, cross-links, search and 390 px reduced-motion layout. The A/V synchronization browser regression passed all 14 checks. The trim regression passed 21 checks in two isolated runs after one streaming backlink focus timeout in the combined run.

### 23 Audio Processing Pipelines

Prerequisites 05, 06, 17, 21, and 22.

- [x] Build step-through decode/encode, resample, mix, remap, A/V transcode, stream-copy/remux, live capture, audio-only, and loudness normalization pipelines.
- [x] Inspect each node's in/out type, sample rate, format, channel layout, time base, buffering, ownership, state and latency. Track a data item through changed or preserved representations. Show where encoded packet operations versus PCM-domain changes apply.
- [x] Test preset and transition consistency, modeled buffer boundaries, and drain order.
- [x] Cross-link the FFmpeg walkthrough when task 26 lands.

**Handoff**

- `/#/audio/audio-processing-pipelines` is registered in navigation, search and the pager. Anchors are `#processing-boundaries`, `#audio-processing-explorer`, `#pipeline-drain`, `#loudness-workflow` and `#pipeline-ffmpeg`. The D3 links map events that produce input items or leave retained state, including the audio and video paths that converge at muxing. Keyboard-accessible inspection shows payload identity, exact time bases and counts, channel order, queue occupancy, ownership and latency. Codec output, packet sizes and loudness measurements use explicitly modeled fixtures.
- `audioProcessingModel.ts` exposes `processingPresets`, `processingTrace` and typed pipeline items. Trace edges identify earlier producing steps by event index, and payload positions and byte counts are bigint. The model uses `audioUnits.ts`, PCM metrics and quantization, `channelModel.ts`, `captureFifo.ts`, `audioResamplingModel.ts`, `audioTrimModel.ts` and the normalized fragment resolver in `mp4FragmentModel.ts`. Task 26 linked `#pipeline-ffmpeg` and `#/audio/ffmpeg-audio-internals#ffmpeg-audio-command` in both directions. The section also links to the existing `/ffmpeg` reference and FFmpeg 8.0 API documentation.
- Eight focused model cases via `tests/audioProcessing.test.mjs`, all 32 Node test files, TypeScript, focused ESLint, `git diff --check` and the production build passed. The build retained its chunk-size warning. Repository lint reported the baseline five errors and six warnings.
- `tests/audioProcessing.browser.mjs` passed 24 checks on isolated Vite `5194` and Chrome CDP `9244`, and independently on Vite `5184` and Chrome CDP `9234`. Coverage includes all nine presets, exact FIFO and resampler tails, payload and timestamp changes, the A/V branch join, focus and keyboard selection, search and the 390 px reduced-motion layout.

### 24 Audio Decoding and Playback

Prerequisites 05, 17, 20, and 22.

- [x] Cover demuxing, extradata, decoder initialization and state, submit/retrieve, buffering, flush versus drain, seek and preroll, queues, push/pull, callbacks, device scheduling and rates, latency, backpressure, underruns, and end of stream.
- [x] Build a deterministic audio-device/ring-buffer simulator with independent producer speed and jitter, callback intervals, occupancy and latency, read/write locations, and underrun/overrun evidence. Explain bounded real-time callback work.
- [x] Test wraparound, partial writes and reads, explicit overflow and underrun policies, recovery, and queue capacity invariants. Reuse the model in diagnostics and the workbench.

**Handoff**

- `/#/audio/audio-decoding-and-playback` is registered in navigation, search and the pager. Its anchors are `#decoder-setup`, `#playback-drain-seek`, `#device-scheduling` and `#device-ring-buffer`. Task 25 can link to the callback contract and ring lab. The chapter cites FFmpeg n9.1, PortAudio v19.7.0 and RFC 7845 for the applicable behavior.
- Tasks 25, 29 and 30 can reuse `createPlaybackRing`, `inspectPlaybackRing`, `writePlaybackRing`, `readPlaybackRing`, `playbackDeviceDefaults` and `simulatePlaybackDevice` from `audioPlaybackModel.ts`. The model counts whole PCM sample frames and returns half-open physical slot spans. Logical cursors distinguish empty from full. Absolute deadlines round upward to whole microseconds, positive ppm speeds up the selected side, and writes at a callback deadline take effect first. Each write reports accepted, dropped or deferred frames. Deferred suffixes remain upstream and retry before a new block. Callback results distinguish held PCM, silence due to starvation and final-device-block padding. Use a negative producer ppm with a zero device offset for the slow-producer diagnostic. Task 20's scheduler continues to own its audio-master and video-deadline policies.
- Seven focused model cases, all 33 Node test files, TypeScript, focused ESLint, `git diff --check` and the production build passed. The build retained the large-chunk warning and repository lint retained five existing errors and six warnings. All 23 checks in `tests/audioPlayback.browser.mjs` passed on isolated Vite `5195` and Chrome CDP `9245`, and independently on Vite `5184` and Chrome CDP `9234`. Browser coverage includes deep links, search and history focus, slot wrap and fault evidence, both queue policies, rate and callback controls, keyboard stepping, pause and reset, end-of-stream padding and 390 px reduced-motion layout.

### 25 Browser Audio and Web APIs

Prerequisites 20 and 24.

- [x] Compare native, MSE and custom WebCodecs playback by responsibility across the app, demuxer, browser APIs, OS and device. Cover HTMLMediaElement, MSE/SourceBuffer, MediaCapabilities, WebCodecs AudioDecoder/Encoder, AudioData and EncodedAudioChunk, Web Audio graph nodes and worklets, workers, and applicable SharedArrayBuffer prerequisites.
- [x] Build a linked architecture explorer and a WebCodecs-to-worklet pipeline view including microsecond chunk times, conversion and queues, resource lifetimes, scheduling, sync, and application clock ownership. Cross-link existing WebCodecs and browser MSE material.
- [x] Add explicit runtime capability probes with exact tested configurations, observed rates, and channel or API availability where exposed. Verify supported, unsupported, and unavailable results, cleanup, and behavior with capability calls rejected.

**Handoff**

- `/#/audio/browser-audio-and-web-apis` is registered in navigation and search. Anchors are `#browser-playback-paths`, `#webcodecs-to-worklet`, `#browser-audio-clocks` and `#browser-audio-probes`. `browserAudioModel.ts` provides the deterministic clock and queue trace. `browserAudioProbe.ts` runs on demand against the current window and closes temporary AudioContexts. The trace models conversion and scheduling. The probes report actual capability responses for the displayed configurations.
- Two focused model cases, all 35 Node test files, TypeScript, focused ESLint and the production build passed. `tests/browserAudio.browser.mjs` passed 24 checks on isolated Vite `5184` and Chrome CDP `9234`, including positive and negative capability responses, injected rejections and unavailable APIs, context cleanup after navigation, search focus and 390 px layout. Repository lint retained the baseline five errors and six warnings. The build retained its chunk-size warning.

### 26 FFmpeg Audio Internals

Prerequisites 11, 15, and 21–24.

- [x] Explain AVFrame, AVPacket, AVCodecContext, AVCodecParameters, AVChannelLayout, AVSampleFormat, AVAudioFifo, SwrContext, AVFilterGraph/AVFilterContext, AVRational, stream time bases, extradata, frame_size/nb_samples, memory allocation, reference counting and timestamp propagation across the relevant FFmpeg libraries and fftools.
- [x] Trace the requested volume/resample/AAC command through demuxing, decoding, filtering and negotiation, resampling, encoding, and muxing. Build an AVFrame memory inspector and a filter negotiation/propagation lab with buffering and flushing.
- [x] Provide annotated ffprobe examples for metadata, profile, rate, layout, packets, timestamps and sizes, decoded sample counts, extradata, delay and skip information where exposed, and total duration.
- [x] Verify concrete symbols, behavior, and examples against pinned FFmpeg sources and recorded tool output. Test memory math and example data and link into the existing FFmpeg reference.

**Handoff**

- `/#/audio/ffmpeg-audio-internals` is registered in navigation and search. Anchors are `#ffmpeg-audio-command`, `#ffmpeg-frame-memory`, `#ffmpeg-filter-negotiation` and `#ffmpeg-audio-ffprobe`. The command section links to Task 23's `#pipeline-ffmpeg` in both directions and the chapter links to the FFmpeg 9.0.2 structure explorer.
- The exact command is `ffmpeg -i input.mp4 -af volume=0.5 -ar 48000 -c:a aac output.m4a`. Reproduction commands, pinned FFmpeg n9.1 sources and observed n9.1 trace and ffprobe values are in `docs/ffmpeg-audio-trace.md`. The fixture is audio-only 44.1 kHz stereo AAC-LC. Automatic stream selection depends on the input and build. The n9.1 CLI uses `SyncQueue` to reblock audio for this command. The chapter describes `AVAudioFifo` as a separate library API. Recorded inputs and outputs preserve 0.160 s across 7,056 and 7,680 presented sample frames. The output MP4 edit and discard reconcile that count with nine coded access units.
- Three focused model cases, all 35 Node test files, TypeScript, focused ESLint, `git diff --check` and production build passed. `tests/ffmpegAudio.browser.mjs` passed on isolated Vite `5297` and Chrome CDP `9347`. The final suite passed 24 checks on Vite `5184` and Chrome CDP `9234`, including both reciprocal links, frame memory, converter insertion and drain, observed metadata and 390 px layout. Repository lint retained the baseline five errors and six warnings. The build retained its chunk-size warning.

### 27 Audio Quality and Measurement

Prerequisites 06–08.

- [x] Teach peak, RMS, dBFS, SPL, LUFS, momentary/short-term/integrated loudness, Loudness Range, true peak, intersample peaks, headroom, SNR, THD, quantization noise, response, and objective versus subjective measurement including ABX and perceptual evaluation. Source ITU-R BS.1770 and EBU R128.
- [x] Build equal-peak/different-energy comparisons and a clipping/headroom simulator for gain, mixing, float levels, integer saturation and overflow. Label simplified energy and oversampling metrics. Claim standards compliance only with verified weighting, gating, and required measurement behavior.
- [x] Verify RMS and known gain relationships, peak/intersample distinctions in fixture examples, clipping behavior, and any standards-compliance claims against reference vectors.

**Handoff**

- `/#/audio/audio-quality-and-measurement` is registered in navigation, search and the pager. Anchors are `#audio-levels`, `#equal-peak-energy`, `#programme-loudness`, `#clipping-headroom` and `#distortion-and-listening`. The chapter cites ITU-R BS.1770-5, EBU R 128 v5.0, EBU Tech 3341/3342 and primary listening-test references.
- `audioQualityModel.ts` exposes `compareEqualPeak` and `analyzeHeadroom` for the fixed mono fixtures. The equal-peak lab reuses `pcmLevels` from `audioMathModel.ts` and uses unweighted RMS with full-scale magnitude 1. Headroom uses a known phase-offset 12 kHz tone sampled at 48 kHz, evaluates quarter-frame points analytically, reuses `quantizeSignedPcm` and contrasts saturation with two's-complement wrapping. The fixture metrics carry no standards-compliance claim. The analytic sample and peak vectors live in `tests/audioQuality.test.mjs`. For general workbench PCM, use `pcmLevels` and `quantizeSignedPcm` directly.
- Four focused model cases, all 37 Node test files, TypeScript, focused ESLint, `git diff --check` and production build passed. Repository lint retained the five baseline errors and six warnings and the build retained its large-chunk warning.
- `tests/audioQuality.browser.mjs` passed 17 checks on isolated Vite `5200` and Chrome CDP `9250`, and passed independently on Vite `5184` and Chrome CDP `9234`. Checks cover heading focus, keyboard changes and reset, equal-peak readouts, intersample headroom, signed clipping and overflow, source links, search and the 390 px reduced-motion layout.

### 28 Performance and Systems Engineering

Prerequisites 23 and 24.

- [x] Cover compute complexity, SIMD, memory bandwidth and locality, planar/packed access, allocation, reuse, copying and zero-copy tradeoffs, rings, producer/consumer scheduling, threading, real-time constraints, backpressure, and algorithmic/device/total latency.
- [x] Build a latency budget with capture, frame accumulation, lookahead, processing, network, jitter buffer, decode, playback, and device inputs. Show serialized versus overlapping stages and throughput. Build memory/throughput calculators for formats, rates, channels, duration, streams, and stages with multichannel and high-density cases.
- [x] Verify calculated contributions, units, overlap assumptions, and known high-density memory and throughput values. Cite any measured performance claims to actual workload and hardware evidence.

**Handoff**

- `/#/audio/performance-and-systems-engineering` is registered in navigation, search and the pager. Anchors are `#audio-compute-memory`, `#realtime-audio-scheduling`, `#latency-budget` and `#pcm-throughput`. The chapter cites PortAudio v19.7.0 for callback and ring contracts, FFmpeg 8.0 for audio layouts and Intel's 248966-050 manual for AVX width.
- `audioPerformanceModel.ts` exposes `latencyBudget`, `latencyDefaults`, `latencyStages`, `pcmThroughput`, `throughputFormats` and `throughputPresets`. Latency inputs use integer microseconds and the sample rate and frame count. The results use exact bigint ticks with `ticksPerSecond = rate × 1,000,000`. The first block has the same path in both schedules. The serial path holds later blocks before capture, and the overlapped path queues only before busy processing or decoding workers. Other stages contribute fixed waits. PCM residency and rates use tight storage and exact bigint byte counts. Requested buffer duration rounds down to complete frames. The traffic model assumes one full read and write per stage. Stage times, bandwidth and throughput describe modeled workloads. Serialize bigint fields for use across JSON boundaries. Use Task 24's ring model for bounded device queues and faults.
- Five focused model cases, all 37 Node test files, TypeScript, focused ESLint, `git diff --check` and production build passed. Repository lint retained the baseline five errors and six warnings and the build retained its large-chunk warning.
- `tests/audioPerformance.browser.mjs` passed 24 checks on isolated Vite `5201` and Chrome CDP `9251`, and passed independently on Vite `5184` and Chrome CDP `9234`. Checks cover exact examples, stage wait and throughput, precision and storage width, input validation and recovery, search, history and ring cross-link focus, and keyboard inspection on the 390 px reduced-motion layout.

### 29 Audio Failure Modes and Diagnostics

Prerequisites 17–28.

- [x] Build the troubleshooting encyclopedia covering clicks, clipping, silence, speed/pitch, swapped/missing channels, cancellation/downmix, format/rate/endianness, priming/gapless, fixed lip sync versus drift, rounding/discontinuities, duplicate/missing samples, under/overruns, invalid codec config/layout/ADTS, broken sample tables/tfdt, boundary gaps, reconfiguration, state loss and flushing.
- [x] For each case expose symptom, likely causes, discriminating evidence, metrics and structures, diagnostic commands, fixes and tradeoffs.
- [x] Build a healthy pipeline with selectable faults for 100 ppm clock error, missing AAC unit, off-by-one tick, wrong endianness, stereo reversal, incorrect sample rate signaling, erroneous tfdt, slow producer, and untrimmed priming. Exercises present evidence before revealing cause and mitigation.
- [x] Test that each modeled fault changes the intended evidence and that reset reproduces baseline. Verify representative diagnostics against fixture or command output.

**Handoff**

- `/#/audio/audio-failure-modes-and-diagnostics` is registered in navigation, search and the pager. Anchors are `#audio-fault-isolation`, `#audio-fault-bench`, `#audio-troubleshooting-cases` and `#audio-diagnostic-fixtures`. The encyclopedia has 17 cases with structured symptom, cause, contrasting evidence, commands, fixes and tradeoffs. Commands whose input is an application log use the field names described by the entry.
- `audioDiagnosticModel.ts` exports `diagnoseAudio` and the nine fault definitions. Exact clock and timestamp evidence uses the existing sync, PCM, ADTS, fragment continuity, trim and device-ring models. The lab compares the selected condition with a healthy baseline and lets readers exercise a diagnosis with the fault name hidden. Packet timing, clock drift, trim and queue observations use separate labeled windows. The pipeline does not encode or play audio.
- `audioDiagnosticFixtures.ts` contains the locally verified ffprobe n9.1 output for the existing ADTS, flat AAC and fragmented AAC fixtures. The ADTS offsets and sizes, 3840-frame AAC presentation after discard, and continuous track-1 fragment boundary at tick 5211 agree with the fixture evidence.
- All five focused model cases and 23 checks in `tests/audioDiagnostics.browser.mjs` passed on Vite `5201` and Chrome CDP `9251`. The root acceptance independently passed all 23 browser checks on Vite `5184` and Chrome CDP `9234`. Browser coverage includes all nine faults, exercise reveal and reset, deep-link focus, all fixture variants, search and the 390 px layout. TypeScript and focused ESLint passed.

### 30 Interactive Audio Engineering Laboratory

Prerequisites 05–29.

- [x] Compose the existing deterministic models into one shared configuration for sample rate, channel count/layout, sample format/bit depth, signal/duration, codec/frame settings, encoded bitrate, time base, target segment duration, delay/padding, drift, and device buffer size.
- [x] Deliver all 12 linked views. Show waveform, PCM values, channel memory, spectrum, codec frames, access units, sample tables, fragment/segment boundaries, A/V timestamps, decoded/presented timeline, playback occupancy, and latency. Resolve selection links only when the relationship is defined for the chosen mapping. Display enough sample/count/timestamp evidence to verify each link.
- [x] Deliver nine presets covering 48 kHz stereo AAC-LC, 44.1 kHz stereo music, 20 ms Opus, 96 kHz multichannel PCM, 16-channel contribution, 5.1 playback, live drift, AAC plus 59.94 fps fMP4, and independently trimmed clips. Clearly label modeled packet sizes, encoder behavior, and payload status.
- [x] Verify shared selections across layers, configuration changes invalidating stale selections, preset reset, bounded plotting for long inputs, queue bounds, and consistent exact timelines.

**Handoff**

- `/#/audio/interactive-audio-engineering-laboratory` is registered in navigation, search and the pager. Anchors are `#audio-workbench` and `#audio-workbench-mappings`. Nine presets and configurable signal, codec, timing and device fields drive all 12 panels. One panel renders at a time.
- `audioWorkbenchConfig.ts` defines the validated configuration, storage choices, modeled codec unit sizes, nine presets and panel labels. `audioWorkbenchModel.ts` uses exact decoded/presented intervals, source-to-unit lookup, cumulative media tick rounding, compact segment lookup, bounded flat table and fragment resolution, channel memory, quantized PCM, FFT, A/V grids, trim, the playback ring and the latency scheduler. The model keeps counts and addresses as bigint. The PCM unit at the end of a clip can have fewer frames than the configured block. Coarse media time bases can collapse distinct boundaries onto one tick, and the flat table panel explains when that prevents resolution.
- The shared selection distinguishes source samples, codec units, segments, clips, FFT bins and callbacks. A priming-only unit has no source mapping. A bin retains its analysis window. A queue callback contributes its occupancy to the latency budget without suggesting source sample identity. Input edits reselect source frame zero; reset restores the chosen preset. The browser uses string readouts and numeric plot coordinates at rendering boundaries.
- AAC and Opus use one modeled codec frame per access unit and bitrate-derived packet sizes. PCM bytes use the exact storage width and count. The flat and fragmented containers use independent synthetic byte spaces. No codec bitstream, container file or audio playback is generated. Full counts cover up to one hour while waveform rendering uses at most 256 frames, table previews use at most 12 rows and the ring retains at most 48 callbacks.
- All six focused model cases, all 39 Node test files, TypeScript, focused ESLint, `git diff --check` and the production build passed. Repository lint retained five baseline errors and six warnings. The build retained its large-chunk warning. `tests/audioWorkbench.browser.mjs` passed all 46 checks on Vite `5201` with Chrome CDP `9251` and independently on Vite `5184` with Chrome CDP `9234`. Browser coverage includes all views and presets, exact linked selections, unsupported links, valid and invalid edits, preset reset, long inputs, search, deep-link focus and the 390 px layout.

### 31 Audio Glossary, Formula Reference and Calculator Index

Prerequisites 04–30.

- [x] Complete a searchable glossary with alphabetical and topic navigation, concise and deeper definitions, units, related terms, common misconceptions, and stable links to chapter and visualization destinations. Expose a prominent disambiguation view for sample, frame, packet, channel, chunk, duration, clock, and buffer.
- [x] Complete the calculator index using prior models. Include PCM bitrate/storage/counts, frame and packet duration/count, average encoded bitrate, memory layout, timestamp conversion and error, shared A/V boundaries, segment alignment, priming/padding, drift, resampling ratio, queues/latency, bin spacing, dB/gain, and mixing matrix. Share parameters where it preserves unit and format semantics.
- [x] Link sources and formulas back to their chapters. Verify that glossary and formula results resolve from global audio search, and test link integrity, worked examples, term aliases, keyboard use, and mobile navigation.

**Handoff**

- `/#/audio/audio-glossary-formulas-and-calculators` is the 29th chapter. It exposes `#audio-unit-disambiguation`, `#audio-glossary`, `#audio-calculator-index` and 79 stable `#term-…` anchors. Entries include the unit, concise and deeper definitions, aliases used in search, common mistakes, related terms, and links to the original visualization and chapter. The local query combines with the alphabetical and topic filters.
- `audioGlossaryIndex.ts` contributes glossary records to global search. `audioFormulaIndex.ts` supplies 20 worked index entries and search records for the specialist calculators. The index links to the existing exact arithmetic, PCM, sync, trim, FFT, gain, latency, playback and mixing models in their chapters. The fixed-cadence calculator now also uses exact rational interval-to-unit conversion, named rounding and signed endpoint error. The workbench provides a single shared configuration where the rate, layout, codec and timing coordinates agree.
- All 16 focused checks in `tests/audioGlossary.browser.mjs` passed on Vite 5184 and Chrome CDP 9234. They cover alias and specialist formula search, combined filters, term focus, keyboard navigation, a 390 px reduced-motion layout and the AAC/Opus worked counts. The Task 32 audit checked actual destinations for all glossary and formula records and all calculator entries. TypeScript, focused ESLint and the production build passed.

### 32 Reference acceptance and final reconciliation

Prerequisites 01–31.

- [x] Audit all 29 chapters and every required visualization against this backlog and the brief. Exercise representative engineer workflows end to end, including sample-to-byte reconstruction, AAC framing inspection, fragment gap diagnosis, 16-channel mapping, gapless trimming, long-running A/V sync, two-second segment alignment, underrun diagnosis, and FFmpeg/browser ownership.
- [x] Audit primary sources by chapter, including ISO/IEC 14496-12, 14496-3, 14496-14, 23000-19, and 23009-1, RFC 6716, 7845, 9639, 3533, and 8216, Apple QuickTime and HLS docs, pinned FFmpeg materials, W3C WebCodecs/Web Audio/MSE, ITU-R BS.1770, and EBU R128. Check that edition-dependent claims and observed capabilities retain their qualifications.
- [x] Verify all local inspection paths with known and malformed fixtures, bounded reads, cancellation, accurate evidence labels, and zero file upload. Confirm exact timing and byte arithmetic, whole-unit boundaries, trim and queue invariants, and reversible lossless reconstruction.
- [x] Run the type checker, full Node suite, linter, production build, and browser acceptance. Check old reference routes, new routes and anchors, search, reduced motion, playback start/stop, unmount cleanup and responsive behavior. Record command outcomes and any remaining baseline failures.
- [x] Record the verified deliverables and close all backlog items only when the implementation and acceptance evidence are present. If execution stops earlier, leave the app working and list the exact chapters or visualizations still incomplete.


**Handoff**

- [Final acceptance](audio-engineering-acceptance.md) maps all 29 published chapters to their tools, source editions and acceptance paths. Tasks 08 and 16 are incorporated into the DSP and MP4 chapters respectively. During reconciliation, the DASH/HLS chapter gained a direct ISO/IEC 23009-1:2026 citation and a dated MSE working-draft link.
- The exact FFmpeg command was reproduced with the pinned n9.1 tools and the documented 44.1 kHz stereo AAC-LC input. It preserved 0.160000 s and yielded the recorded 7,056 input versus 7,680 output presented frames and eight versus nine coded packets. The debug run confirmed volume application and automatic resampling. [Reproduction recipe, source and trace](ffmpeg-audio-trace.md)
- `tests/audioReferenceAcceptance.browser.mjs` passed on Vite 5202 with Chrome CDP 9252 and independently on Vite 5185 with CDP 9235. It renders all 29 chapters at 390 px with reduced motion, verifies 241 internal audio destinations and named source locators, and checks 19 legacy routes and the original audio entry redirect. All six local inspector entry points read within fixture ranges, rejected malformed replacements, discarded delayed valid results and sent zero network requests.
- The final combined browser run passed all 33 suites on Vite 5185 and Chrome CDP 9235, using a fresh tab per suite. All 39 Node test files, TypeScript, focused ESLint, `git diff --check` and the production build passed. Repository lint retains five baseline errors and six warnings in the existing video and visualization files. Vite retains the baseline bundle-size warning.
