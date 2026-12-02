import { expect, test } from "bun:test"
import type { SourceSimplePotentiometer } from "circuit-json"
import { processTiedWiperPotentiometer } from "lib/processors/tied-wiper-potentiometer"

const trimmer: SourceSimplePotentiometer = {
  type: "source_component",
  ftype: "simple_potentiometer",
  source_component_id: "pot1",
  name: "P1",
  max_resistance: 100_000,
}

test("tying the wiper to pin 1 leaves the track towards pin 3 active", () => {
  const nodes = ["A", "A", "B"]
  const atQuarter = processTiedWiperPotentiometer({
    component: { ...trimmer, sim_wiper_position: 0.25 },
    nodes,
  })
  expect(atQuarter?.toSpiceString()).toBe("RP1 A B 75K")
  expect(
    processTiedWiperPotentiometer({
      component: trimmer,
      nodes,
    })?.toSpiceString(),
  ).toBe("RP1 A B 50K")
})

test("a fully shorted potentiometer adds no element", () => {
  expect(
    processTiedWiperPotentiometer({
      component: trimmer,
      nodes: ["A", "A", "A"],
    }),
  ).toBeNull()
})
