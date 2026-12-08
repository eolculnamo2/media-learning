export type SignalField = 'primaries' | 'transfer' | 'matrix' | 'range'

export type CodePoint = { code: number; ffmpeg: string; definedBy: string; meaning: string }

export type Standard = { name: string; era: string; role: string; defines: string }

export type Chromaticity = { name: string; tags: string; red: [number, number]; green: [number, number]; blue: [number, number]; white: string }

export const fieldLabels: Record<SignalField, string> = {
  primaries: 'Color primaries · color_primaries',
  transfer: 'Transfer characteristics · color_trc',
  matrix: 'Matrix coefficients · colorspace',
  range: 'Range · color_range',
}

export const codePoints: Record<SignalField, CodePoint[]> = {
  primaries: [
    { code: 1, ffmpeg: 'bt709', definedBy: 'ITU-R BT.709, IEC 61966-2-1 (sRGB)', meaning: 'HD and SDR web baseline. sRGB shares these primaries.' },
    { code: 2, ffmpeg: 'unknown', definedBy: 'H.273 “unspecified”', meaning: 'Not signaled. The player has to guess.' },
    { code: 4, ffmpeg: 'bt470m', definedBy: 'ITU-R BT.470 System M', meaning: '1953 NTSC primaries with illuminant C white. Rare outside archival material.' },
    { code: 5, ffmpeg: 'bt470bg', definedBy: 'ITU-R BT.470 System B/G, BT.601 625-line', meaning: 'PAL/SECAM standard definition.' },
    { code: 6, ffmpeg: 'smpte170m', definedBy: 'SMPTE 170M, BT.601 525-line', meaning: 'NTSC standard definition. Most “BT.601” SD content.' },
    { code: 7, ffmpeg: 'smpte240m', definedBy: 'SMPTE 240M', meaning: 'Interim 1035-line HDTV. Same primaries as SMPTE 170M.' },
    { code: 8, ffmpeg: 'film', definedBy: 'Generic film (illuminant C)', meaning: 'Color film negative. Rarely seen.' },
    { code: 9, ffmpeg: 'bt2020', definedBy: 'ITU-R BT.2020, BT.2100', meaning: 'UHD wide gamut. Used by HDR10, HLG and most HDR formats.' },
    { code: 10, ffmpeg: 'smpte428', definedBy: 'SMPTE ST 428-1', meaning: 'CIE XYZ, used for digital cinema distribution.' },
    { code: 11, ffmpeg: 'smpte431', definedBy: 'SMPTE RP 431-2', meaning: 'DCI-P3 with the greenish DCI white point.' },
    { code: 12, ffmpeg: 'smpte432', definedBy: 'SMPTE EG 432-1', meaning: 'P3-D65 (“Display P3”): P3 primaries with D65 white.' },
    { code: 22, ffmpeg: 'ebu3213', definedBy: 'EBU Tech 3213-E', meaning: 'Legacy EBU phosphor primaries.' },
  ],
  transfer: [
    { code: 1, ffmpeg: 'bt709', definedBy: 'ITU-R BT.709', meaning: 'SDR camera curve. In practice it is displayed with BT.1886 (gamma 2.4).' },
    { code: 2, ffmpeg: 'unknown', definedBy: 'H.273 “unspecified”', meaning: 'Not signaled. Usually treated as SDR.' },
    { code: 4, ffmpeg: 'bt470m', definedBy: 'ITU-R BT.470 System M', meaning: 'Plain gamma 2.2.' },
    { code: 5, ffmpeg: 'bt470bg', definedBy: 'ITU-R BT.470 System B/G', meaning: 'Plain gamma 2.8.' },
    { code: 6, ffmpeg: 'smpte170m', definedBy: 'SMPTE 170M, BT.601', meaning: 'Same curve as BT.709 under an SD name.' },
    { code: 7, ffmpeg: 'smpte240m', definedBy: 'SMPTE 240M', meaning: 'Interim HDTV curve, close to BT.709.' },
    { code: 8, ffmpeg: 'linear', definedBy: 'H.273', meaning: 'Linear light: values are proportional to light, with no gamma.' },
    { code: 11, ffmpeg: 'iec61966-2-4', definedBy: 'IEC 61966-2-4 (xvYCC)', meaning: 'Extended-gamut YCC. Uncommon.' },
    { code: 13, ffmpeg: 'iec61966-2-1', definedBy: 'IEC 61966-2-1 (sRGB)', meaning: 'sRGB curve. Typical for screen captures and images.' },
    { code: 14, ffmpeg: 'bt2020-10', definedBy: 'ITU-R BT.2020', meaning: 'Same curve as BT.709, signaled for 10-bit. This is SDR, not HDR.' },
    { code: 15, ffmpeg: 'bt2020-12', definedBy: 'ITU-R BT.2020', meaning: 'Same curve as BT.709, signaled for 12-bit. Also SDR.' },
    { code: 16, ffmpeg: 'smpte2084', definedBy: 'SMPTE ST 2084, BT.2100', meaning: 'PQ: absolute HDR up to 10,000 nits. Used by HDR10, HDR10+ and Dolby Vision.' },
    { code: 17, ffmpeg: 'smpte428', definedBy: 'SMPTE ST 428-1', meaning: 'Digital cinema XYZ curve.' },
    { code: 18, ffmpeg: 'arib-std-b67', definedBy: 'ARIB STD-B67, BT.2100', meaning: 'HLG: relative HDR designed for broadcast.' },
  ],
  matrix: [
    { code: 0, ffmpeg: 'gbr', definedBy: 'H.273 identity', meaning: 'Samples are R′G′B′ (stored G, B, R), not Y′CbCr.' },
    { code: 1, ffmpeg: 'bt709', definedBy: 'ITU-R BT.709', meaning: 'Kr 0.2126, Kb 0.0722. HD.' },
    { code: 2, ffmpeg: 'unknown', definedBy: 'H.273 “unspecified”', meaning: 'Not signaled. Players often guess from resolution.' },
    { code: 4, ffmpeg: 'fcc', definedBy: 'US FCC 73.682', meaning: 'Kr 0.30, Kb 0.11. Legacy NTSC.' },
    { code: 5, ffmpeg: 'bt470bg', definedBy: 'BT.601 625-line, BT.470 B/G', meaning: 'Kr 0.299, Kb 0.114. The BT.601 matrix.' },
    { code: 6, ffmpeg: 'smpte170m', definedBy: 'BT.601 525-line, SMPTE 170M', meaning: 'Numerically identical to code 5. Also BT.601.' },
    { code: 7, ffmpeg: 'smpte240m', definedBy: 'SMPTE 240M', meaning: 'Kr 0.212, Kb 0.087. Interim HDTV.' },
    { code: 8, ffmpeg: 'ycgco', definedBy: 'H.273', meaning: 'YCgCo: a cheap, integer-friendly alternative to Y′CbCr.' },
    { code: 9, ffmpeg: 'bt2020nc', definedBy: 'ITU-R BT.2020, BT.2100', meaning: 'Kr 0.2627, Kb 0.0593, non-constant luminance. The usual UHD/HDR matrix.' },
    { code: 10, ffmpeg: 'bt2020c', definedBy: 'ITU-R BT.2020', meaning: 'Constant-luminance variant. Rare in practice.' },
    { code: 14, ffmpeg: 'ictcp', definedBy: 'ITU-R BT.2100', meaning: 'ICtCp: an HDR-oriented alternative to Y′CbCr.' },
  ],
  range: [
    { code: 0, ffmpeg: 'tv / limited / mpeg', definedBy: 'H.273 video_full_range_flag = 0', meaning: '8-bit luma runs 16–235 and chroma 16–240. The default for broadcast and streaming.' },
    { code: 1, ffmpeg: 'pc / full / jpeg', definedBy: 'H.273 video_full_range_flag = 1', meaning: 'Every code from 0 to 255 is used. Common from JPEG/MJPEG, webcams and screen capture.' },
  ],
}

