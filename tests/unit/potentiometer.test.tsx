import { expect, test } from "bun:test"
import { su } from "@tscircuit/circuit-json-util"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { Circuit } from "tscircuit"

test("three-pin potentiometer emits two series resistors at default mid-scale", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <voltagesource
        name="V1"
        voltage="10V"
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}
      />
      <potentiometer
        name="P1"
        maxResistance="10k"
        pinVariant="three_pin"
        connections={{
          pin1: "net.GND",
          pin2: "net.WIPER",
          pin3: "net.VIN",
        }}
      />
      <voltageprobe name="WIPER" connectsTo="net.WIPER" />
    </board>,
  )
  await circuit.renderUntilSettled()

  const netlist = circuitJsonToSpice(circuit.getCircuitJson())
  const spiceText = netlist.toSpiceString()

  expect(spiceText).toContain("RP1_1 0 WIPER 5K")
  expect(spiceText).toContain("RP1_2 WIPER N1 5K")
})

test("three-pin potentiometer respects wiper positions and clamps endpoints", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <potentiometer
        name="RV1"
        maxResistance="10k"
        pinVariant="three_pin"
        connections={{
          pin1: "net.GND",
          pin2: "net.OUT",
          pin3: "net.IN",
        }}
      />
      <resistor
        name="RLOAD"
        resistance="100k"
        connections={{ pin1: "net.OUT", pin2: "net.GND" }}
      />
      <voltageprobe name="IN" connectsTo="net.IN" />
      <voltageprobe name="OUT" connectsTo="net.OUT" />
    </board>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()
  const potId = su(circuitJson).source_component.list()[0]?.source_component_id

  const netlistAtZero = circuitJsonToSpice(
    circuitJson.map((element) =>
      "source_component_id" in element &&
      element.source_component_id === potId &&
      element.type === "source_component"
        ? { ...element, sim_wiper_position: 0 }
        : element,
    ),
  ).toSpiceString()
  expect(netlistAtZero).toContain("RRV1_1 0 OUT 0.001")
  expect(netlistAtZero).toContain("RRV1_2 OUT IN")

  const netlistAtQuarter = circuitJsonToSpice(
    circuitJson.map((element) =>
      "source_component_id" in element &&
      element.source_component_id === potId &&
      element.type === "source_component"
        ? { ...element, wiper_position: 0.25 }
        : element,
    ),
  ).toSpiceString()
  expect(netlistAtQuarter).toContain("RRV1_1 0 OUT 2.5K")
  expect(netlistAtQuarter).toContain("RRV1_2 OUT IN 7.5K")

  const netlistAtFull = circuitJsonToSpice(
    circuitJson.map((element) =>
      "source_component_id" in element &&
      element.source_component_id === potId &&
      element.type === "source_component"
        ? { ...element, sim_wiper_position: 1 }
        : element,
    ),
  ).toSpiceString()
  expect(netlistAtFull).toContain("RRV1_2 OUT IN 0.001")

  const netlistClampedAbove = circuitJsonToSpice(
    circuitJson.map((element) =>
      "source_component_id" in element &&
      element.source_component_id === potId &&
      element.type === "source_component"
        ? { ...element, sim_wiper_position: 1.5 }
        : element,
    ),
  ).toSpiceString()
  expect(netlistClampedAbove).toBe(netlistAtFull)
})

