import type { SimulationSpiceSubcircuit } from "circuit-json"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import { SubcircuitCallCommand } from "lib/spice-commands"
import { parseSpiceNetlist } from "spicets"

export function parseSpiceSubckt(
  source: string,
): { modelName: string; pinNames: string[] } | null {
  const subckt = parseSpiceNetlist(source).subckts[0]
  if (!subckt || subckt.pins.length === 0) return null
  return {
    modelName: subckt.name,
    pinNames: subckt.pins.map((pin) => pin.name),
  }
}

export function processSimulationSpiceSubcircuits(
  netlist: SpiceNetlist,
  simulationSpiceSubcircuits: SimulationSpiceSubcircuit[],
  nodeMap: Map<string, string>,
  allocateFloatingNode?: () => string,
) {
  if (simulationSpiceSubcircuits.length === 0) return

  let fallbackFloatingNodeCounter = 1
  const nextFloatingNode =
    allocateFloatingNode ?? (() => `N_FLOAT_${fallbackFloatingNodeCounter++}`)

  for (const simulationSpiceSubcircuit of simulationSpiceSubcircuits) {
    const parsedSubckt = parseSpiceSubckt(
      simulationSpiceSubcircuit.subcircuit_source,
    )

    if (!parsedSubckt) continue

    const { modelName, pinNames } = parsedSubckt
    const libraryName = `library_${simulationSpiceSubcircuit.simulation_spice_subcircuit_id}`
    // Each imported library owns its helper subcircuits, device models, and
    // parameters. Nested SPICE scopes prevent definitions from other chips
    // with the same names from silently changing this model's behavior.
    netlist.models.set(
      libraryName,
      [
        `.SUBCKT ${libraryName} ${pinNames.join(" ")}`,
        simulationSpiceSubcircuit.subcircuit_source,
        `Xentry ${pinNames.join(" ")} ${modelName}`,
        `.ENDS ${libraryName}`,
      ].join("\n"),
    )

    const pinMap = simulationSpiceSubcircuit.spice_pin_to_source_port_map
    const lowercasePinMap = new Map<string, string>()
    for (const [key, portId] of Object.entries(pinMap)) {
      const lowerKey = key.toLowerCase()
      if (!lowercasePinMap.has(lowerKey)) {
        lowercasePinMap.set(lowerKey, portId)
      }
    }

    const nodes = pinNames.map((spicePinName) => {
      const sourcePortId =
        pinMap[spicePinName] ?? lowercasePinMap.get(spicePinName.toLowerCase())
      if (sourcePortId !== undefined) {
        const mappedNode = nodeMap.get(sourcePortId)
        if (mappedNode !== undefined) return mappedNode
      }
      return nextFloatingNode()
    })

    const subcircuitCallCommand = new SubcircuitCallCommand({
      name: simulationSpiceSubcircuit.simulation_spice_subcircuit_id,
      nodes,
      subcircuitName: libraryName,
    })

    netlist.addComponent(
      new SpiceComponent(
        simulationSpiceSubcircuit.simulation_spice_subcircuit_id,
        subcircuitCallCommand,
        nodes,
      ),
    )
  }
}
