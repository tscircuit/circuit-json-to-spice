import { expect, test } from "bun:test"
import { su } from "@tscircuit/circuit-json-util"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { Circuit } from "tscircuit"

test("simulates 3-pin potentiometer divider across wiper positions and tapers without singular matrix", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <voltagesource
        name="VIN"
        voltage="10V"
        connections={{ pin1: "net.IN", pin2: "net.GND" }}
      />
      <potentiometer
        name="RV1"
        maxResistance="100k"
        pinVariant="three_pin"
        connections={{
          pin1: "net.GND",
          pin2: "net.OUT",
          pin3: "net.IN",
        }}
      />
      <voltageprobe name="OUT" connectsTo="net.OUT" />
    </board>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()
  const potId = su(circuitJson)
    .source_component.list()
    .find((comp) => comp.name === "RV1")?.source_component_id

  const runOperatingPoint = async (position: number, taper: string) => {
    const netlist = circuitJsonToSpice(
      circuitJson.map((element) =>
        "source_component_id" in element &&
        element.source_component_id === potId &&
        element.type === "source_component"
          ? { ...element, sim_wiper_position: position, taper }
          : element,
      ),
    )
    netlist.analysisCommand = ".op"
    const sim = new Simulation()
    await sim.start()
    sim.setNetList(netlist.toSpiceString())
    const simResult = await sim.runSim()
    const outVoltage = simResult.data.find(
      (entry) => entry.name.toLowerCase() === "v(out)",
    )?.values[0]
    if (typeof outVoltage !== "number") {
      throw new Error("Expected numeric V(OUT)")
    }
    return outVoltage
  }

  expect(await runOperatingPoint(0, "linear")).toBeCloseTo(0, 4)
  expect(await runOperatingPoint(0.25, "linear")).toBeCloseTo(2.5, 4)
  expect(await runOperatingPoint(0.5, "linear")).toBeCloseTo(5, 4)
  expect(await runOperatingPoint(0.75, "linear")).toBeCloseTo(7.5, 4)
  expect(await runOperatingPoint(1, "linear")).toBeCloseTo(10, 4)

  expect(await runOperatingPoint(0, "log")).toBeCloseTo(0, 4)
  expect(await runOperatingPoint(0.5, "log")).toBeCloseTo(1, 4)
  expect(await runOperatingPoint(1, "log")).toBeCloseTo(10, 4)

  expect(await runOperatingPoint(0, "antilog")).toBeCloseTo(0, 4)
  expect(await runOperatingPoint(0.5, "antilog")).toBeCloseTo(9, 4)
  expect(await runOperatingPoint(1, "antilog")).toBeCloseTo(10, 4)
})

test("simulates 2-pin potentiometer rheostat divider across wiper sweep", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <voltagesource
        name="VS"
        voltage="12V"
        schX={-4}
        connections={{ pin1: "net.VCC", pin2: "net.GND" }}
      />
      <resistor
        name="RTOP"
        resistance="10k"
        schX={0}
        connections={{ pin1: "net.VCC", pin2: "net.MID" }}
      />
      <potentiometer
        name="RP1"
        maxResistance="10k"
        pinVariant="two_pin"
        schX={4}
        connections={{ pin1: "net.MID", pin2: "net.GND" }}
      />
      <voltageprobe name="MID" connectsTo="net.MID" />
    </board>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()
  const potId = su(circuitJson)
    .source_component.list()
    .find((comp) => comp.name === "RP1")?.source_component_id

  const midVoltages: number[] = []
  for (const position of [0, 0.5, 1]) {
    const netlist = circuitJsonToSpice(
      circuitJson.map((element) =>
        "source_component_id" in element &&
        element.source_component_id === potId &&
        element.type === "source_component"
          ? { ...element, sim_wiper_position: position }
          : element,
      ),
    )
    netlist.analysisCommand = ".op"
    const sim = new Simulation()
    await sim.start()
    sim.setNetList(netlist.toSpiceString())
    const simResult = await sim.runSim()
    const midVoltage = simResult.data.find(
      (entry) => entry.name.toLowerCase() === "v(mid)",
    )?.values[0]
    if (typeof midVoltage !== "number") {
      throw new Error("Expected numeric V(MID)")
    }
    midVoltages.push(midVoltage)
  }

  expect(midVoltages[0]).toBeCloseTo(0, 4)
  expect(midVoltages[1]).toBeCloseTo(4, 4)
  expect(midVoltages[2]).toBeCloseTo(6, 4)
})

test("simulates 3-pin potentiometer with custom spicemodel subcircuit override", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <voltagesource
        name="VIN"
        voltage="10V"
        schX={-4}
        connections={{ pin1: "net.IN", pin2: "net.GND" }}
      />
      <potentiometer
        name="RV1"
        maxResistance="10k"
        pinVariant="three_pin"
        schX={2}
        connections={{
          pin1: "net.GND",
          pin2: "net.OUT",
          pin3: "net.IN",
        }}
      >
        <spicemodel
          source={`.subckt CUSTOM_DIVIDER p1 w p3
R1 p1 w 3k
R2 w p3 7k
.ends CUSTOM_DIVIDER`}
          spicePinMapping={{ p1: "pin1", w: "pin2", p3: "pin3" }}
        />
      </potentiometer>
      <voltageprobe name="OUT" connectsTo="net.OUT" />
    </board>,
  )
  await circuit.renderUntilSettled()

  const netlist = circuitJsonToSpice(circuit.getCircuitJson())
  const spiceString = netlist.toSpiceString()
  expect(spiceString).not.toContain("RRV1_1")
  expect(spiceString).not.toContain("RRV1_2")

  netlist.analysisCommand = ".op"
  const sim = new Simulation()
  await sim.start()
  sim.setNetList(netlist.toSpiceString())
  const simResult = await sim.runSim()
  const outVoltage = simResult.data.find(
    (entry) => entry.name.toLowerCase() === "v(out)",
  )?.values[0]
  expect(outVoltage).toBeCloseTo(3, 4)
})
