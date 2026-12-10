import { expect, test } from "bun:test"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { renderSpiceSimulation } from "tests/fixtures/render-spice-simulation"
import { Circuit } from "tscircuit"

test("SEPIC feedback voltage with the P1 wiper tied to pin 3", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <voltagesource
        name="VTEST"
        voltage="24V"
        schX={-6}
        connections={{ pin1: "net.VOUT", pin2: "net.GND" }}
      />
      <resistor
        name="R8"
        resistance="20k"
        schX={-3}
        connections={{ pin1: "net.VOUT", pin2: "net.ADJ" }}
      />
      <potentiometer
        name="P1"
        maxResistance="100k"
        pinVariant="three_pin"
        connections={{ pin1: "net.ADJ", pin2: "net.FB", pin3: "net.FB" }}
      />
      <resistor
        name="R9"
        resistance="6.65k"
        schX={3}
        connections={{ pin1: "net.FB", pin2: "net.GND" }}
      />
      <voltageprobe name="VOUT" connectsTo="net.VOUT" schX={-4.5} schY={2} />
      <voltageprobe name="FB" connectsTo="net.FB" schX={1.5} schY={2} />
    </board>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()
  const trimmer = circuitJson.find(
    (element) => element.type === "source_component" && element.name === "P1",
  )
  expect(trimmer).toMatchObject({
    ftype: "simple_potentiometer",
    max_resistance: 100_000,
    pin_variant: "three_pin",
  })
  const feedbackVolts = []
  for (const position of [0, 0.5, 1]) {
    const netlist = circuitJsonToSpice(
      circuitJson.map((element) =>
        element === trimmer
          ? { ...element, sim_wiper_position: position }
          : element,
      ),
    )
    netlist.analysisCommand = ".op"
    const simulation = new Simulation()
    await simulation.start()
    simulation.setNetList(netlist.toSpiceString())
    const result = await simulation.runSim()
    const voltageAt = (node: string) =>
      result.data.find((entry) => entry.name.toLowerCase() === `v(${node})`)
        ?.values[0]
    expect(voltageAt("vout")).toBeCloseTo(24, 3)
    const feedback = voltageAt("fb")
    if (typeof feedback !== "number")
      throw new Error("Missing DC feedback voltage")
    feedbackVolts.push(Number(feedback.toFixed(4)))
    if (position === 1) {
      netlist.tranCommand = ".tran 1u 10u"
      netlist.printStatements.push(".PRINT TRAN V(VOUT) V(FB)")
      await expect(
        renderSpiceSimulation({
          circuitJson,
          spice: netlist.toSpiceString(),
          name: "P1 at maximum resistance (100 kΩ) — expected FB = 1.26 V with VOUT = 24 V",
        }),
      ).toMatchSvgSnapshot(import.meta.path)
    }
  }
  // With P1 present, V(FB) should be 5.9887 V, 2.0822 V and 1.2602 V.
  expect(feedbackVolts).toMatchInlineSnapshot(`
    [
      5.9887,
      2.0822,
      1.2602,
    ]
  `)
}, 15_000)
