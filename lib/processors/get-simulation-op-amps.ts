import type { AnyCircuitElement, SimulationOpAmp } from "circuit-json"
import { parseSpiceSubckt } from "./process-simulation-spice-subcircuits"

export function getSimulationOpAmps(
  circuitJson: AnyCircuitElement[],
): SimulationOpAmp[] {
  const overriddenComponentIds = new Set<string>()
  for (const element of circuitJson) {
    if (
      element.type === "simulation_spice_subcircuit" &&
      parseSpiceSubckt(element.subcircuit_source)
    ) {
      overriddenComponentIds.add(element.source_component_id)
    }
  }

  const simulationOpAmps: SimulationOpAmp[] = []
  for (const element of circuitJson) {
    if (
      element.type === "simulation_op_amp" &&
      (!element.source_component_id ||
        !overriddenComponentIds.has(element.source_component_id))
    ) {
      simulationOpAmps.push(element)
    }
  }
  return simulationOpAmps
}
