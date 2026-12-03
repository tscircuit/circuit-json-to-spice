import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement, SimulationSwitch } from "circuit-json"
import type { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import type { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"
import type {
  SourceComponentId,
  SourcePortOrNetIdToSpiceNodeNameMap,
} from "lib/spice-node-map"
import { processSimpleCapacitor } from "./simple-capacitor"
import { processSimpleDiode, processSimpleLed } from "./simple-diode"
import { processSimpleInductor } from "./simple-inductor"
import { processSimpleMosfet } from "./simple-mosfet"
import { processSimplePotentiometer } from "./simple-potentiometer"
import { processSimpleResistor } from "./simple-resistor"
import { processSimpleSwitch } from "./simple-switch"
import { processSimpleTransistor } from "./simple-transistor"

export const processSourceComponents = ({
  circuitJson,
  netlist,
  nodeMap,
  simulationSwitchMap,
  componentsWithValidSpiceSubcircuits,
}: {
  circuitJson: AnyCircuitElement[]
  netlist: SpiceNetlist
  nodeMap: SourcePortOrNetIdToSpiceNodeNameMap
  simulationSwitchMap: Map<SourceComponentId, SimulationSwitch>
  componentsWithValidSpiceSubcircuits: Set<SourceComponentId>
}) => {
  const sourceComponents = su(circuitJson).source_component.list()

  for (const component of sourceComponents) {
    if (component.type !== "source_component") continue

    if (
      componentsWithValidSpiceSubcircuits.has(component.source_component_id)
    ) {
      continue
    }

    const componentPorts = su(circuitJson)
      .source_port.list({
        source_component_id: component.source_component_id,
      })
      .sort((a, b) => (a.pin_number ?? 0) - (b.pin_number ?? 0))

    const nodes = componentPorts.map(
      (port) => nodeMap.get(port.source_port_id) || "0",
    )

    if (!("ftype" in component)) continue

    let spiceComponent: SpiceComponent | null = null

    switch (component.ftype) {
      case "simple_resistor": {
        spiceComponent = processSimpleResistor({ component, nodes })
        break
      }
      case "simple_potentiometer": {
        const potentiometerComponents = processSimplePotentiometer({
          component,
          componentPorts,
          nodeMap,
        })
        for (const potentiometerComponent of potentiometerComponents) {
          netlist.addComponent(potentiometerComponent)
        }
        break
      }
      case "simple_switch": {
        spiceComponent = processSimpleSwitch({
          netlist,
          component,
          nodes,
          simulationSwitchMap,
        })
        break
      }
      case "simple_capacitor": {
        spiceComponent = processSimpleCapacitor({ component, nodes })
        break
      }
      case "simple_diode": {
        spiceComponent = processSimpleDiode({
          netlist,
          component,
          componentPorts,
          nodeMap,
        })
        break
      }
      case "simple_led": {
        spiceComponent = processSimpleLed({
          netlist,
          component,
          componentPorts,
          nodeMap,
        })
        break
      }
      case "simple_inductor": {
        spiceComponent = processSimpleInductor({ component, nodes })
        break
      }
      case "simple_mosfet": {
        spiceComponent = processSimpleMosfet({
          netlist,
          component,
          componentPorts,
          nodeMap,
        })
        break
      }
      case "simple_transistor": {
        spiceComponent = processSimpleTransistor({
          netlist,
          component,
          componentPorts,
          nodeMap,
        })
        break
      }
    }

    if (spiceComponent) {
      netlist.addComponent(spiceComponent)
    }
  }
}
