import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import {
  VoltageControlledSwitchCommand,
  VoltageSourceCommand,
} from "lib/spice-commands"
import type {
  SimulationSwitch,
  SourcePort,
  SourceSimpleSwitch,
} from "circuit-json"
import {
  buildSimulationSwitchControlValue,
  sanitizeIdentifier,
} from "./helpers"

// A four-leg SPST can expose two pins per contact. Only explicit, complete
// internal pairs identify the two contacts, even if external wiring shorts them.
const getSecondContactIndex = (
  component: SourceSimpleSwitch,
  componentPorts: SourcePort[],
) => {
  const groups = component.internally_connected_source_port_ids
  if (
    !component.are_pins_interchangeable ||
    componentPorts.length !== 4 ||
    groups?.length !== 2 ||
    groups.some((group) => group.length !== 2)
  )
    return 1

  const portIds = componentPorts.map((port) => port.source_port_id)
  const groupedIds = groups.flat()
  if (
    new Set(portIds).size !== 4 ||
    !portIds.every((id) => groupedIds.includes(id))
  )
    return 1

  const firstContact = groups[0].includes(portIds[0]) ? groups[0] : groups[1]
  return portIds.findIndex((id) => !firstContact.includes(id))
}

export const processSimpleSwitch = ({
  netlist,
  component,
  componentPorts,
  nodes,
  simulationSwitchMap,
}: {
  netlist: SpiceNetlist
  component: SourceSimpleSwitch
  componentPorts: SourcePort[]
  nodes: string[]
  simulationSwitchMap: Map<string, SimulationSwitch>
}): SpiceComponent | null => {
  const sanitizedBase = sanitizeIdentifier(
    component.name ?? component.source_component_id,
    "SW",
  )
  const positiveNode = nodes[0] || "0"
  const negativeNode =
    nodes[getSecondContactIndex(component, componentPorts)] || "0"
  const controlNode = `NCTRL_${sanitizedBase}`
  const modelName = `SW_${sanitizedBase}`

  const associatedSimulationSwitch = simulationSwitchMap.get(
    component.source_component_id,
  )

  const controlValue = buildSimulationSwitchControlValue(
    associatedSimulationSwitch,
  )

  const switchCmd = new VoltageControlledSwitchCommand({
    name: sanitizedBase,
    positiveNode,
    negativeNode,
    positiveControl: controlNode,
    negativeControl: "0",
    model: modelName,
  })

  if (!netlist.models.has(modelName)) {
    netlist.models.set(
      modelName,
      `.MODEL ${modelName} SW(Ron=0.1 Roff=1e9 Vt=2.5 Vh=0.1)`,
    )
  }

  const controlSourceName = `CTRL_${sanitizedBase}`
  const controlSourceCmd = new VoltageSourceCommand({
    name: controlSourceName,
    positiveNode: controlNode,
    negativeNode: "0",
    value: controlValue,
  })

  const controlComponent = new SpiceComponent(
    controlSourceName,
    controlSourceCmd,
    [controlNode, "0"],
  )

  netlist.addComponent(controlComponent)

  return new SpiceComponent(sanitizedBase, switchCmd, [
    positiveNode,
    negativeNode,
    controlNode,
    "0",
  ])
}