export const standards: Standard[] = [
  { name: 'ITU-R BT.470', era: '1970s–', role: 'Analog TV systems (M, B/G, …)', defines: 'Legacy primaries and gamma values for analog broadcast' },
  { name: 'ITU-R BT.601', era: '1982', role: 'Standard-definition digital video', defines: 'Sampling of 525/625-line video, the Kr 0.299 matrix, and 16–235 limited range' },
  { name: 'SMPTE 170M', era: '1994', role: 'NTSC SD in practice', defines: 'Primaries and transfer for 525-line SD' },
  { name: 'ITU-R BT.709', era: '1990', role: 'HDTV', defines: 'Primaries, camera transfer curve (OETF), and matrix: all three descriptors' },
  { name: 'IEC 61966-2-1 (sRGB)', era: '1999', role: 'Computer displays and the web', defines: 'BT.709 primaries with a different, roughly 2.2 piecewise curve' },
  { name: 'ITU-R BT.1886', era: '2011', role: 'SDR reference display', defines: 'Display curve (EOTF, gamma 2.4) for showing BT.709 signals' },
  { name: 'ITU-R BT.2020', era: '2012', role: 'UHD (4K/8K)', defines: 'Wide primaries, 10/12-bit, new matrix; its transfer curve is still SDR' },
  { name: 'SMPTE ST 2084', era: '2014', role: 'PQ HDR curve', defines: 'Absolute display luminance, 0–10,000 nits' },
  { name: 'ARIB STD-B67', era: '2015', role: 'HLG HDR curve', defines: 'Relative, broadcast-friendly HDR curve' },
  { name: 'ITU-R BT.2100', era: '2016', role: 'HDR television', defines: 'Combines BT.2020 primaries with PQ or HLG; adds ICtCp' },
  { name: 'SMPTE ST 2086', era: '2014', role: 'HDR static metadata', defines: 'Mastering-display primaries, white point, minimum and peak luminance' },
  { name: 'CTA-861.3', era: '2015', role: 'HDR content light levels', defines: 'MaxCLL and MaxFALL' },
  { name: 'ITU-T H.273', era: '2016', role: 'The code-point registry', defines: 'The numbers for primaries, transfer, matrix and range shared by H.264, HEVC, AV1, VP9 and MP4/MKV color boxes' },
]

