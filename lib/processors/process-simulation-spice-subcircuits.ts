import type { SimulationSpiceSubcircuit } from "circuit-json"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import { SubcircuitCallCommand } from "lib/spice-commands"
import { parseSpiceNetlist } from "spicets"
import { sanitizeIdentifier } from "./helpers"

export function parseSpiceSubckt(
  source: string,
  pinMap?: Record<string, string>,
): { modelName: string; pinNames: string[] } | null {
  const candidates = parseSpiceNetlist(source).subckts.filter(
    (subckt) => subckt.pins.length > 0,
  )
  if (candidates.length === 0) return null

  let selected = candidates[0]
  const mappedPinNames = pinMap
    ? new Set(Object.keys(pinMap).map((key) => key.toLowerCase()))
    : null

  if (mappedPinNames && mappedPinNames.size > 0 && candidates.length > 1) {
    // Vendor libraries often declare helper subcircuits ahead of the entry
    // device subcircuit; prefer the subcircuit whose pins match the port map.
    const exactMatch = candidates.find(
      (subckt) =>
        subckt.pins.length === mappedPinNames.size &&
        subckt.pins.every((pin) => mappedPinNames.has(pin.name.toLowerCase())),
    )
    if (exactMatch) {
      selected = exactMatch
    } else {
      let bestMatchCount = 0
      for (const candidate of candidates) {
        const matchCount = candidate.pins.filter((pin) =>
          mappedPinNames.has(pin.name.toLowerCase()),
        ).length
        if (matchCount > bestMatchCount) {
          bestMatchCount = matchCount
          selected = candidate
        }
      }
    }
  }

  return {
    modelName: selected.name,
    pinNames: selected.pins.map((pin) => pin.name),
  }
}

export function processSimulationSpiceSubcircuits(
  netlist: SpiceNetlist,
  simulationSpiceSubcircuits: SimulationSpiceSubcircuit[],
  nodeMap: Map<string, string>,
) {
  if (simulationSpiceSubcircuits.length === 0) return

  const usedInstanceNames = new Set<string>()

  for (const simulationSpiceSubcircuit of simulationSpiceSubcircuits) {
    const parsedSubckt = parseSpiceSubckt(
      simulationSpiceSubcircuit.subcircuit_source,
      simulationSpiceSubcircuit.spice_pin_to_source_port_map,
    )

    if (!parsedSubckt) continue

    const { modelName, pinNames } = parsedSubckt
    const baseInstanceName = sanitizeIdentifier(
      simulationSpiceSubcircuit.simulation_spice_subcircuit_id,
      "subckt",
    )
    let instanceName = baseInstanceName
    let duplicateIndex = 2
    while (usedInstanceNames.has(instanceName.toLowerCase())) {
      instanceName = `${baseInstanceName}_${duplicateIndex++}`
    }
    usedInstanceNames.add(instanceName.toLowerCase())

    const libraryName = `library_${instanceName}`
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

    const lowerCasePinMap = new Map<string, string>()
    for (const [pinName, sourcePortId] of Object.entries(
      simulationSpiceSubcircuit.spice_pin_to_source_port_map,
    )) {
      const normalizedKey = pinName.toLowerCase()
      if (!lowerCasePinMap.has(normalizedKey)) {
        lowerCasePinMap.set(normalizedKey, sourcePortId)
      }
    }

    const nodes = pinNames.map((spicePinName) => {
      const sourcePortId =
        simulationSpiceSubcircuit.spice_pin_to_source_port_map[spicePinName] ??
        lowerCasePinMap.get(spicePinName.toLowerCase())
      return (sourcePortId ? nodeMap.get(sourcePortId) : undefined) ?? "0"
    })

    const subcircuitCallCommand = new SubcircuitCallCommand({
      name: instanceName,
      nodes,
      subcircuitName: libraryName,
    })

    netlist.addComponent(
      new SpiceComponent(instanceName, subcircuitCallCommand, nodes),
    )
  }
}
