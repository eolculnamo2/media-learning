import { Link } from 'react-router'
import { Mp4LocalInspector } from '../../components/audio/Mp4LocalInspector'
import { Mp4SampleTableExplorer } from '../../components/audio/Mp4SampleTableExplorer'
import { audioChapterHref } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './Mp4AudioChapter.css'

const bmff = 'https://www.iso.org/obp/ui/en/#iso:std:iso-iec:14496:-12:ed-8:v1:en'
const bmffText = 'https://hezhaojiang.github.io/slave/MP4/ISO-IEC-14496-12-Base-Format-2015.pdf'
const dolby = 'https://www.etsi.org/deliver/etsi_ts/102300_102399/102366/01.04.01_60/ts_102366v010401p.pdf#page=192'
const opus = 'https://www.opus-codec.org/docs/opus_in_isobmff.html'

export default function Mp4AudioChapter() {
  return <>
    <AudioSection id="mp4-audio-track" title="Where does an MP4 audio track keep its bytes and clocks?">
      <p>To decode one audio sample, locate its track, resolve its description and data reference, then reconstruct its byte range and timestamps. ISO Base Media File Format defines the boxes and indexing. MP4 is a format derived from it. Codec mappings define what a sample’s bytes represent and which decoder configuration the description carries. <a href={bmff}>ISO/IEC 14496-12:2026</a> · <a href="https://www.iso.org/standard/79110.html">ISO/IEC 14496-14:2020</a></p>
      <figure className="audio-mp4-tree">
        <figcaption>Typical self-contained, non-fragmented audio track</figcaption>
        <pre>{`ftyp                      brands
moov
  mvhd                    movie clock
  trak
    tkhd                  track ID and duration
    edts / elst           optional edits
    mdia
      mdhd                media clock
      hdlr                handler type soun
      minf
        smhd              sound presentation
        dinf / dref       data source entries
        stbl
          stsd            sample descriptions
          stts [ctts]     decode time, composition offset
          stsc            chunk runs and description indexes
          stsz or stz2    sample sizes
          stco or co64    chunk addresses
          [stss]          sync samples
          [sbgp / sgpd]   sample groups
mdat                      media payload`}</pre>
      </figure>
      <p><code>ftyp</code> declares a major brand and compatible brands. <code>moov</code> contains the movie and track metadata. Top-level <code>mdat</code> boxes carry media data. A file can have several of them, and track chunks can be interleaved inside their payloads. A common layout places <code>moov</code> before <code>mdat</code> to make indexing available early. Read box sizes and table offsets to establish locations. <a href={`${bmffText}#page=20`}>ISO/IEC 14496-12:2015 §§4–8</a></p>
      <p>Select audio by the <code>soun</code> handler in <code>mdia/hdlr</code>. The version-0 <code>smhd</code> contains an 8.8 fixed-point balance for presentation, with zero centered. The track ID in <code>tkhd</code> identifies the track within the movie. <code>stsd</code> entries carry codec and initialization information. Their one-based <code>data_reference_index</code> selects a <code>dref</code> entry. For a self-contained <code>url </code> entry, flag bit 0 is set and the location string is omitted. External references identify another data source. <a href={`${bmffText}#page=44`}>ISO/IEC 14496-12:2015 §§8.3–8.7</a> · <a href={`${bmffText}#page=173`}>§12.2</a></p>
      <p>Follow the existing <Link to="/boxes">MP4 box tree</Link>, <Link to="/samples">sample table visualization</Link>, and <Link to="/containers">container field reference</Link>. The <Link to={audioChapterHref('samples-frames-packets-and-buffers', 'unit-hierarchy')}>audio unit hierarchy</Link> explains how a container sample relates to a codec access unit and decoded PCM.</p>
    </AudioSection>

    <AudioSection id="mp4-timing-and-indexes" title="Read table versions and map media time to movie time">
      <p><code>mvhd</code> defines movie ticks per second and the movie duration. <code>tkhd.duration</code> uses that movie clock and reflects the track’s edited length. <code>mdhd</code> defines media ticks per second and the duration of the underlying media. For all three headers, version 1 widens creation time, modification time and duration from 32 to 64 bits. Timescales and track IDs stay 32-bit. Media ticks may coincide with the PCM sample clock under a specific mapping. Use the declared timescale and the <Link to={audioChapterHref('audio-mathematics', 'time-base')}>exact time-base conversion</Link> when communicating with a different clock. <a href={`${bmffText}#page=27`}>ISO/IEC 14496-12:2015 §§8.2–8.4</a></p>
      <dl className="audio-mp4-fields">
        <div><dt>stsc + stsd</dt><dd>A version-0 <code>stsc</code> row sets the first chunk, samples per chunk and sample-description index for a run. The next row starts a new run. Each chunk uses a single entry in version-0 <code>stsd</code>. Sample, chunk and description numbering begins at 1.</dd></div>
        <div><dt>stsz or stz2</dt><dd>Use one size box. Version-0 <code>stsz</code> contains either a nonzero common byte size or a 32-bit size per sample. Version-0 <code>stz2</code> packs sizes in 4, 8 or 16 bits. The first of two 4-bit entries in a byte occupies the high nibble.</dd></div>
        <div><dt>stco or co64</dt><dd>Use one chunk offset box. Both have version 0. <code>stco</code> stores 32-bit offsets and <code>co64</code> stores 64-bit offsets in the referenced source. Add only sizes of earlier samples in the same chunk.</dd></div>
        <div><dt>stts + optional ctts</dt><dd>Version-0 <code>stts</code> repeats each decode delta over a sample count. DTS is the sum of strictly preceding deltas. A final sample can have a zero delta. For unequal composition and decode time, add the matching <code>ctts</code> offset to DTS. Decode order stays in sample order. Version 0 uses unsigned 32-bit offsets and version 1 uses signed offsets. With no <code>ctts</code>, PTS equals DTS. Optional <code>cslg</code> can document the relationship between composition and decode timelines.</dd></div>
        <div><dt>stss</dt><dd>An absent version-0 sync table marks every sample as sync. A present empty table marks none. A populated table lists one-based sample ordinals in increasing order. Codec recovery metadata can still require packets before a seek target.</dd></div>
        <div><dt>sbgp + sgpd</dt><dd><code>sbgp</code> assigns runs of samples to descriptions in <code>sgpd</code> for a grouping type such as <code>roll</code>. Version 1 of <code>sbgp</code> adds a grouping-type parameter. Version 1 of <code>sgpd</code> adds default or per-entry lengths and version 2 adds a default description index. Presence and interpretation depend on the group and codec mapping.</dd></div>
      </dl>
      <p>A populated flat track needs the description, size, chunk and decode-time tables. For a fragmented track, an initialization sample table may be empty and fragment runs carry the corresponding per-sample data. <a href={`${bmffText}#page=45`}>ISO/IEC 14496-12:2015 §§8.5–8.9</a> · <Link to="/dash-fragments">Fragment reference</Link></p>
      <p>An <code>elst</code> row gives segment duration in movie ticks and a signed media start in composition ticks. Version 0 uses 32-bit fields and version 1 uses 64-bit fields. A media start of −1 inserts an empty span. For a rate-one edit starting at movie tick <var>T</var>, media start <var>M</var>, media PTS <var>P</var> and timescales <var>F</var><sub>movie</sub> and <var>F</var><sub>media</sub>, the mapped time is <var>T</var> + (<var>P</var> − <var>M</var>) × <var>F</var><sub>movie</sub> / <var>F</var><sub>media</sub>. Clip to the edit’s interval and retain fractional movie ticks until the receiving API requires rounding. An absent edit uses the implicit zero-origin mapping. The explorer models rate-one audio edits using the nominal <code>stts</code> packet span. Dwell edits and decoded output are outside the model’s scope. <a href={`${bmffText}#page=57`}>ISO/IEC 14496-12:2015 §§8.6.5–8.6.6</a></p>
    </AudioSection>

    <AudioSection id="mp4-sample-entries" title="Get decoder configuration from the selected entry">
      <p>Read the exact, case-sensitive FourCC for the active description. The <code>AudioSampleEntry</code> prefix gives a data reference and generic audio fields. Interpretation of its channel count, rate and child boxes depends on the mapping. The MP4 Registration Authority records the code points and their defining specifications. <a href="https://mp4ra.org/registered-types/codecs">MP4RA sample-entry codes</a> · <a href="https://mp4ra.org/registered-types/sample-entry-boxes">MP4RA sample-entry child boxes</a></p>
      <dl className="audio-mp4-fields">
        <div><dt>mp4a / esds</dt><dd>For MPEG-4 AAC, <code>esds</code> wraps an <code>ES_Descriptor</code>. Inside its <code>DecoderConfigDescriptor</code>, object type indication <code>0x40</code> identifies MPEG-4 Audio and the <code>DecoderSpecificInfo</code> payload carries <code>AudioSpecificConfig</code>. Its Audio Object Type and other fields identify the actual AAC variant. Access units use the sample tables for framing, so the decoder receives raw AAC units and configuration separately. <a href="https://www.joak.org/_media/public%3Ait%3Aiso_iec_14496-14-2020.pdf#page=16">ISO/IEC 14496-14:2020 §6</a> · <a href="https://www.rfc-editor.org/rfc/rfc6381.html#section-3.3">RFC 6381 §3.3</a> · <Link to={audioChapterHref('aac-deep-dive', 'audio-specific-config')}>Inspect AAC configuration</Link></dd></div>
        <div><dt>Opus / dOps</dt><dd>In the Xiph mapping, a sample contains one packet for each Opus bitstream. Version-0 <code>dOps</code> carries output channel count, pre-skip, input rate, output gain and mapping family, with stream and mapping fields where applicable. Use the 48 kHz media clock. The presentation edit handles the playable interval, and <code>roll</code> group data supplies seek preroll. <a href={opus}>Xiph Opus encapsulation v0.6.8 §§4.3–4.4</a> · <Link to={audioChapterHref('opus-deep-dive', 'opus-carriage')}>Compare Opus carriage</Link></dd></div>
        <div><dt>ac-3 / dac3</dt><dd>One AC-3 syncframe is a sample. <code>dac3</code> describes stream fields such as sample-rate code, bitstream ID, audio coding mode, LFE presence and bitrate code. The mapping specifies 1,536 decoded PCM frames per sample. <a href={dolby}>ETSI TS 102 366 V1.4.1, Annex F</a></dd></div>
        <div><dt>ec-3 / dec3</dt><dd>An E-AC-3 sample groups the syncframes needed to span six audio blocks for each substream. <code>dec3</code> includes data rate, independent substream count and per-substream coding information, including dependent-substream channel location when present. Each sample spans 1,536 PCM frames. <a href={dolby}>ETSI TS 102 366 V1.4.1, Annex F</a></dd></div>
        <div><dt>fLaC / dfLa</dt><dd>The FLAC mapping carries a FLAC frame per sample and stores FLAC metadata blocks in the version-0 <code>dfLa</code>, starting with <code>STREAMINFO</code>. Get decoded geometry from the mapping and stream metadata, and use the container tables for packet locations. <a href="https://github.com/xiph/flac/blob/78d85dd/doc/isoflac.txt">Xiph FLAC encapsulation, revision 78d85dd</a> · <a href="https://www.rfc-editor.org/rfc/rfc9639.html#section-10.3">RFC 9639 §10.3</a></dd></div>
        <div><dt>alac / alac</dt><dd>Apple’s MP4/M4A mapping puts a version-0 <code>alac</code> configuration box inside the <code>alac</code> entry. Its magic cookie begins with <code>ALACSpecificConfig</code>, including frame length, bit depth, channel count and rate. An optional layout atom follows within the cookie. Apple also documents a legacy cookie form. <a href="https://github.com/macosforge/alac/blob/master/ALACMagicCookieDescription.txt">Apple ALAC magic-cookie specification, 2011</a></dd></div>
      </dl>
      <p>Channel count alone gives no ordering guarantee. Check the applicable mapping for AAC channel configuration or PCE, the Opus mapping family and map, or AC-3 coding mode and LFE bits. An ISO audio entry can carry <code>chnl</code> to describe channel assignment. QuickTime defines an optional <code>chan</code> extension that uses Core Audio layout tags, a bitmap or channel descriptions. QuickTime sound sample description versions have their own field layouts. Choose the correct format before reading child atoms. <a href="https://mp4ra.org/registered-types/sample-entry-boxes">MP4RA channel layout registration</a> · <a href="https://developer.apple.com/documentation/quicktime-file-format/audio_channel_layout_atom">Apple QuickTime File Format, channel layout atom</a></p>
    </AudioSection>

    <Mp4SampleTableExplorer />

    <AudioSection id="local-mp4" title="Inspect a local MP4 or M4A audio track">
      <p>Select a local file, then choose an audio track and sample number. The box tree shows exact half-open file ranges for the headers the inspector visits. It descends through the track containers and supported audio sample entries, skips media payloads during the metadata scan, and reads a selected sample’s first 64 bytes on request. The clock and description fields are parsed. Sample offsets, media DTS and PTS, and edited movie intervals are derived from the flat tables. <a href={bmff}>ISO/IEC 14496-12:2026, clauses 4 and 8</a></p>
      <p>The scanner reads up to 768 KiB per operation and 4 MiB of metadata in total. It stops at 512 boxes, 16 tracks, or 10 nested levels below the root. Sample tables can hold up to 65,536 stored rows each. A common-size <code>stsz</code> count needs no array of sample sizes. Each file has a separate 4 KiB preview budget. Local bytes stay in the browser. The inspector flags fragmented samples, external references, protected entries, unfamiliar sample-entry layouts and unsupported sample group semantics beside the available results.</p>
      <Mp4LocalInspector />
      <p>In the independently probed 48 kHz AAC-LC fixture, <code>stco</code> puts the chunk at byte 819. Sample 1 takes 143 B, so sample 2 begins at byte 962 and takes 62 B, giving [962, 1024) B. Its media DTS is 1,024 ticks at 48,000 ticks/s. The rate-one edit starts at media tick 1,024, so the second sample begins presentation at movie tick 0. FFmpeg’s MOV demuxer reports the first packet at −1,024 and the second at 0 in the edited stream time base. <a href="https://github.com/FFmpeg/FFmpeg/blob/n9.1/libavformat/mov.c">FFmpeg n9.1 MOV demuxer</a></p>
      <details className="audio-exercise">
        <summary>Predict how much of the fifth AAC packet appears in the edited presentation</summary>
        <p>The fifth packet starts at media tick 4,096 and spans 1,024 media ticks. The edit presents 3,840 movie ticks starting at media tick 1,024. With both clocks at 48,000 ticks/s, the edit ends at media tick 4,864. The packet contributes 768 ticks, or 16 ms, to the edited presentation. Its stored bytes and media decode duration stay intact.</p>
      </details>
    </AudioSection>

    <AudioSection id="practice" title="Predict the byte range and presentation of sample 10,000">
      <p>The AAC example has 1,249 chunks of eight samples followed by chunks of four. Chunk 1,251 starts at byte 5,124,096. The first three samples of that chunk occupy 309 B, 326 B and 343 B. The fourth occupies 360 B. Predict its sample number, byte range, DTS and edited start in movie ticks. Every sample lasts 1,024 media ticks at 48,000 ticks/s, and the edit skips the first 1,024 media ticks. The movie runs at 1,000 ticks/s.</p>
      <details className="audio-exercise">
        <summary>Reveal the position, clocks and configuration</summary>
        <p>The first run contains 9,992 samples. Chunk 1,250 holds 9,993–9,996, so sample 10,000 is fourth in chunk 1,251 and uses description 2. Its preceding samples occupy 978 B, giving file bytes [5,125,074, 5,125,434). DTS and PTS are both 9,999 × 1,024 = 10,238,976 media ticks. The edited start is (10,238,976 − 1,024) / 48 = 639,872/3 movie ticks. Multiplying the fourth sample’s 360 B size by its index within the chunk would place the read past the actual start.</p>
      </details>
    </AudioSection>
  </>
}
