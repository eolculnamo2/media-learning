export const aacAscExamples = [
  { id: 'lc', label: 'AAC-LC · FFmpeg MP4', hex: '11 90 56 E5 00', detail: 'Observed in FFmpeg n9.1 MP4 extradata. LC, 48 kHz stereo, with a sync extension that declares SBR absent.' },
  { id: 'he', label: 'HE-AAC v1 · RFC 6416', hex: '2B 11 88 00', detail: 'The 25 ASC bits from RFC 6416 §7.4.1.5, packed MSB first with seven trailing zero bits.' },
  { id: 'he2', label: 'HE-AAC v2 · RFC 6416', hex: 'EB 09 88 00', detail: 'The 25 ASC bits from RFC 6416 §7.4.1.7, packed MSB first with seven trailing zero bits.' },
  { id: 'short', label: 'AAC-LC · 960-sample example', hex: '11 94', detail: 'Constructed field example. LC at 48 kHz with frameLengthFlag set.' },
  { id: 'explicit', label: 'AAC-LC · explicit 48 kHz', hex: '17 80 5D C0 10', detail: 'Constructed field example. Frequency escape followed by a 24-bit rate of 48000 Hz.' },
  { id: 'ld', label: 'ER AAC-LD · 480-sample example', hex: 'B9 94 00', detail: 'Constructed field example. ER AAC-LD with frameLengthFlag set and epConfig 0.' },
  { id: 'eld', label: 'ER AAC-ELD · escaped type prefix', hex: 'F8 E6 50', detail: 'Constructed prefix. The escape value 7 yields AOT 39. The inspector stops after the ELD frame length flag.' },
]

export const aacAdtsExamples = [
  { id: 'lc', label: 'AAC-LC · FFmpeg ADTS', hex: 'FF F1 4C 80 14 5F FC', detail: 'First seven bytes of the FFmpeg n9.1 ADTS fixture. The declared 162-byte frame contains one raw data block.' },
  { id: 'crc', label: 'One block · CRC present', hex: 'FF F0 4C 80 14 9F FC 12 34', detail: 'Constructed header. The 16-bit frame CRC follows the base header. The example value is illustrative.' },
  { id: 'multicrc', label: 'Two blocks · CRC present', hex: 'FF F0 4C 80 02 7F FD 00 04 12 34', detail: 'Constructed header. One 16-bit block position precedes the header CRC. Each raw block is followed by its own CRC.' },
]
