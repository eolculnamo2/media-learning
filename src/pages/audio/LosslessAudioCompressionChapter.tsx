import { Link } from 'react-router'
import { LosslessPredictionLab } from '../../components/audio/LosslessPredictionLab'
import { audioCodecAnchor, audioCodecSlug } from '../../components/audio/audioCodecIndex'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './DigitalSignalProcessingChapter.css'
import './LosslessAudioCompressionChapter.css'

const flac = 'https://www.rfc-editor.org/rfc/rfc9639.html'
const alac = 'https://github.com/macosforge/alac/blob/master'

export default function LosslessAudioCompressionChapter() {
  return <>
    <AudioSection id="prediction" title="How can fewer bits reproduce the same PCM?">
      <p>A <Link to={audioChapterHref('audio-compression-fundamentals', 'redundancy')}>lossless codec</Link> sends what the decoder needs to recover every input PCM integer. Inside a block, the encoder predicts sample <var>x[n]</var> from earlier samples and sends the exact signed residual <var>e[n]</var> = <var>x[n]</var> − <var>p[n]</var>. The decoder computes the same <var>p[n]</var> from its previously reconstructed samples and adds <var>e[n]</var>. Exact starting values and the same integer arithmetic make each subsequent sample exact by induction. A good prediction saves bits when it moves much of the residual distribution toward zero. <a href={`${flac}#section-4.3`}>RFC 9639 (2024), §§4.3–4.4</a></p>
      <p><Link to={audioChapterHref(audioCodecSlug, audioCodecAnchor('flac'))}>FLAC</Link> defines fixed predictors of orders 0–4. Order 0 predicts zero, order 1 repeats the previous sample, and order 2 extends the previous slope. Its more general linear predictor signals signed integer coefficients, their precision, and a right shift. For order <var>m</var>, it takes <var>m</var> preceding samples, sums their coefficient-weighted products, and applies the shift. Both forms write the first <var>m</var> samples as warm-up values at every subframe start. Constant subframes store one repeated value. Verbatim subframes store PCM directly and bypass residual coding. <a href={`${flac}#section-9.2`}>RFC 9639 (2024), §§9.2.3–9.2.6</a></p>
      <p>For three 16-bit samples of 1,000, 1,006 and 1,011 counts, order 2 stores 1,000 and 1,006 as warm-up. It predicts 2 × 1,006 − 1,000 = 1,012 counts and sends −1 count. The decoder adds −1 to 1,012 to recover 1,011. The prediction may exceed the PCM range, so clamping or using a narrow accumulator can corrupt reconstruction. FLAC also limits coded residual magnitudes to less than 2³¹ and requires verbatim coding if no suitable predictor keeps all residuals in range. <a href={`${flac}#section-9.2.7.3`}>RFC 9639 (2024), §9.2.7.3 and Appendix A</a></p>
    </AudioSection>

    <AudioSection id="rice-residuals" title="Turn small residuals into short Rice words">
      <p>FLAC folds signed residuals into unsigned values, with 0, −1, +1, −2, +2 mapping to 0, 1, 2, 3, 4. For folded value <var>u</var> and Rice parameter <var>k</var>, split <var>u</var> into quotient ⌊<var>u</var> / 2<sup><var>k</var></sup>⌋ and remainder <var>u</var> mod 2<sup><var>k</var></sup>. Send one zero per quotient unit, a terminating one, and <var>k</var> remainder bits. With <var>k</var> = 2, residual −3 folds to 5, giving quotient 1 and remainder 1, so the word is <code>0101</code> (4 bits). <a href={`${flac}#section-9.2.7.2`}>RFC 9639 (2024), §9.2.7.2</a></p>
      <p>Smaller <var>k</var> reduces the fixed remainder cost but lengthens the unary prefix for outliers. FLAC can select a separate parameter in each partition and can escape a partition to fixed-width signed residuals. If a wideband block has weak prediction, the residuals can spread farther from zero and cost more to code than the raw PCM. An encoder weighs side information and warm-up costs as well as the residual payload. <a href={`${flac}#section-9.2.7`}>RFC 9639 (2024), §9.2.7</a></p>
    </AudioSection>

    <AudioSection id="prediction-lab" title="Compare prediction, residuals and reconstructed PCM">
      <p>Compare the ramp and noise with fixed order 2. Switch to the tone and try the two-tap linear predictor. Every run reconstructs from the emitted Rice words. The lab uses a simplified mono block format with an extended integer range for testing, so its bit totals describe the model.</p>
      <LosslessPredictionLab />
    </AudioSection>

    <AudioSection id="blocking-and-decorrelation" title="Separate time blocks, frame bytes and stereo channels">
      <p>A block contains an interval of PCM for all channels. A native FLAC frame packages that block in a header, one coded subframe per channel component, byte padding and a footer. Fixed blocking signals a frame number and uses the same sample count for full blocks. Variable blocking signals the first sample number, allowing block duration to vary. Either strategy can yield different frame byte counts as the signal and coding choices change. For example, 4,096 samples per channel at 48,000 Hz span about 85.333 ms. The corresponding raw stereo block at 24 bits per sample occupies 24,576 bytes, while the encoded frame size depends on the data. <a href={`${flac}#section-9`}>RFC 9639 (2024), §§8.2 and 9</a></p>
      <p>FLAC stereo may code independent left and right, one channel plus the difference, or mid and side. For the last choice, <var>M</var> = ⌊(<var>L</var> + <var>R</var>) / 2⌋ and <var>S</var> = <var>L</var> − <var>R</var>. Recover the exact sum as 2<var>M</var> + (<var>S</var> mod 2), taking parity as 0 or 1, then solve for <var>L</var> and <var>R</var>. With <var>L</var> = 1,002 and <var>R</var> = 999 counts, <var>M</var> = 1,000 and <var>S</var> = 3. The parity restores the odd sum 2,001. Correlated channels often keep the side small, though a full-range difference can need one extra bit. <a href={`${flac}#section-4.2`}>RFC 9639 (2024), §§4.2 and 9.1.3</a></p>
    </AudioSection>

    <AudioSection id="alac" title="Follow Apple Lossless packet reconstruction">
      <p><Link to={audioChapterHref(audioCodecSlug, audioCodecAnchor('alac'))}>ALAC</Link> packets arrive with decoder configuration supplied by the container. Apple’s compatible version 0 configuration gives a default PCM frame count per packet and a partial packet can override it explicitly. Apple’s encoder defaults to 4,096 PCM frames per packet. Packet byte length varies with the signal, including when the PCM frame count stays fixed. <a href={`${alac}/ALACMagicCookieDescription.txt`}>Apple ALAC magic cookie and MP4/CAF mapping</a></p>
      <p>In Apple’s published 2011 decoder, a compressed channel element supplies initial predictor coefficients and a shift. It decodes the first value directly from the entropy stream and can reconstruct subsequent startup values by differencing before the full predictor runs. Its adaptive linear predictor updates coefficients from decoded residuals. Its Golomb/Rice-style residual coder adapts to recent magnitudes, uses a modified divisor and remainder representation, and supports zero runs. Stereo elements can use a reversible weighted channel mix with a difference signal. Shifted low bytes, when present, are restored after prediction and unmixing. Apple’s encoder can choose an uncompressed escape when the compressed form costs too many bits. <a href={`${alac}/codec/ALACDecoder.cpp`}>Apple ALAC decoder</a> · <a href={`${alac}/codec/dp_dec.c`}>Predictor</a> · <a href={`${alac}/codec/ag_dec.c`}>Residual decoder</a> · <a href={`${alac}/codec/matrix_dec.c`}>Stereo inverse</a> · <a href={`${alac}/codec/ALACEncoder.cpp`}>Encoder</a></p>
    </AudioSection>

    <AudioSection id="integrity" title="Verify the encoded frame and the decoded samples">
      <p>FLAC’s CRC-8 covers the header through the byte before the CRC. Its CRC-16 covers the full frame through the padding before the footer CRC. A known STREAMINFO MD5 checks the stream’s decoded PCM, serialized as signed, little-endian, byte-aligned samples interleaved in channel order. CRC and MD5 report corruption or a sample mismatch at different scopes. Lost samples still require recovery from another copy. <a href={`${flac}#section-8.2`}>RFC 9639 (2024), §8.2</a> · <a href={`${flac}#section-9.1.8`}>§9.1.8</a> · <a href={`${flac}#section-9.3`}>§9.3</a></p>
      <p>Apple’s published ALAC decoder checks packet structure and bounds without a FLAC-style frame CRC or stream PCM digest. For a round-trip test, retain trusted reference PCM and compare decoded values and sample counts per channel, or hash a canonical PCM serialization on both sides. Comparing WAV and M4A file bytes would also compare unrelated container metadata. <a href={`${alac}/codec/ALACDecoder.cpp`}>Apple ALAC decoder (2011)</a> · <a href={`${alac}/ALACMagicCookieDescription.txt`}>Apple ALAC configuration and mapping</a></p>
    </AudioSection>

    <AudioSection id="practice" title="Predict the cost of a new block boundary">
      <p>Use the ramp and fixed order 2. Predict what happens to the 64-sample record’s modeled bit cost and reconstruction error if you switch from blocks of 16 to blocks of 8. Inspect the first two samples of a later block before opening the answer.</p>
      <details className="audio-exercise">
        <summary>Reveal the warm-up cost and reconstruction</summary>
        <p>The four 16-sample blocks each use 32 warm-up bits and 14 one-bit Rice words, totaling 184 bits. The eight 8-sample blocks each use 32 warm-up bits and six one-bit Rice words, totaling 304 bits. Order 2 still reconstructs every sample exactly. The extra cost comes from warming up twice as often, even though the slope continues across the block boundary.</p>
      </details>
    </AudioSection>
  </>
}
