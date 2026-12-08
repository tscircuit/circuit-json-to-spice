import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

if (!WebAssembly.instantiateStreaming) {
  WebAssembly.instantiateStreaming = async (
    source: Response | PromiseLike<Response>,
    importObject?: WebAssembly.Imports,
  ): Promise<WebAssembly.WebAssemblyInstantiatedSource> => {
    const response = await source
    return WebAssembly.instantiate(await response.arrayBuffer(), importObject)
  }
}

test("unmapped subcircuit pins receive unique floating nodes instead of shorting to ground", async () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "source_component_u1",
      name: "U1",
      ftype: "simple_chip",
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "u1_in",
      source_component_id: "source_component_u1",
      name: "IN",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "u1_out",
      source_component_id: "source_component_u1",
      name: "OUT",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "u1_gnd",
      source_component_id: "source_component_u1",
      name: "GND",
      pin_number: 3,
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_in",
      name: "VIN",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_out",
      name: "VOUT",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_in",
      connected_source_port_ids: ["u1_in"],
      connected_source_net_ids: ["net_in"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_out",
      connected_source_port_ids: ["u1_out"],
      connected_source_net_ids: ["net_out"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["u1_gnd"],
      connected_source_net_ids: ["net_gnd"],
    } as AnyCircuitElement,
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "V1",
      is_dc_source: true,
      positive_source_net_id: "net_in",
      negative_source_net_id: "net_gnd",
      voltage: 10,
    } as AnyCircuitElement,
    {
      type: "simulation_voltage_probe",
      simulation_voltage_probe_id: "probe_out",
      name: "OUT",
      signal_input_source_net_id: "net_out",
    } as AnyCircuitElement,
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "subckt_u1",
      source_component_id: "source_component_u1",
      // VREF and AUX are optional unmapped pins (e.g. bypass/compensation/NC)
      spice_pin_to_source_port_map: {
        IN: "u1_in",
        OUT: "u1_out",
        GND: "u1_gnd",
      },
      subcircuit_source: `.SUBCKT HALF_RAIL_REF IN OUT VREF AUX GND
Rtop IN VREF 10k
Rbot VREF GND 10k
Raux AUX VREF 100k
Ebuf OUT GND VREF GND 1
Rload OUT GND 10k
.ENDS HALF_RAIL_REF`,
    } as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)
  const spice = netlist.toSpiceString()
  const callLine = spice
    .split("\n")
    .find((line) => line.startsWith("Xsubckt_u1 "))
  expect(callLine).toBeDefined()

  const tokens = callLine!.trim().split(/\s+/)
  // Xsubckt_u1 <IN> <OUT> <VREF> <AUX> <GND> library_subckt_u1
  const [, inNode, outNode, vrefNode, auxNode, gndNode] = tokens
  expect(gndNode).toBe("0")
  expect(vrefNode).not.toBe("0")
  expect(auxNode).not.toBe("0")
  expect(vrefNode).not.toBe(auxNode)
  expect(vrefNode).not.toBe(inNode)
  expect(vrefNode).not.toBe(outNode)

  // Verify in ngspice: when VREF and AUX stay floating instead of shorted to 0,
  // V(OUT) settles to half of 10V = 5V (not 0V).
  const simLines = spice.split("\n")
  simLines.pop()
  simLines.push(".op")
  simLines.push(".END")

  const sim = new Simulation()
  await sim.start()
  sim.setNetList(simLines.join("\n"))
  const result = await sim.runSim()
  const outEntry = result.data.find(
    (entry) => entry.name.toLowerCase() === `v(${outNode.toLowerCase()})`,
  )
  expect(outEntry).toBeDefined()
  const outVoltage = (outEntry!.values as number[])[0]
  expect(outVoltage).toBeCloseTo(5, 2)
})

test("subcircuit pin mapping matches SPICE pin names case-insensitively without colliding with numeric probe names", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "source_component_u2",
      name: "U2",
      ftype: "simple_chip",
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "u2_in",
      source_component_id: "source_component_u2",
      name: "IN",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "u2_gnd",
      source_component_id: "source_component_u2",
      name: "GND",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_in",
      name: "SIG",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_in",
      connected_source_port_ids: ["u2_in"],
      connected_source_net_ids: ["net_in"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["u2_gnd"],
      connected_source_net_ids: ["net_gnd"],
    } as AnyCircuitElement,
    {
      type: "simulation_voltage_probe",
      simulation_voltage_probe_id: "probe_n5",
      name: "N5",
      signal_input_source_net_id: "net_in",
    } as AnyCircuitElement,
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "subckt_u2",
      source_component_id: "source_component_u2",
      spice_pin_to_source_port_map: {
        in: "u2_in",
        gnd: "u2_gnd",
      },
      subcircuit_source: `.SUBCKT AMP IN NC GND
R1 IN GND 1k
R2 NC GND 10MEG
.ENDS AMP`,
    } as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)
  const callLine = netlist
    .toSpiceString()
    .split("\n")
    .find((line) => line.startsWith("Xsubckt_u2 "))
  expect(callLine).toBeDefined()

  const [, inNode, ncNode, gndNode] = callLine!.trim().split(/\s+/)
  expect(inNode).toBe("N5")
  expect(gndNode).toBe("0")
  expect(ncNode).not.toBe("0")
  expect(ncNode).not.toBe("N5")
})
