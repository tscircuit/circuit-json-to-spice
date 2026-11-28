import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

test("simple_transistor resolves c/b/e names, case-insensitive port_hints, and pin-ordered fallback", () => {
  const buildTransistorCircuit = (
    ports: Array<{
      source_port_id: string
      name: string
      pin_number: number
      port_hints?: string[]
    }>,
  ): AnyCircuitElement[] => [
    {
      type: "source_component",
      source_component_id: "comp_q1",
      name: "Q1",
      ftype: "simple_transistor",
      transistor_type: "npn",
    },
    ...ports.map((port) => ({
      type: "source_port" as const,
      source_component_id: "comp_q1",
      ...port,
    })),
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    },
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["q1_e"],
      connected_source_net_ids: ["net_gnd"],
    },
  ]

  const shorthandSpice = circuitJsonToSpice(
    buildTransistorCircuit([
      { source_port_id: "q1_c", name: "c", pin_number: 1 },
      { source_port_id: "q1_b", name: "b", pin_number: 2 },
      { source_port_id: "q1_e", name: "e", pin_number: 3 },
    ]),
  ).toSpiceString()
  expect(shorthandSpice).toContain("QQ1 N1 N2 0 NPN")

  const hintSpice = circuitJsonToSpice(
    buildTransistorCircuit([
      {
        source_port_id: "q1_e",
        name: "pin1",
        pin_number: 1,
        port_hints: ["EMITTER"],
      },
      {
        source_port_id: "q1_b",
        name: "pin2",
        pin_number: 2,
        port_hints: ["Base"],
      },
      {
        source_port_id: "q1_c",
        name: "pin3",
        pin_number: 3,
        port_hints: ["C"],
      },
    ]),
  ).toSpiceString()
  expect(hintSpice).toContain("QQ1 N2 N1 0 NPN")

  const fallbackSpice = circuitJsonToSpice(
    buildTransistorCircuit([
      { source_port_id: "q1_c", name: "pin1", pin_number: 1 },
      { source_port_id: "q1_b", name: "pin2", pin_number: 2 },
      { source_port_id: "q1_e", name: "pin3", pin_number: 3 },
    ]),
  ).toSpiceString()
  expect(fallbackSpice).toContain("QQ1 N1 N2 0 NPN")
})
