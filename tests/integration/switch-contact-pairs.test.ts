import { expect, test } from "bun:test"
import type { AnyCircuitElement, SourcePort } from "circuit-json"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

const switchPorts = [1, 2, 3, 4].map(
  (pin_number): SourcePort => ({
    type: "source_port",
    source_component_id: "sw",
    source_port_id: `p${pin_number}`,
    name: `pin${pin_number}`,
    pin_number,
  }),
)

const pairedContacts = [
  ["p4", "p3"],
  ["p2", "p1"],
]

const switchCircuit = (
  groups?: string[][],
  interchangeable = true,
): AnyCircuitElement[] => [
  {
    type: "source_component",
    source_component_id: "sw",
    name: "SW1",
    ftype: "simple_switch",
    are_pins_interchangeable: interchangeable,
    internally_connected_source_port_ids: groups,
  },
  ...switchPorts,
]

test.each([{ starts_closed: true }, { starts_closed: false }])(
  "a four-leg SPST spans both contacts when starts_closed is $starts_closed",
  async ({ starts_closed }) => {
    const netlist = circuitJsonToSpice([
      ...switchCircuit(pairedContacts),
      {
        type: "simulation_switch",
        simulation_switch_id: "control",
        source_component_id: "sw",
        starts_closed,
      },
    ])
    expect(netlist.toSpiceString()).toContain(
      `VCTRL_SW1 NCTRL_SW1 0 DC ${starts_closed ? 5 : 0}`,
    )
    // Drive one physical pair and load the other, independently of the
    // terminals that the generated switch actually selected.
    const lines = netlist.toSpiceString().split("\n")
    lines.pop()
    lines.push("Vin N1 0 5", "Rload N2 0 1k", ".op", ".END")

    const simulation = new Simulation()
    await simulation.start()
    simulation.setNetList(lines.join("\n"))
    const result = await simulation.runSim()
    const output = result.data.find((sample) => sample.name === "v(n2)")
    const switchResistance = starts_closed ? 0.1 : 1e9
    expect(output?.values[0]).toBeCloseTo(
      (5 * 1000) / (1000 + switchResistance),
      7,
    )

    expect(netlist.toSpiceString()).toContain("SSW1 N1 N2 NCTRL_SW1 0 SW_SW1")
    expect(
      netlist.components.find((part) => part.name === "SW1")?.nodes,
    ).toEqual(["N1", "N2", "NCTRL_SW1", "0"])
  },
)

test("keep the first two pins when they already span both contacts", () => {
  const netlist = circuitJsonToSpice(
    switchCircuit([
      ["p2", "p4"],
      ["p1", "p3"],
    ]),
  )
  expect(netlist.toSpiceString()).toContain("SSW1 N1 N2 NCTRL_SW1 0 SW_SW1")
})

test("external wiring does not identify internal switch contacts", () => {
  const netlist = circuitJsonToSpice([
    ...switchCircuit(),
    {
      type: "source_trace",
      source_trace_id: "tie",
      connected_source_port_ids: ["p1", "p2"],
      connected_source_net_ids: [],
    },
  ])
  expect(netlist.toSpiceString()).toContain("SSW1 N1 N1 NCTRL_SW1 0 SW_SW1")
})

test("preserve pin order for incomplete, overlapping or non-SPST contacts", () => {
  for (const circuit of [
    switchCircuit([["p1", "p2"]]),
    switchCircuit([
      ["p1", "p2"],
      ["p2", "p4"],
    ]),
    switchCircuit([
      ["p1", "p2"],
      ["p3", "other"],
    ]),
    switchCircuit(pairedContacts, false),
  ]) {
    expect(circuitJsonToSpice(circuit).toSpiceString()).toContain(
      "SSW1 N1 N1 NCTRL_SW1 0 SW_SW1",
    )
  }
})
