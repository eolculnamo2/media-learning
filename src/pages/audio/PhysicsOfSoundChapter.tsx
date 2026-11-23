import { Link } from 'react-router'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { HarmonicLab, SuperpositionLab, WaveformLab } from '../../components/audio/SoundLabs'
import { useSoundPreview } from '../../components/audio/useSoundPreview'
import { AudioSection } from './AudioSection'
import './PhysicsOfSoundChapter.css'

export default function PhysicsOfSoundChapter() {
  const preview = useSoundPreview()

  return (
    <>
      <AudioSection id="waveform" title="Pressure, period, and wavelength">
        <p>Why can two speakers playing the same tone produce a quiet spot? A microphone measures local pressure variation, so what it captures depends on the timing of the arriving waves. In air, <strong>sound pressure</strong> is the signed variation from ambient pressure in pascals (Pa). When the variation is small, a traveling sinusoidal wave can be modeled as <var>p</var>(<var>x</var>, <var>t</var>) = <var>A</var> sin(2π<var>f</var><var>t</var> − 2π<var>x</var>/<var>λ</var> + <var>φ</var>). Peak amplitude <var>A</var> is in Pa, time <var>t</var> in seconds, position <var>x</var> and wavelength <var>λ</var> in meters, and initial phase <var>φ</var> in radians. The lab shows one fixed position and lets you enter phase in degrees (360° = 2π rad). <a href="https://www.grc.nasa.gov/www/k-12/BGP/sound.html">NASA Glenn, Speed of Sound</a></p>
        <dl className="audio-math">
          <div><dt>Frequency <var>f</var></dt><dd>500 Hz = 500 cycles/s</dd></div>
          <div><dt>Period <var>T</var> = 1/<var>f</var></dt><dd>1 / (500 Hz) = 2 ms between successive rising zero crossings</dd></div>
          <div><dt>Wavelength <var>λ</var> = <var>c</var>/<var>f</var></dt><dd>343 m/s / 500 Hz = 0.686 m between equal-phase points in space</dd></div>
        </dl>
        <p>The lab assumes dry air near 20 °C, with wave speed <var>c</var> ≈ 343 m/s. Positive phase shifts a peak earlier. A delay instead shifts it later and changes phase by −360° × <var>f</var> × delay in seconds. Opposite-slope zero crossings in the sine are half a period apart. The spacing between same-slope crossings gives the full period. <a href="https://www.grc.nasa.gov/WWW/K-12/airplane/Images/naca1135.pdf#page=8">NACA Report 1135 (1953), equation 29b</a></p>
        <WaveformLab preview={preview} />
        <p>Each Play button captures the current settings in a two-second mono Web Audio preview with a low, fixed digital gain and short fades. Stop interrupts it, and playing another lab replaces it. Your device and volume control determine the pressure you hear. <a href="https://www.w3.org/TR/2021/REC-webaudio-20210617/">Web Audio API 1.0, W3C Recommendation (2021)</a></p>
      </AudioSection>

      <AudioSection id="superposition" title="Superposition and phase cancellation">
        <p>In the linear model the pressures add point by point at the listener. Two in-phase 1 Pa peak, 500 Hz tones yield 2 Pa peak. Put the second tone 180° out of phase at 0.5 Pa peak and the sum falls to 0.5 Pa peak. Raise it to 1 Pa and the ideal sum is zero. For equal frequencies the two phase vectors add. The magnitude of the result is √(<var>A</var>² + <var>B</var>² + 2<var>A</var><var>B</var> cos <var>Δφ</var>), in Pa peak. <a href="https://dspfirst.gatech.edu/chapters/03spect/overview.html">Georgia Tech DSP First, Spectrum Representation</a></p>
        <SuperpositionLab preview={preview} />
        <p>At 500 Hz, a 1 ms delay creates a half-cycle phase shift. At 1 kHz the same delay creates a whole-cycle shift. A fixed delay can therefore create frequency-dependent cancellations when you mix a delayed copy back with its source. At two different frequencies the relative phase advances at their difference frequency. The lab’s mixed-frequency choices fit whole cycles of both tones in the plotted interval, so the average cross term is zero and the mean-square pressures add.</p>
      </AudioSection>

      <AudioSection id="harmonics" title="Fundamentals, harmonics, and timbre">
        <p>The <strong>fundamental frequency</strong> <var>f</var><sub>0</sub> is the inverse of the shortest repeat period. Harmonic <var>n</var> lies at <var>n</var><var>f</var><sub>0</sub>. A harmonic can have zero amplitude, even at <var>f</var><sub>0</sub> when the other components still give the same shortest period. The relative strengths of partials help distinguish sounds at the same pitch. Attacks, decays, and noise also contribute to <strong>timbre</strong>. <a href="https://www.phys.unsw.edu.au/jw/sound.spectrum.html">Joe Wolfe, UNSW Music Acoustics</a></p>
        <p>The synthesizer sums <var>b</var><sub><var>n</var></sub> sin(2π<var>n</var><var>f</var><sub>0</sub><var>t</var>) up to the chosen highest harmonic. For the unit-peak ideal shapes, the square uses 4/(π<var>n</var>) at odd indices, the triangle uses alternating signs with magnitude 8/(π²<var>n</var>²) at odd indices, and the rising sawtooth uses alternating signs with magnitude 2/(π<var>n</var>) at every index. A negative sine coefficient is equivalent to a 180° phase shift. With a finite sum, terms near a discontinuity produce visible ringing and can overshoot the ideal 1 Pa peak. The spectrum plots the configured coefficient magnitudes before playback. <a href="https://www.cs.cmu.edu/~15322/book/ch03/03.html">Carnegie Mellon, Fourier coefficients for the three shapes</a></p>
        <HarmonicLab preview={preview} />
        <p><Link to={audioChapterHref('digital-signal-processing', 'fft-lab')}>Measure harmonics from PCM in the FFT lab.</Link></p>
        <p>At a 250 Hz fundamental, inspect harmonic 2 at 500 Hz. It is absent from square and triangle waves and present in the sawtooth. Try harmonic 3 at 750 Hz on both the square and the triangle to compare the different rolloffs and phases. <Link to={audioChapterHref('digital-audio-and-pcm', 'adc-simulator')}>See what happens when a partial crosses Nyquist.</Link></p>
      </AudioSection>

      <AudioSection id="levels-and-hearing" title="Pressure level and hearing sensitivity">
        <p>Pressure and amplitude ratios are linear quantities. An airborne <strong>sound pressure level</strong> uses a logarithmic scale, 20 log<sub>10</sub>(<var>p</var><sub>RMS</sub> / 20 µPa) dB SPL, where RMS is the square root of the mean of the squared pressure over a stated interval. For a sine over whole cycles, <var>p</var><sub>RMS</sub> = <var>A</var>/√2. A 1 Pa peak sine is about 91.0 dB SPL, and doubling the pressure adds about 6.02 dB. A power ratio uses 10 log<sub>10</sub> instead. The reference for digital dBFS is full scale, so converting a digital reading to dB SPL requires calibrating the playback chain. <a href="https://www.iso.org/obp/ui?_escaped_fragment_=iso%3Astd%3Aiso%3A3747%3Aed-3%3Av1%3Aen">ISO 3747:2010, §3.2</a></p>
        <p>Pure tones at the same dB SPL can sound different in loudness. For example, ISO’s equal-loudness contours generally place a low bass tone at a higher SPL than a 1 kHz tone for the same perceived loudness. The required difference varies with level. ISO 226:2023 specifies contours for continuous frontal tones heard with both ears in a free field by a reference group of healthy listeners aged 18–25. The contours describe those listening conditions and vary from an individual listener’s hearing. <a href="https://www.iso.org/standard/83117.html">ISO 226:2023, third edition</a> · <a href="https://www.jstage.jst.go.jp/article/ast/45/1/45_e23.66/_article">Suzuki, Takeshima, and Kurakata (2024)</a></p>
      </AudioSection>

      <AudioSection id="practice" title="Predict the effect of a path delay">
        <p>Two coherent waves reach a microphone at 500 Hz, each 1 Pa peak. The second path is 0.343 m longer in the lab’s air model, with amplitude held constant. Predict the delay, the result at 500 Hz, and what happens at 1 kHz if the path lengths stay the same. Try the phase cancellation preset before revealing the answer.</p>
        <details className="audio-exercise">
          <summary>Reveal the delay and pressure sum</summary>
          <p>The delay is 0.343 m / 343 m/s = 1 ms. At 500 Hz that is half of a 2 ms period, so the equal-amplitude waves cancel at the microphone. At 1 kHz it is a whole period, so they add to 2 Pa peak. The cancellation applies at this listening position and depends on the two amplitudes matching.</p>
        </details>
      </AudioSection>
    </>
  )
}
