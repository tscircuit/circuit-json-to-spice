import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

const createDualSupplyCircuit = (): AnyCircuitElement[] => [
  {
    type: "source_net",
    source_net_id: "net_gnd",
    name: "GND",
    member_source_group_ids: [],
  },
  {
    type: "source_component",
    source_component_id: "r_pos",
    name: "R1",
    ftype: "simple_resistor",
    resistance: 1000,
  },
  {
    type: "source_component",
    source_component_id: "r_neg",
    name: "R2",
    ftype: "simple_resistor",
    resistance: 1000,
  },
  {
    type: "source_port",
    source_port_id: "r1_p1",
    source_component_id: "r_pos",
    name: "pin1",
  },
  {
    type: "source_port",
    source_port_id: "r1_p2",
    source_component_id: "r_pos",
    name: "pin2",
  },
  {
    type: "source_port",
    source_port_id: "r2_p1",
    source_component_id: "r_neg",
    name: "pin1",
  },
  {
    type: "source_port",
    source_port_id: "r2_p2",
    source_component_id: "r_neg",
    name: "pin2",
  },
  {
    type: "source_port",
    source_port_id: "vpos_pos",
    source_component_id: "vpos_comp",
    name: "pos",
  },
  {
    type: "source_port",
    source_port_id: "vpos_neg",
    source_component_id: "vpos_comp",
    name: "neg",
  },
  {
    type: "source_port",
    source_port_id: "vneg_pos",
    source_component_id: "vneg_comp",
    name: "pos",
  },
  {
    type: "source_port",
    source_port_id: "vneg_neg",
    source_component_id: "vneg_comp",
    name: "neg",
  },
  {
    type: "simulation_voltage_source",
    simulation_voltage_source_id: "sim_vpos",
    is_dc_source: true,
    voltage: 5,
    positive_source_port_id: "vpos_pos",
    negative_source_port_id: "vpos_neg",
  },
  {
    type: "simulation_voltage_source",
    simulation_voltage_source_id: "sim_vneg",
    is_dc_source: true,
    voltage: 5,
    positive_source_port_id: "vneg_pos",
    negative_source_port_id: "vneg_neg",
  },
  {
    type: "source_trace",
    source_trace_id: "tr_vcc",
    connected_source_port_ids: ["vpos_pos", "r1_p1"],
    connected_source_net_ids: [],
  },
  {
    type: "source_trace",
    source_trace_id: "tr_gnd",
    connected_source_port_ids: ["vpos_neg", "vneg_pos", "r1_p2", "r2_p1"],
    connected_source_net_ids: ["net_gnd"],
  },
  {
    type: "source_trace",
    source_trace_id: "tr_vee",
    connected_source_port_ids: ["vneg_neg", "r2_p2"],
    connected_source_net_ids: [],
  },
  {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: "probe_vee",
    name: "VEE",
    signal_input_source_port_id: "r2_p2",
  },
]

test("does not short negative rail to ground when an explicit GND net exists", () => {
  const spice = circuitJsonToSpice(createDualSupplyCircuit()).toSpiceString()

  expect(spice).toContain("Vsim_vpos N1 0 DC 5")
  expect(spice).toContain("Vsim_vneg 0 VEE DC 5")
  expect(spice).not.toContain("Vsim_vneg 0 0")
  expect(spice).toContain("RR2 0 VEE 1K")
})

test("falls back to grounding the first voltage source negative terminal when no explicit GND exists", () => {
  const circuit: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "r1",
      name: "R1",
      ftype: "simple_resistor",
      resistance: 1000,
    },
    {
      type: "source_port",
      source_port_id: "r1_p1",
      source_component_id: "r1",
      name: "pin1",
    },
    {
      type: "source_port",
      source_port_id: "r1_p2",
      source_component_id: "r1",
      name: "pin2",
    },
    {
      type: "source_port",
      source_port_id: "v1_pos",
      source_component_id: "v1_comp",
      name: "pos",
    },
    {
      type: "source_port",
      source_port_id: "v1_neg",
      source_component_id: "v1_comp",
      name: "neg",
    },
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "sim_v1",
      is_dc_source: true,
      voltage: 5,
      positive_source_port_id: "v1_pos",
      negative_source_port_id: "v1_neg",
    },
    {
      type: "source_trace",
      source_trace_id: "tr_1",
      connected_source_port_ids: ["v1_pos", "r1_p1"],
      connected_source_net_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "tr_2",
      connected_source_port_ids: ["v1_neg", "r1_p2"],
      connected_source_net_ids: [],
    },
  ]

  const spice = circuitJsonToSpice(circuit).toSpiceString()
  expect(spice).toContain("Vsim_v1 N1 0 DC 5")
  expect(spice).toContain("RR1 N1 0 1K")
})
