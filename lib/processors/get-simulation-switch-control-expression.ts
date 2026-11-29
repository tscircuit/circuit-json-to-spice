import type { SimulationSwitch } from "circuit-json"
import { formatNumberForSpice } from "./helpers"

export const getSimulationSwitchControlExpression = (
  simulationSwitch?: SimulationSwitch,
): string => {
  const highVoltage = 5
  const lowVoltage = 0
  const riseTime = "1n"
  const fallTime = "1n"

  if (!simulationSwitch) {
    return `DC ${lowVoltage}`
  }

  const startsClosed = simulationSwitch.starts_closed ?? false
  const switchingFrequency = simulationSwitch.switching_frequency

  if (switchingFrequency && switchingFrequency > 0) {
    const closesAt = simulationSwitch.closes_at ?? 0
    const opensAt = simulationSwitch.opens_at
    const [initialVoltage, pulsedVoltage] = startsClosed
      ? [highVoltage, lowVoltage]
      : [lowVoltage, highVoltage]
    const period = 1 / switchingFrequency
    const widthFromOpenClose =
      opensAt && opensAt > closesAt ? Math.min(opensAt - closesAt, period) : 0
    const pulseWidth =
      widthFromOpenClose > 0 ? widthFromOpenClose : Math.max(period / 2, 1e-9)

    return `PULSE(${formatNumberForSpice(initialVoltage)} ${formatNumberForSpice(pulsedVoltage)} ${formatNumberForSpice(closesAt)} ${riseTime} ${fallTime} ${formatNumberForSpice(pulseWidth)} ${formatNumberForSpice(period)})`
  }

  const scheduledTransitions: Array<{ at: number; closed: boolean }> = []
  if (
    simulationSwitch.closes_at !== undefined &&
    simulationSwitch.closes_at >= 0
  ) {
    scheduledTransitions.push({
      at: simulationSwitch.closes_at,
      closed: true,
    })
  }
  if (
    simulationSwitch.opens_at !== undefined &&
    simulationSwitch.opens_at >= 0
  ) {
    scheduledTransitions.push({
      at: simulationSwitch.opens_at,
      closed: false,
    })
  }
  scheduledTransitions.sort((left, right) => left.at - right.at)

  let currentClosed = startsClosed
  for (const transition of scheduledTransitions) {
    if (transition.at === 0) {
      currentClosed = transition.closed
    }
  }

  const activeTransitions: Array<{ at: number; closed: boolean }> = []
  let stateTracker = currentClosed
  for (const transition of scheduledTransitions) {
    if (transition.at > 0 && transition.closed !== stateTracker) {
      activeTransitions.push(transition)
      stateTracker = transition.closed
    }
  }

  if (activeTransitions.length === 0) {
    return `DC ${currentClosed ? highVoltage : lowVoltage}`
  }

  const initialControlVoltage = currentClosed ? highVoltage : lowVoltage
  const pwlPairs: string[] = [`0 ${initialControlVoltage}`]
  let previousControlVoltage = initialControlVoltage

  for (const [index, transition] of activeTransitions.entries()) {
    const nextTransition = activeTransitions[index + 1]
    const baseStep = Math.max(1e-9, transition.at * 1e-6)
    const clampedStep = nextTransition
      ? Math.min(baseStep, (nextTransition.at - transition.at) / 2)
      : baseStep
    const edgeStart = Number(transition.at.toPrecision(12)).toString()
    const edgeEnd = Number(
      (transition.at + clampedStep).toPrecision(12),
    ).toString()
    const nextControlVoltage = transition.closed ? highVoltage : lowVoltage
    pwlPairs.push(
      `${edgeStart} ${previousControlVoltage}`,
      `${edgeEnd} ${nextControlVoltage}`,
    )
    previousControlVoltage = nextControlVoltage
  }

  return `PWL(${pwlPairs.join(" ")})`
}
