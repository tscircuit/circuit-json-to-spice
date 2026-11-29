import { expect, test } from "bun:test"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

test.each([
  {
    label: "starts_closed with opens_at",
    schedule: { starts_closed: true, opens_at: 0.002 },
    expectedControl: "VCTRL_SW1 NCTRL_SW1 0 PWL(0 5 0.002 5 0.002000002 0)",
  },
  {
    label: "one-shot closes_at without re-opening",
    schedule: { starts_closed: false, closes_at: 0.001 },
    expectedControl: "VCTRL_SW1 NCTRL_SW1 0 PWL(0 0 0.001 0 0.001000001 5)",
  },
  {
    label: "closes_at followed by opens_at",
    schedule: { starts_closed: false, closes_at: 0.001, opens_at: 0.003 },
    expectedControl:
      "VCTRL_SW1 NCTRL_SW1 0 PWL(0 0 0.001 0 0.001000001 5 0.003 5 0.003000003 0)",
  },
  {
    label: "starts_closed with opens_at followed by closes_at",
    schedule: { starts_closed: true, opens_at: 0.001, closes_at: 0.003 },
    expectedControl:
      "VCTRL_SW1 NCTRL_SW1 0 PWL(0 5 0.001 5 0.001000001 0 0.003 0 0.003000003 5)",
  },
])(
  "emits non-periodic SPICE PWL control for $label",
  ({ schedule, expectedControl }) => {
    const netlist = circuitJsonToSpice([
      {
        type: "source_component",
        source_component_id: "sw1",
        name: "SW1",
        ftype: "simple_switch",
      },
      ...["pin1", "pin2"].map((portName, index) => ({
        type: "source_port" as const,
        source_port_id: `sw1_${portName}`,
        source_component_id: "sw1",
        name: portName,
        pin_number: index + 1,
      })),
      {
        type: "simulation_switch",
        simulation_switch_id: "sim_sw1",
        source_component_id: "sw1",
        ...schedule,
      },
    ])

    expect(netlist.toSpiceString()).toContain(expectedControl)
  },
)
