import { expect, test } from "bun:test"
import { createNgspiceSpiceEngine } from "@tscircuit/ngspice-spice-engine"
import type { AnyCircuitElement } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

const createBaseDividerCircuit = (
  subcircuitId: string,
  subcircuitSource: string,
  pinMap: Record<string, string>,
): AnyCircuitElement[] => [
  {
    type: "source_component",
    source_component_id: "comp_u1",
    name: "U1",
    ftype: "simple_chip",
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "port_in",
    source_component_id: "comp_u1",
    name: "IN",
    pin_number: 1,
  },
  {
    type: "source_port",
    source_port_id: "port_out",
    source_component_id: "comp_u1",
    name: "OUT",
    pin_number: 2,
  },
  {
    type: "source_port",
    source_port_id: "port_gnd",
    source_component_id: "comp_u1",
    name: "GND",
    pin_number: 3,
  },
  {
    type: "source_component",
    source_component_id: "comp_rload",
    name: "RLOAD",
    ftype: "simple_resistor",
    resistance: 100000,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "port_rload_1",
    source_component_id: "comp_rload",
    name: "pin1",
    pin_number: 1,
  },
  {
    type: "source_port",
    source_port_id: "port_rload_2",
    source_component_id: "comp_rload",
    name: "pin2",
    pin_number: 2,
  },
  {
    type: "source_trace",
    source_trace_id: "trace_out",
    connected_source_port_ids: ["port_out", "port_rload_1"],
    connected_source_net_ids: [],
  },
  {
    type: "source_trace",
    source_trace_id: "trace_gnd",
    connected_source_port_ids: ["port_gnd", "port_rload_2"],
    connected_source_net_ids: [],
  },
  {
    type: "simulation_voltage_source",
    simulation_voltage_source_id: "v1",
    is_dc_source: true,
    positive_source_port_id: "port_in",
    negative_source_port_id: "port_gnd",
    voltage: 10,
  },
  {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: "probe_out",
    name: "VOUT",
    signal_input_source_port_id: "port_out",
  },
  {
    type: "simulation_spice_subcircuit",
    simulation_spice_subcircuit_id: subcircuitId,
    source_component_id: "comp_u1",
    spice_pin_to_source_port_map: pinMap,
    subcircuit_source: subcircuitSource,
  },
  {
    type: "simulation_experiment",
    simulation_experiment_id: "exp_1",
    name: "transient",
    experiment_type: "spice_transient_analysis",
    time_per_step: 1,
    end_time_ms: 2,
  },
]

test("matches subcircuit pins case-insensitively and selects entry subcircuit declared after helpers", async () => {
  const circuitJson = createBaseDividerCircuit(
    "subckt-u1.v2",
    `.subckt HELPER A B
R1 A B 1k
.ends HELPER
.subckt MAIN_DIV IN OUT GND
X1 IN OUT HELPER
X2 OUT GND HELPER
.ends MAIN_DIV`,
    {
      in: "port_in",
      out: "port_out",
      gnd: "port_gnd",
    },
  )

  const spice = circuitJsonToSpice(circuitJson).toSpiceString()

  expect(spice).toContain(".SUBCKT library_subckt_u1_v2 IN OUT GND")
  expect(spice).toContain("Xentry IN OUT GND MAIN_DIV")
  expect(spice).toContain("Xsubckt_u1_v2 N1 VOUT 0 library_subckt_u1_v2")
  expect(spice).not.toContain("Xentry A B HELPER")

  const engine = await createNgspiceSpiceEngine()
  const result = await engine.simulate(spice)
  const voutGraph = result.simulationResultCircuitJson.find(
    (item) => item.type === "simulation_transient_voltage_graph",
  )
  expect(voutGraph).toBeDefined()
  if (voutGraph && voutGraph.type === "simulation_transient_voltage_graph") {
    const lastVoltage = voutGraph.voltage_levels.at(-1)!
    // 10V through 1k / (1k || 100k) divider -> ~4.975V
    expect(lastVoltage).toBeGreaterThan(4.9)
    expect(lastVoltage).toBeLessThan(5.05)
  }
})

test("deduplicates sanitized subcircuit instance and library names across colliding ids", () => {
  const circuitJson: AnyCircuitElement[] = [
    ...createBaseDividerCircuit(
      "u-1",
      `.subckt GAIN IN OUT GND
E1 OUT GND IN GND 0.5
.ends GAIN`,
      { in: "port_in", out: "port_out", gnd: "port_gnd" },
    ),
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "u.1",
      source_component_id: "comp_u2",
      spice_pin_to_source_port_map: {
        IN: "port_in",
        OUT: "port_out",
        GND: "port_gnd",
      },
      subcircuit_source: `.subckt GAIN IN OUT GND
E1 OUT GND IN GND 0.25
.ends GAIN`,
    },
  ]

  const spice = circuitJsonToSpice(circuitJson).toSpiceString()

  expect(spice).toContain(".SUBCKT library_u_1 IN OUT GND")
  expect(spice).toContain(".SUBCKT library_u_1_2 IN OUT GND")
  expect(spice).toContain("Xu_1 N1 VOUT 0 library_u_1")
  expect(spice).toContain("Xu_1_2 N1 VOUT 0 library_u_1_2")
})
