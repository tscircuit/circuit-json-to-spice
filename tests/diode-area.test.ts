import { expect, test } from "bun:test"
import { Simulation } from "eecircuit-engine"
import { DiodeCommand } from "lib/spice-commands/DiodeCommand"

test("DiodeCommand emits AREA= keyword accepted by ngspice", async () => {
  const diodeLine = new DiodeCommand({
    name: "1",
    positiveNode: "N1",
    negativeNode: "0",
    model: "DMOD",
    area: "2",
  }).toSpiceString()

  expect(diodeLine).toBe("D1 N1 0 DMOD AREA=2")
  expect(
    new DiodeCommand({
      name: "1",
      positiveNode: "N1",
      negativeNode: "0",
      model: "DMOD",
    }).toSpiceString(),
  ).toBe("D1 N1 0 DMOD")

  const sim = new Simulation()
  await sim.start()
  sim.setNetList(
    `* diode area test\nV1 N1 0 DC 1\n${diodeLine}\n.MODEL DMOD D\n.op\n.end`,
  )
  await sim.runSim()
  expect(sim.getError()).toEqual([])
})
