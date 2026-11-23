/** Models the RIFF/WAV anatomy layout with an odd-sized JUNK chunk and six silent PCM frames. */
export function makeWaveExample() {
  const bytes = new Uint8Array(80)
  const view = new DataView(bytes.buffer)
  const text = new TextEncoder()
  bytes.set(text.encode('RIFF'), 0)
  view.setUint32(4, 72, true)
  bytes.set(text.encode('WAVEfmt '), 8)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, 48_000, true)
  view.setUint32(28, 192_000, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  bytes.set(text.encode('JUNK'), 36)
  view.setUint32(40, 3, true)
  bytes.set([1, 2, 3], 44)
  bytes.set(text.encode('data'), 48)
  view.setUint32(52, 24, true)
  return bytes
}
