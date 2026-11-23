import { Link } from 'react-router'
import { FragmentContinuityLab, LocalMp4Fragments, Mp4FragmentTimeline } from '../../components/audio/Mp4FragmentLabs'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './AudioTimelineLabs.css'

const isoBmff = 'https://hezhaojiang.github.io/slave/MP4/ISO-IEC-14496-12-Base-Format-2015.pdf'
const cmaf = 'https://www.iso.org/standard/85623.html'

export default function FragmentedMp4Chapter() {
  return <>
    <AudioSection id="fragment-addressing" title="Resolve audio packets from fragment metadata">
      <p>How can a demuxer start with a fragment and find the exact bytes and clock position of an AAC access unit? The initialization supplies the track ID, media timescale, sample entries and <code>moov/mvex/trex</code> defaults. The media supplies each local index and its payload. One <code>moof</code> can carry several tracks and a track can contribute several runs. <Link to={audioChapterHref('audio-inside-iso-bmff-and-mp4', 'mp4-audio-track')}>Flat MP4 indexing</Link> · <Link to="/dash-fragments">Fragment box diagrams</Link> · <a href={`${isoBmff}#page=68`}>ISO/IEC 14496-12:2015 §8.8</a></p>
      <p>Read <code>mfhd</code> for the increasing movie fragment sequence, then <code>traf/tfhd</code> for the track ID, base and overrides. Sample duration and size come from an explicit <code>trun</code> field, then a <code>tfhd</code> default, then <code>trex</code>. The sample description comes from <code>tfhd</code> or <code>trex</code>. A present <code>tfdt</code> provides the first DTS in media ticks. It carries 32 bits in version 0 and 64 in version 1. Otherwise the DTS follows the preceding decode duration for that track, including any samples indexed in the initialization. Accumulate preceding durations for later DTS values. Add the <code>trun</code> composition offset to get PTS. Version 0 stores that offset unsigned and version 1 stores it signed. <a href={`${isoBmff}#page=68`}>ISO/IEC 14496-12:2015 §§8.8.3–8.8.12</a></p>
      <p>Use the absolute <code>tfhd</code> base when present. Otherwise use the enclosing <code>moof</code> start when <code>default-base-is-moof</code> is set or for the first track fragment. A later track fragment can inherit the preceding track fragment’s data end. Add a signed <code>trun.data_offset</code> to that base. An absent offset starts the first run at the base and subsequent runs after the preceding run. Accumulate sample sizes within a run and verify the resulting ranges against <code>mdat</code> payload boundaries. An optional <code>sidx</code> maps referenced byte extents to presentation durations and can signal stream access points. It has its own timescale and its first offset is relative to the end of the index box. <a href={`${isoBmff}#page=70`}>ISO/IEC 14496-12:2015 §§8.8.7–8.8.8</a> · <a href={`${isoBmff}#page=76`}>§8.16.3</a></p>
    </AudioSection>
    <AudioSection id="fragment-timeline" title="Edit a fragment and trace its samples">
      <p>At 48,000 ticks/s, the initial <code>tfdt</code> of 96,000 is 2 seconds. A first duration of 1,024 ticks advances the next DTS by 21⅓ ms. The −8 tick composition offset places the first PTS ⅙ ms before its DTS. Predict where sample 2 begins after sample 1 occupies 192 bytes at byte 1,240, then select sample 2.</p>
      <Mp4FragmentTimeline />
      <details><summary>Reveal the starting offsets</summary><p>Sample 2 starts at byte 1,432 and DTS 97,024. Its size and duration come from <code>tfhd</code> in the initial setup. The first sample of run 2 follows sample 2 because its own run offset is absent.</p></details>
    </AudioSection>
    <AudioSection id="fragment-continuity" title="Diagnose sequence, clock and payload faults">
      <p>Check sequence numbers, each track’s decode ranges, and addressed byte ranges independently. A repeated fragment may have the same sequence and time. A bad table duration or <code>tfdt</code> can introduce a gap in a numerically consecutive sequence. After a signaled discontinuity, apply the delivery layer’s new clock mapping before making continuity claims across the boundary. <a href={`${isoBmff}#page=69`}>ISO/IEC 14496-12:2015 §§8.8.5 and 8.8.12</a></p>
      <FragmentContinuityLab />
    </AudioSection>
    <AudioSection id="cmaf-audio" title="Distinguish CMAF switching and random access from box layout">
      <p>CMAF constrains ISO BMFF for segmented delivery. A CMAF track begins with a header and continues as fragments. A segment contains one or more consecutive fragments. A chunk carries a contiguous part of a fragment and can be transferred before the full fragment is available. A switching set groups tracks intended to be interchangeable at aligned switch points under its media profile and decoder constraints. Generic fMP4 box structure alone does not establish conformance. In the W3C MSE ISO BMFF byte stream format, the initialization is an <code>ftyp</code> and <code>moov</code>. A media segment uses a <code>moof</code> with movie-fragment relative addressing followed by its <code>mdat</code> data. <a href={cmaf}>ISO/IEC 23000-19:2024 §§3, 7–8 and 10</a> · <a href="https://www.w3.org/TR/2026/NOTE-mse-byte-stream-format-isobmff-20261109/">W3C ISO BMFF byte stream format, November 2026 §§3–4</a></p>
      <p>For random access, identify a usable stream access point and follow the codec mapping for setup and roll or preroll. A decoder can consume earlier samples before the requested presentation position. In encrypted streams, track metadata such as <code>tenc</code> defines defaults. Fragment auxiliary metadata can include IVs and subsample information in <code>senc</code>, and <code>saiz</code>/<code>saio</code> describe auxiliary sizes and offsets. These can coexist with ordinary sample offsets. <a href="https://www.opus-codec.org/docs/opus_in_isobmff.html">Xiph Opus in ISO BMFF v0.6.8 §4.3</a> · <a href="https://www.iso.org/standard/84637.html">ISO/IEC 23001-7:2023 Common Encryption</a></p>
    </AudioSection>
    <AudioSection id="local-fragment-inspection" title="Inspect local fragmented media">
      <p>Choose a complete fragmented MP4 or media with relative addressing and its matching initialization. The browser reads bounded box and run metadata from up to 1 MiB per file, with 1,024 boxes per source and 4,096 media samples per inspection. Track IDs match the supplied initialization. The inspector displays structural metadata and derives byte ranges and media ticks before edit mapping. It lists <code>sidx</code> and encryption boxes by extent when encountered. Payload decoding, decryption, external data references, and brand or CMAF conformance validation are outside this inspector’s scope.</p>
      <LocalMp4Fragments />
    </AudioSection>
  </>
}
