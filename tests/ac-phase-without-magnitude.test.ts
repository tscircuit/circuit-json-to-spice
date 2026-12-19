import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { CurrentSourceCommand } from "lib/spice-commands/CurrentSourceCommand"
import { VoltageSourceCommand } from "lib/spice-commands/VoltageSourceCommand"

test("source commands default omitted AC magnitude to 1 when AC phase is set", () => {
  expect(
    new VoltageSourceCommand({
      name: "1",
      positiveNode: "N1",
      negativeNode: "0",
      acPhase: "45",
    }).toSpiceString(),
  ).toBe("V1 N1 0 AC 1 45")

  expect(
    new VoltageSourceCommand({
      name: "1",
      positiveNode: "N1",
      negativeNode: "0",
      acMagnitude: "2",
      acPhase: "45",
    }).toSpiceString(),
  ).toBe("V1 N1 0 AC 2 45")

  expect(
    new VoltageSourceCommand({
      name: "1",
      positiveNode: "N1",
      negativeNode: "0",
      acMagnitude: "2",
    }).toSpiceString(),
  ).toBe("V1 N1 0 AC 2")

  expect(
    new CurrentSourceCommand({
      name: "1",
      positiveNode: "N1",
      negativeNode: "0",
      acPhase: "90",
    }).toSpiceString(),
  ).toBe("I1 N1 0 AC 1 90")
})

test("circuitJsonToSpice keeps AC voltage and current sources that specify only ac_phase", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_net",
      source_net_id: "net_sig",
      name: "SIG",
      member_source_group_ids: [],
    },
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    },
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "v_phase_only",
      is_dc_source: false,
      terminal1_source_net_id: "net_sig",
      terminal2_source_net_id: "net_gnd",
      ac_phase: 45,
    } as AnyCircuitElement,
    {
      type: "simulation_current_source",
      simulation_current_source_id: "i_phase_only",
      is_dc_source: false,
      terminal1_source_net_id: "net_sig",
      terminal2_source_net_id: "net_gnd",
      ac_phase: 90,
    } as AnyCircuitElement,
  ]

  const spice = circuitJsonToSpice(circuitJson).toSpiceString()
  expect(spice).toContain("Vv_phase_only")
  expect(spice).toContain("AC 1 45")
  expect(spice).toContain("Ii_phase_only")
  expect(spice).toContain("AC 1 90")
})
