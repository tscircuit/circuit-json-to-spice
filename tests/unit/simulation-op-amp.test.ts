import { expect, test } from "bun:test"
import { createNgspiceSpiceEngine } from "@tscircuit/ngspice-spice-engine"
import type { AnyCircuitElement } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

test("simulation op amp", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_port",
      source_port_id: "U1_non_inverting_input",
      name: "non_inverting_input",
    },
    {
      type: "source_port",
      source_port_id: "U1_inverting_input",
      name: "inverting_input",
    },
    {
      type: "source_port",
      source_port_id: "U1_positive_supply",
      name: "positive_supply",
    },
    {
      type: "source_port",
      source_port_id: "U1_negative_supply",
      name: "negative_supply",
    },
    {
      type: "source_port",
      source_port_id: "U1_output",
      name: "output",
    },
    {
      type: "simulation_op_amp",
      simulation_op_amp_id: "sim_op_amp_1",
      inverting_input_source_port_id: "U1_inverting_input",
      non_inverting_input_source_port_id: "U1_non_inverting_input",
      output_source_port_id: "U1_output",
      positive_supply_source_port_id: "U1_positive_supply",
      negative_supply_source_port_id: "U1_negative_supply",
    },
  ]

  const netlist = circuitJsonToSpice(circuitJson)
  const spiceString = netlist.toSpiceString()

  expect(spiceString).toContain(".SUBCKT GENERIC_OPAMP")
  expect(spiceString).toContain("Xsim_op_amp_1 N1 N2 N3 N4 N5 GENERIC_OPAMP")
  expect(spiceString).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    .SUBCKT GENERIC_OPAMP non_inverting_input inverting_input positive_supply negative_supply output
    * Generic Op-Amp Model
    Emid1 mid_pos 0 positive_supply 0 0.5
    Emid mid_supply mid_pos negative_supply 0 0.5
    E1 internal_output mid_supply non_inverting_input inverting_input 100k
    Rin non_inverting_input inverting_input 10Meg
    Rout internal_output output 75
    D1 output positive_supply opamp_diode
    D2 negative_supply output opamp_diode
    .model opamp_diode D
    .ENDS GENERIC_OPAMP
    Xsim_op_amp_1 N1 N2 N3 N4 N5 GENERIC_OPAMP
    .END"
  `)
})

test("generic op amp centers zero-differential output at mid-supply for single-supply and shifted rails", async () => {
  const engine = await createNgspiceSpiceEngine()

  const buildZeroDiffCircuit = (
    positiveSupplyVoltage: number,
    negativeSupplyVoltage: number,
    commonModeVoltage: number,
  ): AnyCircuitElement[] => [
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    },
    { type: "source_port", source_port_id: "gnd_port", name: "GND" },
    { type: "source_port", source_port_id: "vpos_pos", name: "pos" },
    { type: "source_port", source_port_id: "vneg_pos", name: "pos" },
    { type: "source_port", source_port_id: "vin_pos", name: "pos" },
    { type: "source_port", source_port_id: "u1_inp", name: "non_inverting" },
    { type: "source_port", source_port_id: "u1_inn", name: "inverting" },
    { type: "source_port", source_port_id: "u1_vpos", name: "vpos" },
    { type: "source_port", source_port_id: "u1_vneg", name: "vneg" },
    { type: "source_port", source_port_id: "u1_out", name: "out" },
    {
      type: "source_trace",
      source_trace_id: "tr_gnd",
      connected_source_port_ids: ["gnd_port"],
      connected_source_net_ids: ["net_gnd"],
    },
    {
      type: "source_trace",
      source_trace_id: "tr_vpos",
      connected_source_port_ids: ["vpos_pos", "u1_vpos"],
      connected_source_net_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "tr_vneg",
      connected_source_port_ids: ["vneg_pos", "u1_vneg"],
      connected_source_net_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "tr_cm",
      connected_source_port_ids: ["vin_pos", "u1_inp", "u1_inn"],
      connected_source_net_ids: [],
    },
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "v_pos",
      is_dc_source: true,
      voltage: positiveSupplyVoltage,
      positive_source_port_id: "vpos_pos",
      negative_source_port_id: "gnd_port",
    },
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "v_neg",
      is_dc_source: true,
      voltage: negativeSupplyVoltage,
      positive_source_port_id: "vneg_pos",
      negative_source_port_id: "gnd_port",
    },
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "v_cm",
      is_dc_source: true,
      voltage: commonModeVoltage,
      positive_source_port_id: "vin_pos",
      negative_source_port_id: "gnd_port",
    },
    {
      type: "simulation_op_amp",
      simulation_op_amp_id: "u1",
      non_inverting_input_source_port_id: "u1_inp",
      inverting_input_source_port_id: "u1_inn",
      positive_supply_source_port_id: "u1_vpos",
      negative_supply_source_port_id: "u1_vneg",
      output_source_port_id: "u1_out",
    },
    {
      type: "simulation_voltage_probe",
      simulation_voltage_probe_id: "probe_out",
      name: "v_out",
      signal_input_source_port_id: "u1_out",
    },
    {
      type: "simulation_experiment",
      simulation_experiment_id: "exp_1",
      name: "opamp_mid_supply",
      experiment_type: "spice_transient_analysis",
      time_per_step: 0.001,
      end_time_ms: 0.01,
    },
  ]

  // Single-supply (+5V / 0V) with 2.5V common-mode zero-differential input -> 2.5V mid-supply
  const singleSupplySpice = circuitJsonToSpice(
    buildZeroDiffCircuit(5, 0, 2.5),
  ).toSpiceString()
  const singleRes = await engine.simulate(singleSupplySpice)
  const singleOut = singleRes.simulationResultCircuitJson.find(
    (el) =>
      el.type === "simulation_transient_voltage_graph" &&
      el.name?.toLowerCase().includes("v_out"),
  )
  expect(singleOut?.type).toBe("simulation_transient_voltage_graph")
  if (singleOut?.type === "simulation_transient_voltage_graph") {
    expect(singleOut.voltage_levels.at(-1)).toBeCloseTo(2.5, 4)
  }

  // Shifted positive rails (+10V / +4V) with 7V common-mode zero-differential input -> 7V mid-supply (not clamped below +4V)
  const shiftedSpice = circuitJsonToSpice(
    buildZeroDiffCircuit(10, 4, 7),
  ).toSpiceString()
  const shiftedRes = await engine.simulate(shiftedSpice)
  const shiftedOut = shiftedRes.simulationResultCircuitJson.find(
    (el) =>
      el.type === "simulation_transient_voltage_graph" &&
      el.name?.toLowerCase().includes("v_out"),
  )
  expect(shiftedOut?.type).toBe("simulation_transient_voltage_graph")
  if (shiftedOut?.type === "simulation_transient_voltage_graph") {
    expect(shiftedOut.voltage_levels.at(-1)).toBeCloseTo(7, 4)
  }
})
