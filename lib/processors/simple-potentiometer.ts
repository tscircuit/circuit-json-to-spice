import type { SourcePort, SourceSimplePotentiometer } from "circuit-json"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import { ResistorCommand } from "lib/spice-commands"
import type { SourcePortOrNetIdToSpiceNodeNameMap } from "lib/spice-node-map"
import { formatResistance } from "./helpers"

// A small contact resistance avoids redundant ideal voltage sources in parallel.
// 0.1 mΩ also keeps the conductance matrix well conditioned for kΩ dividers.
const CLOSED_CONTACT_OHMS = 0.0001

function getPinNumber(port: SourcePort) {
  if (port.pin_number !== undefined) return port.pin_number
  for (const label of [port.name, ...(port.port_hints ?? [])]) {
    if (label.toLowerCase() === "wiper") return 2
    const pin = /^(?:pin)?([123])$/i.exec(label)
    if (pin) return Number(pin[1])
  }
}

export function processSimplePotentiometer({
  netlist,
  component,
  componentPorts,
  nodeMap,
}: {
  netlist: SpiceNetlist
  component: SourceSimplePotentiometer
  componentPorts: SourcePort[]
  nodeMap: SourcePortOrNetIdToSpiceNodeNameMap
}): SpiceComponent | null {
  const nodesByPin = new Map(
    componentPorts.map((port) => [
      getPinNumber(port),
      nodeMap.get(port.source_port_id),
    ]),
  )
  const endA = nodesByPin.get(1)
  const wiper = nodesByPin.get(2)
  const endB = nodesByPin.get(3)
  if (componentPorts.length !== 3 || !endA || !wiper || !endB) {
    netlist.metadataComments.push(
      `* Skipped potentiometer ${component.name}: expected three identifiable pins (1, 2/wiper, 3).`,
    )
    return null
  }
  if (wiper !== endA && wiper !== endB) {
    netlist.metadataComments.push(
      `* Skipped potentiometer ${component.name}: this model requires the wiper to be wired to an end pin.`,
    )
    return null
  }
  if (endA === endB) return null // All three pins are already on the same net.

  // Older circuit-json versions do not declare the optional position field.
  const setting =
    "sim_wiper_position" in component ? component.sim_wiper_position : undefined
  const position =
    typeof setting === "number" && Number.isFinite(setting)
      ? Math.max(0, Math.min(1, setting))
      : 0.5
  const resistance =
    component.max_resistance * (wiper === endB ? position : 1 - position)
  const resistor = new ResistorCommand({
    name: component.name,
    positiveNode: endA,
    negativeNode: endB,
    value: formatResistance(
      resistance === 0 ? CLOSED_CONTACT_OHMS : resistance,
    ),
  })
  return new SpiceComponent(component.name, resistor, [endA, endB])
}
