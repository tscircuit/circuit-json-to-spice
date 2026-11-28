import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import { BJTCommand } from "lib/spice-commands"
import type { SourcePort, SourceSimpleTransistor } from "circuit-json"

const COLLECTOR_TOKENS = new Set(["collector", "c"])
const BASE_TOKENS = new Set(["base", "b"])
const EMITTER_TOKENS = new Set(["emitter", "e"])

export const processSimpleTransistor = ({
  netlist,
  component,
  componentPorts,
  nodeMap,
}: {
  netlist: SpiceNetlist
  component: SourceSimpleTransistor
  componentPorts: SourcePort[]
  nodeMap: Map<string, string>
}): SpiceComponent | null => {
  if ("name" in component) {
    const matchedCollectorPort = componentPorts.find(
      (p) =>
        Boolean(p.name && COLLECTOR_TOKENS.has(p.name.trim().toLowerCase())) ||
        Boolean(
          p.port_hints?.some((hint) =>
            COLLECTOR_TOKENS.has(hint.trim().toLowerCase()),
          ),
        ),
    )
    const matchedBasePort = componentPorts.find(
      (p) =>
        p !== matchedCollectorPort &&
        (Boolean(p.name && BASE_TOKENS.has(p.name.trim().toLowerCase())) ||
          Boolean(
            p.port_hints?.some((hint) =>
              BASE_TOKENS.has(hint.trim().toLowerCase()),
            ),
          )),
    )
    const matchedEmitterPort = componentPorts.find(
      (p) =>
        p !== matchedCollectorPort &&
        p !== matchedBasePort &&
        (Boolean(p.name && EMITTER_TOKENS.has(p.name.trim().toLowerCase())) ||
          Boolean(
            p.port_hints?.some((hint) =>
              EMITTER_TOKENS.has(hint.trim().toLowerCase()),
            ),
          )),
    )

    const collectorPort =
      matchedCollectorPort ??
      componentPorts.find(
        (p) => p !== matchedBasePort && p !== matchedEmitterPort,
      )
    const basePort =
      matchedBasePort ??
      componentPorts.find(
        (p) => p !== collectorPort && p !== matchedEmitterPort,
      )
    const emitterPort =
      matchedEmitterPort ??
      componentPorts.find((p) => p !== collectorPort && p !== basePort)

    if (!collectorPort || !basePort || !emitterPort) {
      throw new Error(
        `Transistor ${component.name} is missing required ports (collector, base, emitter)`,
      )
    }

    const collectorNode = nodeMap.get(collectorPort.source_port_id) || "0"
    const baseNode = nodeMap.get(basePort.source_port_id) || "0"
    const emitterNode = nodeMap.get(emitterPort.source_port_id) || "0"

    const transistor_type = component.transistor_type ?? "npn"
    const modelName = transistor_type.toUpperCase()
    if (!netlist.models.has(modelName)) {
      netlist.models.set(
        modelName,
        `.MODEL ${modelName} ${transistor_type.toUpperCase()}`,
      )
    }

    const bjtCmd = new BJTCommand({
      name: component.name as string,
      collector: collectorNode,
      base: baseNode,
      emitter: emitterNode,
      model: modelName,
    })
    return new SpiceComponent(component.name as string, bjtCmd, [
      collectorNode,
      baseNode,
      emitterNode,
    ])
  }
  return null
}
