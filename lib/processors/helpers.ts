import type { SimulationSwitch } from "circuit-json"

export function formatResistance(resistance: number): string {
  if (resistance >= 1e6) return `${resistance / 1e6}MEG`
  if (resistance >= 1e3) return `${resistance / 1e3}K`
  return resistance.toString()
}

export function formatCapacitance(capacitance: number): string {
  if (capacitance >= 1e-3) return `${capacitance * 1e3}M`
  if (capacitance >= 1e-6) return `${capacitance * 1e6}U`
  if (capacitance >= 1e-9) return `${capacitance * 1e9}N`
  if (capacitance >= 1e-12) return `${capacitance * 1e12}P`
  return capacitance.toString()
}

export function formatInductance(inductance: number): string {
  if (inductance >= 1) return inductance.toString()
  if (inductance >= 1e-3) return `${inductance * 1e3}m`
  if (inductance >= 1e-6) return `${inductance * 1e6}u`
  if (inductance >= 1e-9) return `${inductance * 1e9}n`
  if (inductance >= 1e-12) return `${inductance * 1e12}p`
  return inductance.toString()
}

export function sanitizeIdentifier(value: string | undefined, prefix: string) {
  if (!value) return prefix
  const sanitized = value.replace(/[^A-Za-z0-9_]/g, "_")
  if (!sanitized) return prefix
  if (/^[0-9]/.test(sanitized)) {
    return `${prefix}_${sanitized}`
  }
  return sanitized
}

function formatPwlTimeForSpice(value: number) {
  if (!Number.isFinite(value)) return `${value}`
  if (value === 0) return "0"
  return Number(value.toPrecision(12)).toString()
}

export function buildSimulationSwitchControlValue(
  simulationSwitch: SimulationSwitch | undefined,
) {
  const highVoltage = 5
  const lowVoltage = 0
  const riseTime = "1n"
  const fallTime = "1n"

  if (!simulationSwitch) {
    return `DC ${lowVoltage}`
  }

  const startsClosed = simulationSwitch.starts_closed ?? false
  const closesAtSec =
    simulationSwitch.closes_at !== undefined
      ? simulationSwitch.closes_at / 1000
      : undefined
  const opensAtSec =
    simulationSwitch.opens_at !== undefined
      ? simulationSwitch.opens_at / 1000
      : undefined
  const switchingFrequency = simulationSwitch.switching_frequency

  if (switchingFrequency && switchingFrequency > 0) {
    const [initialVoltage, pulsedVoltage] = startsClosed
      ? [highVoltage, lowVoltage]
      : [lowVoltage, highVoltage]
    const period = 1 / switchingFrequency
    const delaySec = Math.max((startsClosed ? opensAtSec : closesAtSec) ?? 0, 0)
    const endSec = startsClosed ? closesAtSec : opensAtSec
    const widthFromOpenClose =
      endSec !== undefined && endSec > delaySec
        ? Math.min(endSec - delaySec, period)
        : 0
    const pulseWidth =
      widthFromOpenClose > 0 ? widthFromOpenClose : Math.max(period / 2, 1e-9)

    return `PULSE(${formatNumberForSpice(initialVoltage)} ${formatNumberForSpice(pulsedVoltage)} ${formatNumberForSpice(delaySec)} ${riseTime} ${fallTime} ${formatNumberForSpice(pulseWidth)} ${formatNumberForSpice(period)})`
  }

  let currentVoltage = startsClosed ? highVoltage : lowVoltage
  const rawEvents: Array<{ time: number; voltage: number }> = []
  if (closesAtSec !== undefined) {
    rawEvents.push({ time: closesAtSec, voltage: highVoltage })
  }
  if (opensAtSec !== undefined) {
    rawEvents.push({ time: opensAtSec, voltage: lowVoltage })
  }
  rawEvents.sort((a, b) => a.time - b.time)

  for (const event of rawEvents) {
    if (event.time <= 0) {
      currentVoltage = event.voltage
    }
  }

  const futureEvents = rawEvents.filter((event) => event.time > 0)
  const points: Array<{ time: number; voltage: number }> = [
    { time: 0, voltage: currentVoltage },
  ]

  for (let i = 0; i < futureEvents.length; i++) {
    const event = futureEvents[i]!
    if (event.voltage === currentVoltage) continue
    const lastPoint = points[points.length - 1]!
    if (event.time <= lastPoint.time) continue

    const nextEvent = futureEvents
      .slice(i + 1)
      .find((next) => next.time > event.time && next.voltage !== event.voltage)
    const defaultEdge = Math.max(1e-9, event.time * 1e-6)
    const edgeDuration = nextEvent
      ? Math.min(defaultEdge, (nextEvent.time - event.time) / 4)
      : defaultEdge
    const transitionEnd = event.time + edgeDuration

    points.push({ time: event.time, voltage: currentVoltage })
    points.push({ time: transitionEnd, voltage: event.voltage })
    currentVoltage = event.voltage
  }

  if (points.length === 1) {
    return `DC ${currentVoltage}`
  }

  const pwlPairs = points
    .map(
      (point) =>
        `${formatPwlTimeForSpice(point.time)} ${formatNumberForSpice(point.voltage)}`,
    )
    .join(" ")

  return `PWL(${pwlPairs})`
}

export function formatNumberForSpice(value: number) {
  if (!Number.isFinite(value)) return `${value}`
  if (value === 0) return "0"

  const absValue = Math.abs(value)

  if (absValue >= 1e3 || absValue <= 1e-3) {
    return Number(value.toExponential(6)).toString()
  }

  return Number(value.toPrecision(6)).toString()
}

export function formatSecondsForSpice(value: number) {
  if (!Number.isFinite(value)) return `${value}`
  if (value === 0) return "0"

  const units = [
    ["T", 1e12],
    ["G", 1e9],
    ["MEG", 1e6],
    ["k", 1e3],
    ["m", 1e-3],
    ["u", 1e-6],
    ["n", 1e-9],
    ["p", 1e-12],
  ] as const

  for (const [suffix, multiplier] of units) {
    const scaled = value / multiplier
    if (Math.abs(scaled) >= 0.999999 && Math.abs(scaled) < 999.999999) {
      const rounded = Number(scaled.toPrecision(6))
      if (Math.abs(rounded * multiplier - value) <= Math.abs(value) * 1e-9) {
        return `${rounded}${suffix}`
      }
    }
  }

  return formatNumberForSpice(value)
}
