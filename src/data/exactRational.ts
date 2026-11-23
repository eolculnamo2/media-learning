/** A ratio of integers with a positive denominator. The constructor reduces the fraction. */
export interface Rational {
  readonly numerator: bigint
  readonly denominator: bigint
}

export const roundingPolicies = {
  'toward-zero': 'Toward zero',
  'away-from-zero': 'Away from zero',
  floor: 'Toward −∞ (floor)',
  ceil: 'Toward +∞ (ceiling)',
  'nearest-away': 'Nearest, ties away from zero',
  'nearest-even': 'Nearest, ties to even',
} as const

export type RoundingPolicy = keyof typeof roundingPolicies

const abs = (value: bigint) => value < 0n ? -value : value

export function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new RangeError('Denominator must be nonzero')
  let a = abs(numerator)
  let b = abs(denominator)
  while (b !== 0n) [a, b] = [b, a % b]
  const divisor = denominator < 0n ? -a : a
  return { numerator: numerator / divisor, denominator: denominator / divisor }
}

export function parseRational(text: string): Rational {
  const trimmed = text.trim()
  const fraction = /^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(trimmed)
  if (fraction) return rational(BigInt(fraction[1]), BigInt(fraction[2]))
  const decimal = /^([+-]?)(\d*)(?:\.(\d+))?$/.exec(trimmed)
  if (!decimal || !(decimal[2] || decimal[3])) throw new RangeError('Enter an integer, decimal, or fraction')
  const digits = decimal[3] ?? ''
  return rational(BigInt(decimal[1] + decimal[2] + digits), 10n ** BigInt(digits.length))
}

export function addRational(a: Rational, b: Rational): Rational {
  return rational(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator)
}

export function subtractRational(a: Rational, b: Rational): Rational {
  return rational(a.numerator * b.denominator - b.numerator * a.denominator, a.denominator * b.denominator)
}

export function multiplyRational(a: Rational, b: Rational): Rational {
  return rational(a.numerator * b.numerator, a.denominator * b.denominator)
}

export function divideRational(a: Rational, b: Rational): Rational {
  if (b.denominator <= 0n) throw new RangeError('Divisor must have a positive denominator')
  return rational(a.numerator * b.denominator, a.denominator * b.numerator)
}

export function roundRational(value: Rational, policy: RoundingPolicy): bigint {
  const { numerator, denominator } = value
  if (denominator <= 0n) throw new RangeError('Rounding requires a positive denominator')
  const quotient = numerator / denominator
  const remainder = numerator % denominator
  const step = numerator < 0n ? -1n : 1n
  switch (policy) {
    case 'toward-zero': return quotient
    case 'away-from-zero': return remainder === 0n ? quotient : quotient + step
    case 'floor': return remainder < 0n ? quotient - 1n : quotient
    case 'ceil': return remainder > 0n ? quotient + 1n : quotient
    case 'nearest-away':
    case 'nearest-even': {
      const doubled = 2n * abs(remainder)
      const roundTie = policy === 'nearest-away' || quotient % 2n !== 0n
      return doubled > denominator || (doubled === denominator && roundTie) ? quotient + step : quotient
    }
    default: throw new RangeError('Unknown rounding policy')
  }
}

/** Decimal strings preserve exact integers when transported through JSON. */
export function serializeRational(value: Rational) {
  return { numerator: value.numerator.toString(), denominator: value.denominator.toString() }
}

export function formatFraction(value: Rational) {
  const { numerator, denominator } = serializeRational(value)
  return denominator === '1' ? numerator : `${numerator}/${denominator}`
}

/** Display only. Round decimal places to nearest with ties away from zero. */
export function formatDecimal(value: Rational, places = 12) {
  if (!Number.isInteger(places) || places < 0 || places > 100) throw new RangeError('Use 0 to 100 decimal places')
  const scale = 10n ** BigInt(places)
  const rounded = abs(roundRational({ numerator: value.numerator * scale, denominator: value.denominator }, 'nearest-away'))
  const fraction = (rounded % scale).toString().padStart(places, '0').replace(/0+$/, '')
  const sign = value.numerator < 0n ? '−' : ''
  return `${sign}${rounded / scale}${fraction ? `.${fraction}` : ''}`
}

/** A positive rational number of seconds per tick. */
export type TimeBase = Rational

export function timeBase(numerator: bigint, denominator: bigint): TimeBase {
  if (numerator <= 0n || denominator <= 0n) throw new RangeError('Time-base terms must be positive')
  return rational(numerator, denominator)
}

export function ticksToSeconds(ticks: bigint, base: TimeBase): Rational {
  return multiplyRational(rational(ticks), timeBase(base.numerator, base.denominator))
}

export function secondsToTicks(seconds: Rational, base: TimeBase, policy: RoundingPolicy) {
  const validBase = timeBase(base.numerator, base.denominator)
  const exactTicks = divideRational(seconds, validBase)
  const ticks = roundRational(exactTicks, policy)
  const errorTicks = subtractRational(rational(ticks), exactTicks)
  return { exactTicks, ticks, errorTicks, errorSeconds: multiplyRational(errorTicks, validBase) }
}

/** Error is the rounded destination instant minus the original instant. */
export function rescaleTicks(ticks: bigint, source: TimeBase, destination: TimeBase, policy: RoundingPolicy) {
  return secondsToTicks(ticksToSeconds(ticks, source), destination, policy)
}