test("three-pin potentiometer applies linear, log/audio, and antilog tapers", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <potentiometer
        name="P1"
        maxResistance="100k"
        pinVariant="three_pin"
        connections={{
          pin1: "net.GND",
          pin2: "net.OUT",
          pin3: "net.IN",
        }}
      />
      <resistor
        name="RREF"
        resistance="1Meg"
        connections={{ pin1: "net.IN", pin2: "net.GND" }}
      />
      <voltageprobe name="IN" connectsTo="net.IN" />
      <voltageprobe name="OUT" connectsTo="net.OUT" />
    </board>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()
  const potId = su(circuitJson).source_component.list()[0]?.source_component_id

  const buildTaperSpice = (taper: string) =>
    circuitJsonToSpice(
      circuitJson.map((element) =>
        "source_component_id" in element &&
        element.source_component_id === potId &&
        element.type === "source_component"
          ? { ...element, sim_wiper_position: 0.5, taper }
          : element,
      ),
    ).toSpiceString()

  const linearSpice = buildTaperSpice("linear")
  expect(linearSpice).toContain("RP1_1 0 OUT 50K")
  expect(linearSpice).toContain("RP1_2 OUT IN 50K")

  const logSpice = buildTaperSpice("log")
  expect(logSpice).toContain("RP1_1 0 OUT 10K")
  expect(logSpice).toContain("RP1_2 OUT IN 90K")

  expect(buildTaperSpice("audio")).toBe(logSpice)

  const antilogSpice = buildTaperSpice("antilog")
  expect(antilogSpice).toContain("RP1_1 0 OUT 90K")
  expect(antilogSpice).toContain("RP1_2 OUT IN 10K")
})

test("two-pin potentiometer emits one rheostat resistor and custom spicemodel overrides built-in", async () => {
  const rheostatCircuit = new Circuit()
  rheostatCircuit.pcbDisabled = true
  rheostatCircuit.add(
    <board routingDisabled>
      <potentiometer
        name="RP1"
        maxResistance="20k"
        pinVariant="two_pin"
        connections={{ pin1: "net.A", pin2: "net.GND" }}
      />
      <voltageprobe name="A" connectsTo="net.A" />
    </board>,
  )
  await rheostatCircuit.renderUntilSettled()
  const rheostatJson = rheostatCircuit.getCircuitJson()
  const rheostatId =
    su(rheostatJson).source_component.list()[0]?.source_component_id

  expect(circuitJsonToSpice(rheostatJson).toSpiceString()).toContain(
    "RRP1 A 0 10K",
  )

  const quarterRheostatSpice = circuitJsonToSpice(
    rheostatJson.map((element) =>
      "source_component_id" in element &&
      element.source_component_id === rheostatId &&
      element.type === "source_component"
        ? { ...element, sim_wiper_position: 0.25 }
        : element,
    ),
  ).toSpiceString()
  expect(quarterRheostatSpice).toContain("RRP1 A 0 5K")
  expect(quarterRheostatSpice).not.toContain("RRP1_1")

  const customSubcircuitSpice = circuitJsonToSpice([
    ...rheostatJson,
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "sim_subckt_pot",
      source_component_id: rheostatId ?? "",
      spice_pin_to_source_port_map: {
        P1: su(rheostatJson).source_port.list()[0]?.source_port_id ?? "",
        P2: su(rheostatJson).source_port.list()[1]?.source_port_id ?? "",
      },
      subcircuit_source:
        ".subckt CUSTOM_POT P1 P2\nR1 P1 P2 3.3K\n.ends CUSTOM_POT",
    },
  ]).toSpiceString()
  expect(customSubcircuitSpice).toContain("Xsim_subckt_pot")
  expect(customSubcircuitSpice).not.toContain("RRP1 ")
})

test("three-pin potentiometer throws when pin3 source_port is missing instead of tying leg to ground", async () => {
  const potCircuit = new Circuit()
  potCircuit.pcbDisabled = true
  potCircuit.add(
    <board routingDisabled>
      <potentiometer
        name="RV1"
        maxResistance="10k"
        pinVariant="three_pin"
        connections={{
          pin1: "net.IN",
          pin2: "net.OUT",
          pin3: "net.REF",
        }}
      />
    </board>,
  )
  await potCircuit.renderUntilSettled()
  const potId = su(potCircuit.getCircuitJson()).source_component.list()[0]
    ?.source_component_id
  const incompleteJson = structuredClone(potCircuit.getCircuitJson()).filter(
    (element) => {
      if (
        element.type === "source_component" &&
        element.source_component_id === potId
      ) {
        Reflect.set(element, "pin_variant", "three_pin")
      }
      return !(
        element.type === "source_port" &&
        element.source_component_id === potId &&
        (element.pin_number === 3 || element.name === "pin3")
      )
    },
  )

  expect(() => circuitJsonToSpice(incompleteJson)).toThrow(
    /missing required pin3 terminal/,
  )
})
