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

const buildThreePinPotCircuit = (
  extraPotFields: Record<string, unknown> = {},
): AnyCircuitElement[] => [
  {
    type: "source_component",
    source_component_id: "pot_1",
    name: "POT1",
    ftype: "simple_potentiometer",
    max_resistance: 10_000,
    ...extraPotFields,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "pot_pin1",
    source_component_id: "pot_1",
    name: "pin1",
    pin_number: 1,
    port_hints: ["pin1", "1"],
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "pot_pin2",
    source_component_id: "pot_1",
    name: "pin2",
    pin_number: 2,
    port_hints: ["wiper", "pin2", "2"],
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "pot_pin3",
    source_component_id: "pot_1",
    name: "pin3",
    pin_number: 3,
    port_hints: ["pin3", "3"],
  } as AnyCircuitElement,
  {
    type: "source_net",
    source_net_id: "net_vin",
    name: "VIN",
    member_source_group_ids: [],
  } as AnyCircuitElement,
  {
    type: "source_net",
    source_net_id: "net_vout",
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
    source_trace_id: "tr_vin",
    connected_source_port_ids: ["pot_pin1"],
    connected_source_net_ids: ["net_vin"],
  } as AnyCircuitElement,
  {
    type: "source_trace",
    source_trace_id: "tr_vout",
    connected_source_port_ids: ["pot_pin2"],
    connected_source_net_ids: ["net_vout"],
  } as AnyCircuitElement,
  {
    type: "source_trace",
    source_trace_id: "tr_gnd",
    connected_source_port_ids: ["pot_pin3"],
    connected_source_net_ids: ["net_gnd"],
  } as AnyCircuitElement,
  {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: "probe_vout",
    name: "VOUT",
    signal_input_source_port_id: "pot_pin2",
  } as AnyCircuitElement,
]

test("3-terminal simple_potentiometer emits a midpoint two-resistor divider", () => {
  const spice = circuitJsonToSpice(buildThreePinPotCircuit()).toSpiceString()

  expect(spice).toContain("RPOT1_upper N1 VOUT 5K")
  expect(spice).toContain("RPOT1_lower VOUT 0 5K")
})

test("3-terminal simple_potentiometer simulates cleanly in ngspice without singular matrix", async () => {
  const baseSpice = circuitJsonToSpice(
    buildThreePinPotCircuit(),
  ).toSpiceString()
  const lines = baseSpice.split("\n").filter((l) => l.trim() !== ".END")
  lines.push("V1 N1 0 10")
  lines.push(".tran 1e-4 1e-3")
  lines.push(".END")

  const sim = new Simulation()
  await sim.start()
  sim.setNetList(lines.join("\n"))
  const result = await sim.runSim()

  const voutData = result.data.find(
    (entry) => entry.name.toLowerCase() === "v(vout)",
  )
  expect(voutData).toBeDefined()
  const values = voutData!.values as number[]
  expect(values.length).toBeGreaterThan(0)
  expect(values[values.length - 1]).toBeCloseTo(5, 2)
})

test("simple_potentiometer respects wiper_position, taper, and endpoint clamping", () => {
  const quarterSpice = circuitJsonToSpice(
    buildThreePinPotCircuit({ wiper_position: 0.25 }),
  ).toSpiceString()
  expect(quarterSpice).toContain("RPOT1_upper N1 VOUT 2.5K")
  expect(quarterSpice).toContain("RPOT1_lower VOUT 0 7.5K")

  const logSpice = circuitJsonToSpice(
    buildThreePinPotCircuit({ wiper_position: 0.5, taper: "log" }),
  ).toSpiceString()
  expect(logSpice).toContain("RPOT1_upper N1 VOUT 2.5K")
  expect(logSpice).toContain("RPOT1_lower VOUT 0 7.5K")

  const zeroSpice = circuitJsonToSpice(
    buildThreePinPotCircuit({ wiper_position: 0 }),
  ).toSpiceString()
  expect(zeroSpice).toContain("RPOT1_upper N1 VOUT 0.001")
  expect(zeroSpice).toContain("RPOT1_lower VOUT 0 10K")
})

test("2-terminal simple_potentiometer emits a single rheostat resistor", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "pot_2p",
      name: "VR1",
      ftype: "simple_potentiometer",
      max_resistance: 4700,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "vr1_pin1",
      source_component_id: "pot_2p",
      name: "pin1",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "vr1_pin2",
      source_component_id: "pot_2p",
      name: "pin2",
      pin_number: 2,
    } as AnyCircuitElement,
  ]

  const spice = circuitJsonToSpice(circuitJson).toSpiceString()
  expect(spice).toContain("RVR1 N1 N2 4.7K")
  expect(spice).not.toContain("_upper")
  expect(spice).not.toContain("_lower")
})

test("simple_potentiometer with invalid max_resistance is skipped without breaking netlist", () => {
  const circuitJson: AnyCircuitElement[] = [
    ...buildThreePinPotCircuit({ max_resistance: undefined }),
    {
      type: "source_component",
      source_component_id: "r_ok",
      name: "R1",
      ftype: "simple_resistor",
      resistance: 1000,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "r_ok_1",
      source_component_id: "r_ok",
      name: "pin1",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "r_ok_2",
      source_component_id: "r_ok",
      name: "pin2",
      pin_number: 2,
    } as AnyCircuitElement,
  ]

  const spice = circuitJsonToSpice(circuitJson).toSpiceString()
  expect(spice).not.toContain("RPOT1")
  expect(spice).toContain("RR1 ")
})

test("custom <spicemodel> subcircuit overrides built-in simple_potentiometer model", () => {
  const circuitJson: AnyCircuitElement[] = [
    ...buildThreePinPotCircuit(),
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "sim_subckt_pot",
      source_component_id: "pot_1",
      subcircuit_source:
        ".subckt CUSTOM_POT p1 w p3\nR1 p1 w 1k\nR2 w p3 9k\n.ends CUSTOM_POT",
      spice_pin_to_source_port_map: {
        p1: "pot_pin1",
        w: "pot_pin2",
        p3: "pot_pin3",
      },
    } as AnyCircuitElement,
  ]

  const spice = circuitJsonToSpice(circuitJson).toSpiceString()
  expect(spice).not.toContain("RPOT1_upper")
  expect(spice).not.toContain("RPOT1_lower")
  expect(spice).toContain("Xsim_subckt_pot")
})
