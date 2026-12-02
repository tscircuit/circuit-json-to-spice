import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

test("DC sweep sanitizes hyphenated and dotted voltage source IDs consistently", async () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "sc_r1",
      name: "R1",
      ftype: "simple_resistor",
      resistance: 1000,
    },
    {
      type: "source_port",
      source_port_id: "p1",
      source_component_id: "sc_r1",
      name: "pin1",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "p2",
      source_component_id: "sc_r1",
      name: "pin2",
      pin_number: 2,
    },
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "st_gnd",
      connected_source_port_ids: ["p2"],
      connected_source_net_ids: ["net_gnd"],
    },
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "sim-vs.0",
      is_dc_source: true,
      positive_source_port_id: "p1",
      negative_source_port_id: "p2",
      voltage: 5,
    },
    {
      type: "simulation_voltage_probe",
      simulation_voltage_probe_id: "vp_out",
      name: "VOUT",
      signal_input_source_port_id: "p1",
    },
    {
      type: "simulation_experiment",
      simulation_experiment_id: "exp_dc",
      name: "dc_sweep_v",
      experiment_type: "spice_dc_sweep",
      dc_sweep_voltage_source_id: "sim-vs.0",
      dc_sweep_start: 0,
      dc_sweep_stop: 5,
      dc_sweep_step: 1,
      dc_sweep_unit: "V",
    },
  ]

  const spice = circuitJsonToSpice(circuitJson).toSpiceString()
  expect(spice).toContain("Vsim_vs_0 VOUT 0 DC 5")
  expect(spice).toContain(".dc Vsim_vs_0 0 5 1")

  const sim = new Simulation()
  await sim.start()
  sim.setNetList(spice)
  const result = await sim.runSim()

  expect(sim.getError()).toEqual([])
  const voutSeries = result.data?.find(
    (d) => d.name.toLowerCase() === "v(vout)",
  )
  expect(voutSeries).toBeDefined()
  expect(voutSeries!.values).toEqual([0, 1, 2, 3, 4, 5])
})

test("DC sweep sanitizes hyphenated current source IDs and AC source IDs consistently", async () => {
  const dcCircuit: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "sc_r1",
      name: "R1",
      ftype: "simple_resistor",
      resistance: 1000,
    },
    {
      type: "source_port",
      source_port_id: "p1",
      source_component_id: "sc_r1",
      name: "pin1",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "p2",
      source_component_id: "sc_r1",
      name: "pin2",
      pin_number: 2,
    },
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "st_gnd",
      connected_source_port_ids: ["p2"],
      connected_source_net_ids: ["net_gnd"],
    },
    {
      type: "simulation_current_source",
      simulation_current_source_id: "sim-cs-1",
      is_dc_source: true,
      positive_source_port_id: "p2",
      negative_source_port_id: "p1",
      current: 0.001,
    },
    {
      type: "simulation_voltage_probe",
      simulation_voltage_probe_id: "vp_out",
      name: "VOUT",
      signal_input_source_port_id: "p1",
    },
    {
      type: "simulation_experiment",
      simulation_experiment_id: "exp_dc_i",
      name: "dc_sweep_i",
      experiment_type: "spice_dc_sweep",
      dc_sweep_current_source_id: "sim-cs-1",
      dc_sweep_start: 0,
      dc_sweep_stop: 0.002,
      dc_sweep_step: 0.001,
      dc_sweep_unit: "A",
    },
  ]

  const spice = circuitJsonToSpice(dcCircuit).toSpiceString()
  expect(spice).toContain("Isim_cs_1 0 VOUT DC 0.001")
  expect(spice).toContain(".dc Isim_cs_1 0 0.002 0.001")

  const sim = new Simulation()
  await sim.start()
  sim.setNetList(spice)
  const result = await sim.runSim()

  expect(sim.getError()).toEqual([])
  const voutSeries = result.data?.find(
    (d) => d.name.toLowerCase() === "v(vout)",
  )
  expect(voutSeries).toBeDefined()
  expect(voutSeries!.values[0]).toBeCloseTo(0, 6)
  expect(voutSeries!.values[1]).toBeCloseTo(1, 6)
  expect(voutSeries!.values[2]).toBeCloseTo(2, 6)

  const acCircuit: AnyCircuitElement[] = [
    ...dcCircuit.slice(0, 5),
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "ac-vs-1",
      is_dc_source: false,
      terminal1_source_port_id: "p1",
      terminal2_source_port_id: "p2",
      wave_shape: "sinewave",
      voltage: 3.3,
      frequency: 1000,
    },
    {
      type: "simulation_current_source",
      simulation_current_source_id: "ac-cs-1",
      is_dc_source: false,
      terminal1_source_port_id: "p2",
      terminal2_source_port_id: "p1",
      wave_shape: "square",
      current: 0.002,
      frequency: 1000,
    },
  ]

  const acSpice = circuitJsonToSpice(acCircuit).toSpiceString()
  expect(acSpice).toContain("Vac_vs_1 N1 0 SIN(0 3.3 1000 0 0 0)")
  expect(acSpice).toContain("Iac_cs_1 0 N1 PULSE(")
})
