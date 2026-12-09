import type { SimulationCurrentProbe, SourceTrace } from "circuit-json"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import { VoltageSourceCommand } from "lib/spice-commands"
import type { SourcePortOrNetIdToSpiceNodeNameMap } from "lib/spice-node-map"
import { sanitizeIdentifier } from "./helpers"

export interface CurrentProbeVectorMapping {
  simulation_current_probe_id: string
  name?: string
  spice_vector: string
  sense_voltage_source_name: string
  positive_node_name: string
  negative_node_name: string
}

const getPortIdFromNetId = (sourceTraces: SourceTrace[], netId: string) => {
  const trace = sourceTraces.find((t) =>
    t.connected_source_net_ids.includes(netId),
  )
  return trace?.connected_source_port_ids[0]
}

export const resolveNodeNameFromSourcePortOrNet = ({
  sourcePortId,
  sourceNetId,
  sourceTraces,
  nodeMap,
}: {
  sourcePortId?: string
  sourceNetId?: string
  sourceTraces: SourceTrace[]
  nodeMap: SourcePortOrNetIdToSpiceNodeNameMap
}) => {
  if (sourcePortId) {
    return nodeMap.get(sourcePortId)
  }

  if (!sourceNetId) return undefined

  const sourcePortIdFromNet = getPortIdFromNetId(sourceTraces, sourceNetId)
  if (!sourcePortIdFromNet) return undefined

  return nodeMap.get(sourcePortIdFromNet)
}

const getSenseVoltageSourceName = (probe: SimulationCurrentProbe) =>
  sanitizeIdentifier(
    `sense_${probe.simulation_current_probe_id}`,
    "sense_current_probe",
  )

// Current probes are inline ammeter elements, so their 0V sense voltage sources
// are part of the simulated circuit topology even without a simulation_experiment.
export const processSimulationCurrentProbes = ({
  netlist,
  simulationCurrentProbes,
  sourceTraces,
  nodeMap,
}: {
  netlist: SpiceNetlist
  simulationCurrentProbes: SimulationCurrentProbe[]
  sourceTraces: SourceTrace[]
  nodeMap: SourcePortOrNetIdToSpiceNodeNameMap
}): CurrentProbeVectorMapping[] => {
  if (simulationCurrentProbes.length === 0) return []

  const senseVoltageSourceNames = new Set<string>()
  const currentProbeVectorMappings: CurrentProbeVectorMapping[] = []

  for (const probe of simulationCurrentProbes) {
    const positiveNodeName = resolveNodeNameFromSourcePortOrNet({
      sourcePortId: probe.positive_source_port_id,
      sourceNetId: probe.positive_source_net_id,
      sourceTraces,
      nodeMap,
    })
    const negativeNodeName = resolveNodeNameFromSourcePortOrNet({
      sourcePortId: probe.negative_source_port_id,
      sourceNetId: probe.negative_source_net_id,
      sourceTraces,
      nodeMap,
    })

    if (!positiveNodeName || !negativeNodeName) continue

    const senseVoltageSourceBaseName = getSenseVoltageSourceName(probe)
    let senseVoltageSourceName = senseVoltageSourceBaseName
    let duplicateIndex = 2
    while (senseVoltageSourceNames.has(senseVoltageSourceName)) {
      senseVoltageSourceName = `${senseVoltageSourceBaseName}_${duplicateIndex++}`
    }
    senseVoltageSourceNames.add(senseVoltageSourceName)

    const spiceSenseVoltageSourceName = `V${senseVoltageSourceName}`
    const spiceVector = `I(${spiceSenseVoltageSourceName})`
    const voltageSourceCmd = new VoltageSourceCommand({
      name: senseVoltageSourceName,
      positiveNode: positiveNodeName,
      negativeNode: negativeNodeName,
      value: "DC 0",
    })

    netlist.addComponent(
      new SpiceComponent(senseVoltageSourceName, voltageSourceCmd, [
        positiveNodeName,
        negativeNodeName,
      ]),
    )

    currentProbeVectorMappings.push({
      simulation_current_probe_id: probe.simulation_current_probe_id,
      name: probe.name,
      spice_vector: spiceVector,
      sense_voltage_source_name: spiceSenseVoltageSourceName,
      positive_node_name: positiveNodeName,
      negative_node_name: negativeNodeName,
    })
  }

  return currentProbeVectorMappings
}
