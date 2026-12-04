import { expect, test } from "bun:test"
import type { AnyCircuitElement, SourcePort } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { Simulation } from "eecircuit-engine"

function potentiometer({
  name = "P1",
  position,
  tiedTo = 3,
  pins = [2, 1, 3],
  identity = "name",
}: {
  name?: string
  position?: number
  tiedTo?: 1 | 3 | "all" | "none"
  pins?: number[]
  identity?: "name" | "hint" | "number"
} = {}): AnyCircuitElement[] {
  const component = {
    type: "source_component" as const,
    ftype: "simple_potentiometer" as const,
    source_component_id: name,
    name,
    max_resistance: 100_000,
  }
  const ports = pins.map(
    (pin): SourcePort => ({
      type: "source_port",
      source_component_id: name,
      source_port_id: `${name}_${pin}`,
      name: identity === "name" ? `pin${pin}` : "terminal",
      pin_number: identity === "number" ? pin : undefined,
      port_hints:
        identity === "hint" ? [pin === 2 ? "wiper" : `pin${pin}`] : undefined,
    }),
  )
  const connectedPins = tiedTo === "all" ? [1, 2, 3] : [2, tiedTo]
  return [
    component,
    ...ports,
    ...(position === undefined
      ? []
      : [
          {
            type: "simulation_potentiometer" as const,
            simulation_potentiometer_id: `setting_${name}`,
            source_component_id: name,
            wiper_position: position,
          },
        ]),
    ...(tiedTo === "none"
      ? []
      : [
          {
            type: "source_trace" as const,
            source_trace_id: `${name}_tie`,
            connected_source_port_ids: connectedPins.map(
              (pin) => `${name}_${pin}`,
            ),
            connected_source_net_ids: [],
          },
        ]),
  ]
}

function probe(name: string, portId: string): AnyCircuitElement {
  return {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: name,
    name,
    signal_input_source_port_id: portId,
  }
}

test("wiper identity survives port reordering by name, number, or hint", () => {
  for (const identity of ["name", "number", "hint"] as const) {
    for (const pins of [
      [1, 2, 3],
      [2, 1, 3],
    ]) {
      for (const tiedTo of [1, 3] as const) {
        const spice = circuitJsonToSpice([
          ...potentiometer({ identity, pins, position: 0.25, tiedTo }),
          probe("A", "P1_1"),
          probe("B", "P1_3"),
        ]).toSpiceString()
        expect(spice).toContain(`RP1 A B ${tiedTo === 1 ? "75K" : "25K"}`)
      }
    }
  }
})

test("each knob setting applies only to its referenced potentiometer", () => {
  const spice = circuitJsonToSpice([
    ...potentiometer({ name: "P1", position: 0.25 }),
    ...potentiometer({ name: "P2", position: 0.75 }),
  ]).toSpiceString()
  expect(spice).toMatch(/^RP1 .* 25K$/m)
  expect(spice).toMatch(/^RP2 .* 75K$/m)
})

test("the default setting is halfway and a fully bypassed track adds no element", () => {
  expect(circuitJsonToSpice(potentiometer()).toSpiceString()).toMatch(
    /^RP1 .* 50K$/m,
  )
  const shorted = circuitJsonToSpice(potentiometer({ tiedTo: "all" }))
  expect(shorted.components).toHaveLength(0)
  expect(shorted.metadataComments).toHaveLength(0)
})

test("the export identifies a skipped potentiometer and explains why", () => {
  expect(
    circuitJsonToSpice(potentiometer({ tiedTo: "none" })).toSpiceString(),
  ).toContain(
    "* Skipped potentiometer P1: this model requires the wiper to be wired to an end pin.",
  )
  expect(
    circuitJsonToSpice(
      potentiometer({ pins: [1, 2], tiedTo: "none" }),
    ).toSpiceString(),
  ).toContain("* Skipped potentiometer P1: expected three identifiable pins")
})

test("parallel closed contacts conduct in AC analysis", async () => {
  const netlist = circuitJsonToSpice([
    ...potentiometer({ name: "P1", position: 0 }),
    ...potentiometer({ name: "P2", position: 0 }),
    ...[1, 3].map((pin) => ({
      type: "source_trace" as const,
      source_trace_id: `parallel_${pin}`,
      connected_source_port_ids: [`P1_${pin}`, `P2_${pin}`],
      connected_source_net_ids: [],
    })),
    probe("IN", "P1_1"),
    probe("OUT", "P1_3"),
  ])
  expect(netlist.components).toHaveLength(2)
  const spice = [
    "Parallel closed potentiometers",
    "Vtest IN 0 DC 0 AC 1",
    ...netlist.components.map((component) => component.toSpiceString()),
    "Rload OUT 0 1000",
    ".ac lin 3 10 1000",
    ".end",
  ].join("\n")
  const simulation = new Simulation()
  await simulation.start()
  simulation.setNetList(spice)
  const result = await simulation.runSim()
  if (result.dataType !== "complex") throw new Error("Expected AC voltages")
  const output = result.data.find(
    (entry) => entry.name.toLowerCase() === "v(out)",
  )
  if (!output) throw new Error("Missing AC output voltage")
  expect(output.values).toHaveLength(3)
  for (const voltage of output.values) {
    expect(voltage.real).toBeCloseTo(1, 6)
    expect(voltage.img).toBeCloseTo(0, 6)
  }
})