export const chromaticities: Chromaticity[] = [
  { name: 'BT.709 / sRGB', tags: 'bt709', red: [0.64, 0.33], green: [0.3, 0.6], blue: [0.15, 0.06], white: 'D65' },
  { name: 'BT.601 525 / SMPTE 170M', tags: 'smpte170m, smpte240m', red: [0.63, 0.34], green: [0.31, 0.595], blue: [0.155, 0.07], white: 'D65' },
  { name: 'BT.601 625 / BT.470 B/G', tags: 'bt470bg', red: [0.64, 0.33], green: [0.29, 0.6], blue: [0.15, 0.06], white: 'D65' },
  { name: 'BT.470 System M', tags: 'bt470m', red: [0.67, 0.33], green: [0.21, 0.71], blue: [0.14, 0.08], white: 'C' },
  { name: 'DCI-P3', tags: 'smpte431', red: [0.68, 0.32], green: [0.265, 0.69], blue: [0.15, 0.06], white: 'DCI (0.314, 0.351)' },
  { name: 'Display P3', tags: 'smpte432', red: [0.68, 0.32], green: [0.265, 0.69], blue: [0.15, 0.06], white: 'D65' },
  { name: 'BT.2020 / BT.2100', tags: 'bt2020', red: [0.708, 0.292], green: [0.17, 0.797], blue: [0.131, 0.046], white: 'D65' },
]
