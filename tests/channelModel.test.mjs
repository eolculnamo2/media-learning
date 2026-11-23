import assert from 'node:assert/strict'
import test from 'node:test'
import { traceChannelCompatibility } from '../src/components/audio/channelCompatibility.ts'
import {
  assignChannel, channelPermutation, matrixPresets, midSide, mixChannelFrame,
  routeIsAudible, speakerLayouts, waveChannelMask, waveRolesFromMask,
} from '../src/components/audio/channelModel.ts'
import { pcmMemory } from '../src/components/audio/pcmMemory.ts'

function closeTo(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `Expected ${actual} ≈ ${expected}`)
}

test('WAVE mask bits distinguish two six-channel layouts and list speakers in ascending bit order', () => {
  assert.equal(waveChannelMask(speakerLayouts.waveBack51.order), 0x3f)
  assert.equal(waveChannelMask(speakerLayouts.waveSide51.order), 0x60f)
  assert.equal(waveChannelMask(speakerLayouts.opus71.order), 0x63f)
  assert.deepEqual(waveRolesFromMask(0x63f), ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'SL', 'SR'])
  assert.deepEqual(waveRolesFromMask(0x20400), ['SR', 'TBR'])
  assert.deepEqual(waveRolesFromMask(0), [])
  assert.throws(() => waveChannelMask(['FC', 'FC']), /repeat/)
  assert.throws(() => waveChannelMask(['M']), /position/)
  assert.throws(() => waveRolesFromMask(2 ** 31), /named speaker/)
})

test('a permutation reorders PCM without changing the channel identities or storage width', () => {
  const opus = speakerLayouts.opus51.order
  const wave = speakerLayouts.waveBack51.order
  assert.deepEqual(channelPermutation(wave, wave), [0, 1, 2, 3, 4, 5])
  const slots = channelPermutation(opus, wave)
  assert.deepEqual(slots, [0, 2, 1, 5, 3, 4])
  const taggedFrame = [101, 301, 201, 501, 601, 401]
  assert.deepEqual(slots.map((slot) => taggedFrame[slot]), [101, 201, 301, 401, 501, 601])
  assert.deepEqual(channelPermutation(speakerLayouts.opus71.order, speakerLayouts.wave71.order), [0, 2, 1, 7, 5, 6, 3, 4])
  assert.throws(() => channelPermutation(wave, speakerLayouts.waveSide51.order), /same distinct identities/)
  assert.throws(() => channelPermutation(['FL', 'FR'], ['FL', 'FL']), /same distinct identities/)
  assert.throws(() => channelPermutation(['FL'], []), /same distinct identities/)

  const config = {
    channels: 6, frames: 3n, backing: 'shared-buffer', alignmentBytes: 1n, baseByte: 0n,
    format: { kind: 'signed', storageBits: 16, validBits: 16 },
  }
  const packed = pcmMemory({ ...config, layout: 'packed' })
  const planar = pcmMemory({ ...config, layout: 'planar' })
  assert.equal(packed.address(1n, 1).startByte, 14n)
  assert.equal(packed.address(1n, 2).startByte, 16n)
  assert.equal(planar.address(1n, 2).startByte, 14n)
})

test('assignment swaps destinations and monitor mute takes precedence over solo', () => {
  const routes = [{ source: 'FL', destination: 'FL' }, { source: 'FR', destination: 'FR' }]
  assert.deepEqual(assignChannel(routes, 'FL', 'FL'), routes)
  assert.deepEqual(assignChannel(routes, 'FL', 'FR'), [{ source: 'FL', destination: 'FR' }, { source: 'FR', destination: 'FL' }])
  assert.equal(routeIsAudible('FR', [], 'FL'), false)
  assert.equal(routeIsAudible('FL', [], 'FL'), true)
  assert.equal(routeIsAudible('FL', ['FL'], 'FL'), false)
  assert.equal(routeIsAudible('FR', ['FL'], null), true)
  assert.throws(() => assignChannel(routes, 'FC', 'FL'), /Unknown channel assignment/)
})

