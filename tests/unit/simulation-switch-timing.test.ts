import { expect, test } from "bun:test"
import type { AnyCircuitElement, SimulationSwitch } from "circuit-json"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { buildSimulationSwitchControlValue } from "lib/processors/helpers"

const createSwitchCircuit = (
  simSwitch: Omit<
    SimulationSwitch,
    "type" | "simulation_switch_id" | "source_component_id"
  >,
): AnyCircuitElement[] => [
  {
    type: "source_component",
    source_component_id: "RLOAD",
    name: "R1",
    ftype: "simple_resistor",
    resistance: 1000,
  } as AnyCircuitElement,
  {
    type: "source_component",
    source_component_id: "SW1",
    name: "SW1",
    ftype: "simple_switch",
  } as AnyCircuitElement,
  {
    type: "source_net",
    source_net_id: "net_gnd",
    name: "GND",
    member_source_group_ids: [],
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
    type: "source_port",
    source_port_id: "RLOAD_pin1",
    source_component_id: "RLOAD",
    name: "pin1",
    pin_number: 1,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "RLOAD_pin2",
    source_component_id: "RLOAD",
    name: "pin2",
    pin_number: 2,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "SW1_pin1",
    source_component_id: "SW1",
    name: "pin1",
    pin_number: 1,
  } as AnyCircuitElement,
  {
    type: "source_port",
    source_port_id: "SW1_pin2",
    source_component_id: "SW1",
    name: "pin2",
    pin_number: 2,
  } as AnyCircuitElement,
  {
    type: "source_trace",
    source_trace_id: "trace_vout",
    connected_source_port_ids: ["RLOAD_pin1", "SW1_pin2"],
    connected_source_net_ids: ["net_vout"],
  } as AnyCircuitElement,
  {
    type: "source_trace",
    source_trace_id: "trace_gnd",
    connected_source_port_ids: ["RLOAD_pin2"],
    connected_source_net_ids: ["net_gnd"],
  } as AnyCircuitElement,
  {
    type: "source_trace",
    source_trace_id: "trace_vin",
    connected_source_port_ids: ["SW1_pin1"],
    connected_source_net_ids: ["net_vin"],
  } as AnyCircuitElement,
  {
    type: "simulation_switch",
    simulation_switch_id: "switch_SW1",
    source_component_id: "SW1",
    ...simSwitch,
  } as AnyCircuitElement,
]

async function sampleSwitchLoadVoltages(
  simSwitch: Omit<
    SimulationSwitch,
    "type" | "simulation_switch_id" | "source_component_id"
  >,
  sampleTimesSec: number[],
): Promise<number[]> {
  const netlist = circuitJsonToSpice(createSwitchCircuit(simSwitch))
  const lines = netlist.toSpiceString().split("\n")
  lines.pop()

  const switchLine = lines.find((line) => line.startsWith("SSW1"))
  if (!switchLine) throw new Error("Switch line not found in netlist")

  const [, vinNode, voutNode] = switchLine.trim().split(/\s+/)
  lines.push(`V1 ${vinNode} 0 5`)
  lines.push(".tran 5e-5 10e-3")
  lines.push(".END")

  const sim = new Simulation()
  await sim.start()
  sim.setNetList(lines.join("\n"))
  const result = await sim.runSim()

  const timeValues = result.data.find((entry) => entry.name === "time")
    ?.values as number[]
  const voutValues = result.data.find(
    (entry) => entry.name.toLowerCase() === `v(${voutNode!.toLowerCase()})`,
  )?.values as number[]

  if (!timeValues || !voutValues) {
    throw new Error("Missing transient waveform output from ngspice")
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
    return voutValues[bestIdx]!
  })
}

test("converts closes_at and opens_at from milliseconds to seconds in periodic mode", () => {
  expect(
    buildSimulationSwitchControlValue({
      type: "simulation_switch",
      simulation_switch_id: "sw1",
      switching_frequency: 1000,
      closes_at: 0.2,
      opens_at: 0.5,
      starts_closed: false,
    }),
  ).toBe("PULSE(0 5 0.0002 1n 1n 0.0003 0.001)")

  expect(
    buildSimulationSwitchControlValue({
      type: "simulation_switch",
      simulation_switch_id: "sw2",
      switching_frequency: 1000,
      opens_at: 0.2,
      closes_at: 0.5,
      starts_closed: true,
    }),
  ).toBe("PULSE(5 0 0.0002 1n 1n 0.0003 0.001)")
})

test("one-shot switch closes at closes_at (ms) and remains closed without oscillating", async () => {
  const control = buildSimulationSwitchControlValue({
    type: "simulation_switch",
    simulation_switch_id: "sw1",
    closes_at: 2,
    starts_closed: false,
  })
  expect(control).toBe("PWL(0 0 0.002 0 0.002000002 5)")

  const [beforeClose, afterClose, later, nearEnd] =
    await sampleSwitchLoadVoltages(
      { closes_at: 2, starts_closed: false },
      [0.0005, 0.0035, 0.0075, 0.0095],
    )

  expect(beforeClose).toBeLessThan(0.1)
  expect(afterClose).toBeGreaterThan(4.9)
  expect(later).toBeGreaterThan(4.9)
  expect(nearEnd).toBeGreaterThan(4.9)
})

test("normally-closed one-shot switch starts closed and opens at opens_at (ms)", async () => {
  const control = buildSimulationSwitchControlValue({
    type: "simulation_switch",
    simulation_switch_id: "sw1",
    opens_at: 2,
    starts_closed: true,
  })
  expect(control).toBe("PWL(0 5 0.002 5 0.002000002 0)")

  const [beforeOpen, afterOpen, later, nearEnd] =
    await sampleSwitchLoadVoltages(
      { opens_at: 2, starts_closed: true },
      [0.0005, 0.0035, 0.0075, 0.0095],
    )

  expect(beforeOpen).toBeGreaterThan(4.9)
  expect(afterOpen).toBeLessThan(0.1)
  expect(later).toBeLessThan(0.1)
  expect(nearEnd).toBeLessThan(0.1)
})

test("one-shot window switch closes at closes_at and opens at opens_at without repeating", async () => {
  const [beforeClose, whileClosed, afterOpen, nearEnd] =
    await sampleSwitchLoadVoltages(
      { closes_at: 2, opens_at: 5, starts_closed: false },
      [0.0005, 0.0035, 0.0075, 0.0095],
    )

  expect(beforeClose).toBeLessThan(0.1)
  expect(whileClosed).toBeGreaterThan(4.9)
  expect(afterOpen).toBeLessThan(0.1)
  expect(nearEnd).toBeLessThan(0.1)
})

test("normally-closed cutout window opens at opens_at and re-closes at closes_at", async () => {
  const [beforeOpen, whileOpen, afterReclose, nearEnd] =
    await sampleSwitchLoadVoltages(
      { opens_at: 2, closes_at: 5, starts_closed: true },
      [0.0005, 0.0035, 0.0075, 0.0095],
    )

  expect(beforeOpen).toBeGreaterThan(4.9)
  expect(whileOpen).toBeLessThan(0.1)
  expect(afterReclose).toBeGreaterThan(4.9)
  expect(nearEnd).toBeGreaterThan(4.9)
})
