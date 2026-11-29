import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import { MOSFETCommand } from "lib/spice-commands"
import type { SourcePort, SourceSimpleMosfet } from "circuit-json"
import { resolveMosfetPorts } from "./resolve-mosfet-ports"

export const processSimpleMosfet = ({
  netlist,
  component,
  componentPorts,
  nodeMap,
}: {
  netlist: SpiceNetlist
  component: SourceSimpleMosfet
  componentPorts: SourcePort[]
  nodeMap: Map<string, string>
}): SpiceComponent | null => {
  if ("name" in component) {
    const { drainPort, gatePort, sourcePort, substratePort } =
      resolveMosfetPorts(componentPorts)

    const drainNode = nodeMap.get(drainPort?.source_port_id ?? "") || "0"
    const gateNode = nodeMap.get(gatePort?.source_port_id ?? "") || "0"
    const sourceNode = nodeMap.get(sourcePort?.source_port_id ?? "") || "0"

    // For 3-pin MOSFETs without an explicit substrate/body/bulk port, connect
    // substrate to source.
    const substrateNode = substratePort
      ? nodeMap.get(substratePort.source_port_id) || sourceNode
      : sourceNode

    const channel_type = component.channel_type ?? "n"
    const mosfet_mode = component.mosfet_mode ?? "enhancement"

    const modelType = `${channel_type.toUpperCase()}MOS`
    const modelName = `${modelType}_${mosfet_mode.toUpperCase()}`

    if (!netlist.models.has(modelName)) {
      if (mosfet_mode === "enhancement") {
        const vto = channel_type === "p" ? -1 : 1
        netlist.models.set(
          modelName,
          `.MODEL ${modelName} ${modelType} (VTO=${vto} KP=0.1)`,
        )
      } else {
        netlist.models.set(
          modelName,
          `.MODEL ${modelName} ${modelType} (KP=0.1)`,
        )
      }
    }

    const mosfetCmd = new MOSFETCommand({
      name: component.name as string,
      drain: drainNode,
      gate: gateNode,
      source: sourceNode,
      substrate: substrateNode,
      model: modelName,
    })

    const mosfetNodes = substratePort
      ? [drainNode, gateNode, sourceNode, substrateNode]
      : [drainNode, gateNode, sourceNode]

    return new SpiceComponent(component.name as string, mosfetCmd, mosfetNodes)
  }
  return null
}
