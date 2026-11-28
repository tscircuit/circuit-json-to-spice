import { expect, test } from "bun:test"
import type {
  AnyCircuitElement,
  SourcePort,
  SourceSimpleMosfet,
} from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

test("depletion MOSFETs emit signed VTO threshold voltages for NMOS and PMOS", () => {
  const buildDepletionMosfetCircuit = (
    channelType: "n" | "p",
  ): AnyCircuitElement[] => {
    const mosfet: SourceSimpleMosfet = {
      type: "source_component",
      source_component_id: "M1",
      name: "M1",
      ftype: "simple_mosfet",
      channel_type: channelType,
      mosfet_mode: "depletion",
    }
    const ports: SourcePort[] = (["drain", "gate", "source"] as const).map(
      (portName, index) => ({
        type: "source_port",
        source_port_id: `M1_${portName}`,
        source_component_id: "M1",
        name: portName,
        pin_number: index + 1,
      }),
    )
    return [mosfet, ...ports]
  }

  const nmosSpice = circuitJsonToSpice(
    buildDepletionMosfetCircuit("n"),
  ).toSpiceString()
  const pmosSpice = circuitJsonToSpice(
    buildDepletionMosfetCircuit("p"),
  ).toSpiceString()

  expect(nmosSpice).toContain(".MODEL NMOS_DEPLETION NMOS (VTO=-1 KP=0.1)")
  expect(pmosSpice).toContain(".MODEL PMOS_DEPLETION PMOS (VTO=1 KP=0.1)")
})
