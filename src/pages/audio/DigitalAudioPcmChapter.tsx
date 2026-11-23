import { Link } from 'react-router'
import { AdcSimulator } from '../../components/audio/AdcSimulator'
import { PcmInspector } from '../../components/audio/PcmInspector'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './DigitalAudioPcmChapter.css'

export default function DigitalAudioPcmChapter() {
  return (
    <>
      <AudioSection id="sample-frames" title="What determines time and storage?">
        <p>A recording reports 48 kHz and two channels. To find its duration from a raw PCM payload, first establish the number of bytes stored per channel value. One <strong>sample frame</strong> groups the values for all channels at a single clock instant. The sample rate counts those instants per second, and the zero-based sample index <var>n</var> within any channel corresponds to time <var>n</var> / <var>f</var><sub>s</sub> seconds from that channel’s origin. <a href="https://learn.microsoft.com/en-us/windows/win32/api/mmreg/ns-mmreg-waveformatex">Microsoft WAVEFORMATEX reference</a></p>
        <p>At 48,000 frames/s, one second of signed 16-bit stereo PCM contains 48,000 frames and 48,000 values per channel. The last frame is at 47,999/48,000 s, and the one-second interval ends one sample period after it.</p>
        <dl className="audio-math">
          <div><dt>Scalar values</dt><dd>48,000 frames × 2 values/frame = 96,000 values</dd></div>
          <div><dt>Bytes per frame</dt><dd>2 channels × 2 bytes/value = 4 bytes/frame</dd></div>
          <div><dt>PCM payload</dt><dd>48,000 frames × 4 bytes/frame = 192,000 bytes</dd></div>
          <div><dt>Bitrate</dt><dd>192,000 bytes/s × 8 bits/byte = 1,536,000 bit/s</dd></div>
        </dl>
        <p>Doubling the number of channels doubles the payload at the same duration. Dividing the total scalar count by the sample rate would report two seconds for this one-second stereo recording. These calculations assume tightly stored channel values and exclude container headers, metadata, and alignment between blocks. <Link to={audioChapterHref('the-audio-universe', 'worked-example')}>PCM and encoded payload budgets</Link></p>
      </AudioSection>

      <AudioSection id="adc-simulator" title="ADC simulator and aliasing">
        <p>An ADC first measures an input at discrete times and then assigns each measurement to a finite code. These steps lose different information. Distinct continuous signals can already share the same samples, while distinct measurements can round to the same code. For ideal baseband reconstruction, the input bandwidth must lie below half the sample rate. Real analog anti-alias filters need room for a transition band before the frequencies that would fold into the band of interest. <a href="https://www.noisebridge.net/images/e/e5/Shannon_noise.pdf">Shannon’s sampling theorem (1949)</a> · <a href="https://www.analog.com/media/en/training-seminars/tutorials/mt-002.pdf">Analog Devices MT-002</a></p>
        <p>At 8 kHz, the first four measured values of a 6 kHz cosine with peak amplitude 0.8 and zero phase are 0.8, 0, −0.8, and 0. The same 2 kHz cosine gives that sequence because 6,000 = 8,000 − 2,000 Hz and cosine is even. At integer sample indices, subtracting a frequency from the sample rate reverses the angle modulo whole cycles. With another phase convention, the alias may need a phase reversal. Try the comparison preset and turn on the ideal anti-alias filter to remove the 6 kHz tone before it folds.</p>
        <AdcSimulator />
        <p className="audio-pcm-note">The model uses instantaneous samples and an ideal low-pass that removes tones at or above Nyquist when enabled. It draws the original continuous input even while filtering. The reconstruction sums scaled sinc kernels from the quantized samples with 32 extra samples on each side of the display and assumes zero beyond that record. Finite-record effects and quantization can change the recovered shape. An output reconstruction filter passes the intended baseband and attenuates the images created by conversion. Once a high-frequency input has folded into baseband, output filtering cannot distinguish it from an original tone at the alias frequency. <a href="https://www.analog.com/media/en/training-seminars/tutorials/mt-002.pdf">Analog Devices MT-002</a></p>
      </AudioSection>

      <AudioSection id="quantization" title="Quantization, clipping, and noise">
        <p>The simulator uses a signed <var>N</var>-bit quantizer with step 2<sup>1−<var>N</var></sup> in normalized full-scale units. It rounds to the nearest code, with ties toward positive infinity, and saturates the result to the available endpoints. For an unsaturated result the magnitude of the reconstruction error is at most half a step. Once the rounded code exceeds the range, the error can be larger. At 4 bits the step is 0.125, a measured 0.8 rounds to code 6 and decodes to 0.75, and the error is −0.05. At +1.2, saturation gives code 7 and amplitude 0.875, so the error is −0.325.</p>
        <p><strong>SNR</strong> is 20 log<sub>10</sub>(signal RMS / noise RMS) dB. With uniform, effectively uncorrelated quantization error over ±½ step and noise integrated across the Nyquist band, the ideal full-scale sine SNR is about 6.02<var>N</var> + 1.76 dB, or 98.1 dB at 16 bits. A coherent or low-level tone can give correlated error. <strong>Dynamic range</strong> compares the largest usable signal with a specified noise floor or minimum usable level. State the reference, bandwidth, and weighting before comparing numbers. The lab reports RMS error over its short trace, including any clipping error. <a href="https://www.analog.com/media/en/training-seminars/tutorials/mt-001.pdf">Analog Devices MT-001, rev. A (2008)</a></p>
        <p>Adding suitable <strong>dither</strong> before reducing precision trades signal-correlated quantization distortion for noise. A common audio choice is triangular dither made by adding two independent uniform values, each one quantizer step peak to peak. <strong>Noise shaping</strong> uses error feedback to redistribute the error across frequencies. Lower noise in one band can come at the cost of higher noise elsewhere. The simulator uses undithered quantization. <a href="https://aes.org/publications/elibrary/elibrary-page/?id=7047">Lipshitz, Wannamaker, and Vanderkooy (1992)</a> · <a href="https://aes.org/publications/elibrary/elibrary-page/?id=5956">Wannamaker (1991)</a></p>
      </AudioSection>

      <AudioSection id="pcm-inspector" title="PCM word and byte-order inspector">
        <p>Given raw bytes, the format tells you how to interpret them. Signed integer PCM uses two’s complement in the examples here. Unsigned 8-bit PCM uses an offset of 128 so that byte <code>80</code> means silence. Little-endian stores the least significant byte first, as in Microsoft’s 16-bit waveform PCM example. Big-endian starts with the most significant byte, as in the Audio/L16 mapping. Byte order applies within a value. Channel order is a separate property. <a href="https://learn.microsoft.com/en-us/windows/win32/multimedia/devices-and-data-types#pcm-waveform-audio-data-format">Microsoft waveform PCM packing</a> · <a href="https://datatracker.ietf.org/doc/html/rfc2586#section-3">RFC 2586, §3 (1999)</a></p>
        <p>This inspector divides signed or midpoint-centered integer codes by 2<sup><var>N</var>−1</sup>. For 16 bits, −32,768 maps to −1, and +32,767 maps to 0.999969482421875. That convention gives every step the same size. Mapping each endpoint to ±1 would require different scales for the two halves. The signed reading for unsigned PCM reinterprets its valid bits as two’s complement, while normalized amplitude uses the unsigned midpoint. IEEE 754 floats store the amplitude directly. Values can exceed ±1 in float, and conversion to bounded integer PCM can saturate. Float32 uses 24 bits of significand precision for normal values and rounded decimal input. Float64 uses 53. <a href="https://262.ecma-international.org/16.0/index.html#sec-numerictorawbytes">ECMAScript 2025, NumericToRawBytes</a></p>
        <p>Edit decimal, logical hex or binary, or bytes in either order. The inspector supports unsigned 8-bit, signed 16-, 24-, and 32-bit, left-aligned 24-in-32, and IEEE 754 Float32 and Float64. Packed 24-bit uses three bytes. The 24-in-32 example uses four bytes with the same high 24 valid bits and a low padding byte. This follows WAVEFORMATEXTENSIBLE’s alignment rule. A different representation can use a different alignment. <a href="https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ksmedia/ns-ksmedia-waveformatextensible">Microsoft WAVEFORMATEXTENSIBLE reference</a></p>
        <PcmInspector />
      </AudioSection>

      <AudioSection id="practice" title="Predict the byte order and duration">
        <p>A 48 kHz stereo recording uses signed 24 valid bits in 32-bit little-endian storage. Its first channel value is −4,194,304. Predict the four bytes and the full PCM payload for one second. What number would reversing the byte order yield? Check the value in the inspector before revealing the answer.</p>
        <details className="audio-exercise">
          <summary>Reveal the PCM word and payload</summary>
          <p>At 24 bits, −4,194,304 is <code>0xC00000</code>, or −0.5 normalized. Left-aligned in 32 bits the word is <code>0xC0000000</code> and its little-endian bytes are <code>00 00 00 C0</code>. Reading those bytes in big-endian order gives <code>0x000000C0</code>, meaning valid code 0 with a nonzero padding byte. One second uses 48,000 frames × 2 values/frame × 4 bytes/value = 384,000 bytes. Packing the same samples in three bytes each uses 288,000 bytes.</p>
        </details>
      </AudioSection>
    </>
  )
}
