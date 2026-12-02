import type { SourceSimplePotentiometer } from "circuit-json"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import { ResistorCommand, VoltageSourceCommand } from "lib/spice-commands"
import { formatResistance } from "./helpers"

export function processTiedWiperPotentiometer({
  component,
  nodes,
}: {
  component: SourceSimplePotentiometer & { sim_wiper_position?: number }
  nodes: string[]
}): SpiceComponent | null {
  const [endA, wiper, endB] = nodes
  if (nodes.length !== 3 || endA === endB || (wiper !== endA && wiper !== endB))
    return null

  // Position is measured from pin 1. The wiper bypasses one track segment.
  const setting = component.sim_wiper_position ?? 0.5
  const position = Number.isFinite(setting)
    ? Math.max(0, Math.min(1, setting))
    : 0.5
  const resistance =
    component.max_resistance * (wiper === endB ? position : 1 - position)
  const terminals = {
    name: component.name,
    positiveNode: endA,
    negativeNode: endB,
  }
  // A zero-volt source models the closed contact without a tiny resistance
  // that can destroy the precision of a high-impedance feedback divider.
  const command =
    resistance === 0
      ? new VoltageSourceCommand({ ...terminals, value: "DC 0" })
      : new ResistorCommand({
          ...terminals,
          value: formatResistance(resistance),
        })
  return new SpiceComponent(component.name, command, [endA, endB])
}
