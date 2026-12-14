import { expect, test } from "bun:test"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

const baseCircuit = [
  {
    type: "source_component",
    source_component_id: "r1",
    name: "R1",
    ftype: "simple_resistor",
    resistance: 1000,
  },
  {
    type: "source_port",
    source_port_id: "p1",
    source_component_id: "r1",
    name: "pin1",
  },
  {
    type: "source_port",
    source_port_id: "p2",
    source_component_id: "r1",
    name: "pin2",
  },
  {
    type: "source_net",
    source_net_id: "net_in",
    name: "VIN",
  },
  {
    type: "source_net",
    source_net_id: "net_gnd",
    name: "GND",
  },
  {
    type: "source_trace",
    source_trace_id: "t1",
    connected_source_port_ids: ["p1"],
    connected_source_net_ids: ["net_in"],
  },
  {
    type: "source_trace",
    source_trace_id: "t2",
    connected_source_port_ids: ["p2"],
    connected_source_net_ids: ["net_gnd"],
  },
]

test("square-wave voltage and current sources with zero frequency fall back to DC instead of PULSE(... Infinity Infinity)", () => {
  const spice = circuitJsonToSpice([
    ...baseCircuit,
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "v_sq_zero",
      is_dc_source: false,
      wave_shape: "square",
      voltage: 5,
      frequency: 0,
      terminal1_source_port_id: "p1",
      terminal2_source_port_id: "p2",
    },
    {
      type: "simulation_current_source",
      simulation_current_source_id: "i_sq_zero",
      is_dc_source: false,
      wave_shape: "square",
      current: 0.01,
      peak_to_peak_current: 0.02,
      frequency: 0,
      terminal1_source_port_id: "p1",
      terminal2_source_port_id: "p2",
    },
  ] as any).toSpiceString()

  expect(spice).not.toContain("Infinity")
  expect(spice).toContain("Vv_sq_zero N1 0 DC 5")
  expect(spice).toContain("Ii_sq_zero N1 0 DC 0.01")
})

test("DC sources with omitted voltage/current do not emit DC undefined and resolve terminal1/terminal2 net ids", () => {
  const spice = circuitJsonToSpice([
    ...baseCircuit,
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "v_ac_only",
      ac_magnitude: 1,
      ac_phase: 0,
      terminal1_source_net_id: "net_in",
      terminal2_source_net_id: "net_gnd",
    },
    {
      type: "simulation_current_source",
      simulation_current_source_id: "i_ac_only",
      ac_magnitude: 0.5,
      terminal1_source_net_id: "net_in",
      terminal2_source_net_id: "net_gnd",
    },
  ] as any).toSpiceString()

  expect(spice).not.toContain("undefined")
  expect(spice).toContain("Vv_ac_only N1 0 AC 1 0")
  expect(spice).toContain("Ii_ac_only N1 0 AC 0.5")
})