test('identity mixes preserve samples and equal opposite polarities cancel in mono', () => {
  assert.deepEqual(mixChannelFrame([0.25, -0.5], [[1, 0], [0, 1]]).map(({ raw }) => raw), [0.25, -0.5])
  assert.deepEqual(mixChannelFrame([0.25, -0.5], [[0, 1], [1, 0]]).map(({ raw }) => raw), [-0.5, 0.25])
  const [mono] = mixChannelFrame([0.75, -0.75], matrixPresets.stereoMono.matrix)
  assert.deepEqual(mono.products, [0.375, -0.375])
  assert.equal(mono.raw, 0)
  assert.equal(mono.headroomDb, Infinity)
  assert.deepEqual(midSide(0.75, -0.75), { mid: 0, side: 0.75 })
  const { mid, side } = midSide(0.5, -0.375)
  assert.equal(mid + side, 0.5)
  assert.equal(mid - side, -0.375)
})

test('surround products include the configured weights and distinguish raw full-scale peaks from clipping', () => {
  const [left, right] = mixChannelFrame([0.25, -0.25, 0.5, 1, 0.25, -0.125], matrixPresets.surround51.matrix, 0.5)
  closeTo(left.products[2], 0.5 / Math.sqrt(2))
  assert.equal(left.products[3], 0)
  closeTo(left.raw, (0.25 + 0.75 / Math.sqrt(2)) / 2)
  closeTo(right.raw, (-0.25 + 0.375 / Math.sqrt(2)) / 2)
  closeTo(left.peakBound, (1 + Math.sqrt(2)) / 2)

  const [surround71] = mixChannelFrame([1, 0, 0, 1, 0.8, 0, -0.4, 0], matrixPresets.surround71.matrix)
  assert.equal(surround71.products[4], 0.4)
  assert.equal(surround71.products[6], -0.2)
  closeTo(surround71.raw, 1.2)
  assert.equal(surround71.limited, 1)
  assert.equal(surround71.clips, true)
  const [negative, exactlyFullScale, silence] = mixChannelFrame([1], [[-2], [1], [0]])
  assert.equal(negative.limited, -1)
  assert.equal(negative.clips, true)
  closeTo(negative.headroomDb, -6.020599913279624)
  assert.equal(exactlyFullScale.clips, false)
  assert.equal(silence.worstCaseHeadroomDb, Infinity)
  assert.equal(mixChannelFrame([1], [[2]], 0)[0].clips, false)
})

test('mix rejects non-finite, out-of-scale and ragged input', () => {
  assert.throws(() => mixChannelFrame([], [[]]))
  assert.throws(() => mixChannelFrame([1], []))
  assert.throws(() => mixChannelFrame([1, 0], [[1]]), /one coefficient per input/)
  assert.throws(() => mixChannelFrame([NaN], [[1]]), /within ±1/)
  assert.throws(() => mixChannelFrame([1.1], [[1]]), /within ±1/)
  assert.throws(() => mixChannelFrame([1], [[Infinity]]), /finite/)
  assert.throws(() => mixChannelFrame([1], [[1]], -1), /nonnegative/)
  assert.throws(() => mixChannelFrame([1], [[2]], Number.MAX_VALUE), /finite/)
})

test('modeled playback separates decoding from preservation, downmix, rendering and rejection', () => {
  const trace = (asset, endpoint, fault = 'healthy') => traceChannelCompatibility(asset, endpoint, fault)
  assert.equal(trace('aac', 'surround').at(-1).status, 'Preserve')
  assert.equal(trace('aac', 'surround', 'os').at(-1).status, 'Downmix')
  assert.equal(trace('opus', 'headphones').at(-1).status, 'Render')
  assert.match(trace('opus', 'stereo').at(-1).detail, /drops LFE/)
  assert.equal(trace('ambisonic', 'surround').at(-1).status, 'Render')
  assert.equal(trace('ambisonic', 'headphones').at(-1).status, 'Render')
  const ambisonicStereo = trace('ambisonic', 'unmapped')
  assert.match(ambisonicStereo[2].detail, /4 ordered sound-field components/)
  assert.equal(ambisonicStereo.at(-1).status, 'Stop')
  for (const fault of ['syntax', 'container', 'decoder', 'browser', 'device']) {
    const steps = trace('aac', 'surround', fault)
    const index = steps.findIndex(({ status }) => status === 'Stop')
    assert.equal(steps[index].stage, fault)
    assert.ok(steps.slice(0, index).every(({ status }) => status === 'Pass'))
    assert.ok(steps.slice(index + 1).every(({ status }) => status === 'Blocked'))
  }
  assert.throws(() => trace('toString', 'stereo'), /Unknown/)
  assert.throws(() => trace('aac', 'toString'), /Unknown/)
})
