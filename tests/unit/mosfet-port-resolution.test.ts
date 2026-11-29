import { describe, expect, test } from "bun:test"
import type { AnyCircuitElement, SourcePort } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

const createMosfetCircuit = (
  ports: Array<
    Pick<SourcePort, "source_port_id" | "name" | "pin_number" | "port_hints">
  >,
): AnyCircuitElement[] => {
  const elements: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "comp_q1",
      name: "Q1",
      ftype: "simple_mosfet",
      channel_type: "n",
      mosfet_mode: "enhancement",
    },
    {
      type: "source_component",
      source_component_id: "comp_r1",
      name: "R1",
      ftype: "simple_resistor",
      resistance: 1000,
    },
    {
      type: "source_port",
      source_port_id: "port_r1_1",
      source_component_id: "comp_r1",
      name: "pin1",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "port_r1_2",
      source_component_id: "comp_r1",
      name: "pin2",
      pin_number: 2,
    },
  ]

  for (const port of ports) {
    elements.push({
      type: "source_port",
      source_component_id: "comp_q1",
      ...port,
    })
  }

  return elements
}

describe("simple_mosfet port resolution", () => {
  test("resolves shorthand d/g/s port names regardless of pin order", () => {
    const circuitJson: AnyCircuitElement[] = [
      ...createMosfetCircuit([
        { source_port_id: "port_g", name: "g", pin_number: 1 },
        { source_port_id: "port_d", name: "d", pin_number: 2 },
        { source_port_id: "port_s", name: "s", pin_number: 3 },
      ]),
      {
        type: "source_net",
        source_net_id: "net_gnd",
        name: "GND",
        member_source_group_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_drain",
        connected_source_port_ids: ["port_d", "port_r1_1"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_gate",
        connected_source_port_ids: ["port_g", "port_r1_2"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_source",
        connected_source_port_ids: ["port_s"],
        connected_source_net_ids: ["net_gnd"],
      },
    ]

    const spice = circuitJsonToSpice(circuitJson).toSpiceString()
    expect(spice).toContain("MQ1 N1 N2 0 0 NMOS_ENHANCEMENT")
  })

  test("resolves case-insensitive port_hints including shorthand D/G/S", () => {
    const circuitJson: AnyCircuitElement[] = [
      ...createMosfetCircuit([
        {
          source_port_id: "port_1",
          name: "pin1",
          pin_number: 1,
          port_hints: ["1", "GATE"],
        },
        {
          source_port_id: "port_2",
          name: "pin2",
          pin_number: 2,
          port_hints: ["2", "D"],
        },
        {
          source_port_id: "port_3",
          name: "pin3",
          pin_number: 3,
          port_hints: ["3", "Source"],
        },
      ]),
      {
        type: "source_net",
        source_net_id: "net_gnd",
        name: "GND",
        member_source_group_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_drain",
        connected_source_port_ids: ["port_2", "port_r1_1"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_gate",
        connected_source_port_ids: ["port_1", "port_r1_2"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_source",
        connected_source_port_ids: ["port_3"],
        connected_source_net_ids: ["net_gnd"],
      },
    ]

    const spice = circuitJsonToSpice(circuitJson).toSpiceString()
    expect(spice).toContain("MQ1 N1 N2 0 0 NMOS_ENHANCEMENT")
  })

  test("falls back to pin-ordered ports when semantic names and hints are absent", () => {
    const circuitJson: AnyCircuitElement[] = [
      ...createMosfetCircuit([
        { source_port_id: "port_3", name: "pin3", pin_number: 3 },
        { source_port_id: "port_1", name: "pin1", pin_number: 1 },
        { source_port_id: "port_2", name: "pin2", pin_number: 2 },
      ]),
      {
        type: "source_net",
        source_net_id: "net_gnd",
        name: "GND",
        member_source_group_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_drain",
        connected_source_port_ids: ["port_1", "port_r1_1"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_gate",
        connected_source_port_ids: ["port_2", "port_r1_2"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_source",
        connected_source_port_ids: ["port_3"],
        connected_source_net_ids: ["net_gnd"],
      },
    ]

    const spice = circuitJsonToSpice(circuitJson).toSpiceString()
    expect(spice).toContain("MQ1 N1 N2 0 0 NMOS_ENHANCEMENT")
  })

  test("resolves an explicit 4th substrate/body/bulk port instead of tying it to source", () => {
    const circuitJson: AnyCircuitElement[] = [
      ...createMosfetCircuit([
        { source_port_id: "port_d", name: "d", pin_number: 1 },
        { source_port_id: "port_g", name: "g", pin_number: 2 },
        { source_port_id: "port_s", name: "s", pin_number: 3 },
        {
          source_port_id: "port_b",
          name: "pin4",
          pin_number: 4,
          port_hints: ["BULK"],
        },
      ]),
      {
        type: "source_net",
        source_net_id: "net_gnd",
        name: "GND",
        member_source_group_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_drain",
        connected_source_port_ids: ["port_d", "port_r1_1"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_gate",
        connected_source_port_ids: ["port_g", "port_r1_2"],
        connected_source_net_ids: [],
      },
      {
        type: "source_trace",
        source_trace_id: "trace_body",
        connected_source_port_ids: ["port_b"],
        connected_source_net_ids: ["net_gnd"],
      },
    ]

    const netlist = circuitJsonToSpice(circuitJson)
    const spice = netlist.toSpiceString()
    expect(spice).toContain("MQ1 N1 N2 N3 0 NMOS_ENHANCEMENT")
    const mosfetComponent = netlist.components.find((c) => c.name === "Q1")
    expect(mosfetComponent?.nodes).toEqual(["N1", "N2", "N3", "0"])
  })
})
