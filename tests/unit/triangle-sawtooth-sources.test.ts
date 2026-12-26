import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

const createVoltageSourceCircuit = (
  waveShape: "triangle" | "sawtooth",
  extra: Record<string, unknown> = {},
): AnyCircuitElement[] => [
  {
    type: "source_component",
    source_component_id: "R1",
    name: "R1",
    ftype: "simple_resistor",
    resistance: 1000,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "R1_pin1",
    source_component_id: "R1",
    name: "pin1",
    pin_number: 1,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "R1_pin2",
    source_component_id: "R1",
    name: "pin2",
    pin_number: 2,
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
    source_trace_id: "trace_vout",
    connected_source_port_ids: ["R1_pin1"],
    connected_source_net_ids: ["net_vout"],
  } as AnyCircuitElement,
  {
    type: "source_trace",
    source_trace_id: "trace_gnd",
    connected_source_port_ids: ["R1_pin2"],
    connected_source_net_ids: ["net_gnd"],
  } as AnyCircuitElement,
  {
    type: "simulation_voltage_source",
    simulation_voltage_source_id: "V1",
    is_dc_source: false,
    terminal1_source_port_id: "R1_pin1",
    terminal2_source_port_id: "R1_pin2",
    wave_shape: waveShape,
    voltage: 5,
    frequency: 1000,
    ...extra,
  } as AnyCircuitElement,
  {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: "probe_out",
    name: "OUT",
    signal_input_source_port_id: "R1_pin1",
  } as AnyCircuitElement,
  {
    type: "simulation_experiment",
    simulation_experiment_id: "exp1",
    experiment_type: "spice_transient_analysis",
    time_per_step: 0.01,
    end_time_ms: 2,
  } as AnyCircuitElement,
]

const createCurrentSourceCircuit = (
  waveShape: "triangle" | "sawtooth",
): AnyCircuitElement[] => [
  {
    type: "source_component",
    source_component_id: "R1",
    name: "R1",
    ftype: "simple_resistor",
    resistance: 1,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "R1_pin1",
    source_component_id: "R1",
    name: "pin1",
    pin_number: 1,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "R1_pin2",
    source_component_id: "R1",
    name: "pin2",
    pin_number: 2,
  } as AnyCircuitElement,
  {
    type: "source_net",
    source_net_id: "net_out",
    name: "OUT",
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
    source_trace_id: "trace_out",
    connected_source_port_ids: ["R1_pin1"],
    connected_source_net_ids: ["net_out"],
  } as AnyCircuitElement,
  {
    type: "source_trace",
    source_trace_id: "trace_gnd",
    connected_source_port_ids: ["R1_pin2"],
    connected_source_net_ids: ["net_gnd"],
  } as AnyCircuitElement,
  {
    type: "simulation_current_source",
    simulation_current_source_id: "I1",
    is_dc_source: false,
    terminal1_source_port_id: "R1_pin2",
    terminal2_source_port_id: "R1_pin1",
    wave_shape: waveShape,
    current: 1,
    peak_to_peak_current: 2,
    frequency: 1000,
  } as AnyCircuitElement,
  {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: "probe_out",
    name: "OUT",
    signal_input_source_port_id: "R1_pin1",
  } as AnyCircuitElement,
  {
    type: "simulation_experiment",
    simulation_experiment_id: "exp1",
    experiment_type: "spice_transient_analysis",
    time_per_step: 0.01,
    end_time_ms: 2,
  } as AnyCircuitElement,
]

async function sampleNodeVoltages(
  spice: string,
  nodeName: string,
  sampleTimesSec: number[],
): Promise<number[]> {
  const sim = new Simulation()
  await sim.start()
  sim.setNetList(spice)
  const result = await sim.runSim()

  const timeValues = result.data.find((entry) => entry.name === "time")
    ?.values as number[]
  const nodeValues = result.data.find(
    (entry) => entry.name.toLowerCase() === `v(${nodeName.toLowerCase()})`,
  )?.values as number[]

  if (!timeValues || !nodeValues) {
    throw new Error(`Missing waveform data for v(${nodeName})`)
  }

  return sampleTimesSec.map((target) => {
    let bestIdx = 0
    let bestDiff = Number.POSITIVE_INFINITY
    for (let i = 0; i < timeValues.length; i++) {
      const diff = Math.abs(timeValues[i]! - target)
      if (diff < bestDiff) {
        bestDiff = diff
        bestIdx = i
      }
    }
    return nodeValues[bestIdx]!
  })
}

test("triangle voltage source emits symmetric ramp PULSE and simulates accurately in ngspice", async () => {
  const spice = circuitJsonToSpice(
    createVoltageSourceCircuit("triangle"),
  ).toSpiceString()

  expect(spice).toContain("VV1 OUT 0 PULSE(0 5 0 499.999u 499.999u 1n 1m)")

  const [v250u, v500u, v750u, v1000u] = await sampleNodeVoltages(
    spice,
    "OUT",
    [0.00025, 0.0005, 0.00075, 0.001],
  )
  expect(v250u).toBeCloseTo(2.5, 1)
  expect(v500u).toBeCloseTo(5.0, 1)
  expect(v750u).toBeCloseTo(2.5, 1)
  expect(v1000u).toBeCloseTo(0.0, 1)
})

test("sawtooth voltage source emits linear ramp PULSE and simulates accurately in ngspice", async () => {
  const spice = circuitJsonToSpice(
    createVoltageSourceCircuit("sawtooth"),
  ).toSpiceString()

  expect(spice).toContain("VV1 OUT 0 PULSE(0 5 0 999.998u 1n 1n 1m)")

  const [v250u, v500u, v950u, v1050u] = await sampleNodeVoltages(
    spice,
    "OUT",
    [0.00025, 0.0005, 0.00095, 0.00105],
  )
  expect(v250u).toBeCloseTo(1.25, 1)
  expect(v500u).toBeCloseTo(2.5, 1)
  expect(v950u).toBeCloseTo(4.75, 1)
  expect(v1050u).toBeCloseTo(0.25, 1)
})

test("triangle and sawtooth current sources preserve DC offset and simulate accurately", async () => {
  const triSpice = circuitJsonToSpice(
    createCurrentSourceCircuit("triangle"),
  ).toSpiceString()
  expect(triSpice).toContain("II1 0 OUT PULSE(1 3 0 499.999u 499.999u 1n 1m)")

  const [triMidRise, triPeak, triMidFall] = await sampleNodeVoltages(
    triSpice,
    "OUT",
    [0.00025, 0.0005, 0.00075],
  )
  expect(triMidRise).toBeCloseTo(2.0, 1)
  expect(triPeak).toBeCloseTo(3.0, 1)
  expect(triMidFall).toBeCloseTo(2.0, 1)

  const sawSpice = circuitJsonToSpice(
    createCurrentSourceCircuit("sawtooth"),
  ).toSpiceString()
  expect(sawSpice).toContain("II1 0 OUT PULSE(1 3 0 999.998u 1n 1n 1m)")

  const [sawMid, sawTop, sawReset] = await sampleNodeVoltages(
    sawSpice,
    "OUT",
    [0.0005, 0.00095, 0.00105],
  )
  expect(sawMid).toBeCloseTo(2.0, 1)
  expect(sawTop).toBeCloseTo(2.9, 1)
  expect(sawReset).toBeCloseTo(1.1, 1)
})
