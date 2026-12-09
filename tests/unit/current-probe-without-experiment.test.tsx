import { expect, test } from "bun:test"
import type { AnyCircuitElement, SimulationCurrentProbe } from "circuit-json"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { Circuit } from "tscircuit"

const runOperatingPoint = async (spiceString: string) => {
  const sim = new Simulation()
  await sim.start()
  sim.setNetList(spiceString)
  return sim.runSim()
}

const getRealValue = (
  result: Awaited<ReturnType<typeof runOperatingPoint>>,
  vectorName: string,
) => {
  const target = vectorName.toLowerCase()
  const entry = result.data.find((item) => item.name.toLowerCase() === target)
  const value = entry?.values[0]
  return typeof value === "number" ? value : undefined
}

const buildAmmeterDividerCircuit = (
  probe: SimulationCurrentProbe,
): AnyCircuitElement[] => [
  {
    type: "source_component",
    source_component_id: "R1",
    name: "R1",
    ftype: "simple_resistor",
    resistance: 1000,
  },
  {
    type: "source_port",
    source_port_id: "R1_p1",
    source_component_id: "R1",
    name: "pin1",
    pin_number: 1,
  },
  {
    type: "source_port",
    source_port_id: "R1_p2",
    source_component_id: "R1",
    name: "pin2",
    pin_number: 2,
  },
  {
    type: "source_component",
    source_component_id: "AM1",
    name: "AM1",
    ftype: "simple_ammeter",
  },
  {
    type: "source_port",
    source_port_id: "AM1_pos",
    source_component_id: "AM1",
    name: "pos",
    pin_number: 1,
  },
  {
    type: "source_port",
    source_port_id: "AM1_neg",
    source_component_id: "AM1",
    name: "neg",
    pin_number: 2,
  },
  {
    type: "source_net",
    source_net_id: "net_vin",
    name: "VIN",
    member_source_group_ids: [],
  },
  {
    type: "source_net",
    source_net_id: "net_out",
    name: "OUT",
    member_source_group_ids: [],
  },
  {
    type: "source_net",
    source_net_id: "net_gnd",
    name: "GND",
    member_source_group_ids: [],
  },
  {
    type: "source_trace",
    source_trace_id: "trace_vin",
    connected_source_port_ids: ["AM1_pos"],
    connected_source_net_ids: ["net_vin"],
  },
  {
    type: "source_trace",
    source_trace_id: "trace_out",
    connected_source_port_ids: ["AM1_neg", "R1_p1"],
    connected_source_net_ids: ["net_out"],
  },
  {
    type: "source_trace",
    source_trace_id: "trace_gnd",
    connected_source_port_ids: ["R1_p2"],
    connected_source_net_ids: ["net_gnd"],
  },
  {
    type: "simulation_voltage_source",
    simulation_voltage_source_id: "V1",
    is_dc_source: true,
    positive_source_net_id: "net_vin",
    negative_source_net_id: "net_gnd",
    voltage: 10,
  },
  {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: "vp_out",
    name: "OUT",
    signal_input_source_net_id: "net_out",
  },
  probe,
]

test("port-based inline current probe emits 0V sense source without simulation_experiment and conducts in ngspice", async () => {
  const circuitJson = buildAmmeterDividerCircuit({
    type: "simulation_current_probe",
    simulation_current_probe_id: "cp1",
    name: "AM1",
    positive_source_port_id: "AM1_pos",
    negative_source_port_id: "AM1_neg",
  })

  const netlist = circuitJsonToSpice(circuitJson)
  const exportedSpice = netlist.toSpiceString()

  expect(exportedSpice).toContain("Vsense_cp1 N1 OUT DC 0")
  expect(exportedSpice).not.toContain(".PRINT")
  expect(exportedSpice).not.toContain(".SAVE")

  netlist.analysisCommand = ".op"
  const result = await runOperatingPoint(netlist.toSpiceString())

  expect(getRealValue(result, "v(out)")).toBeCloseTo(10, 4)
  expect(getRealValue(result, "i(vsense_cp1)")).toBeCloseTo(0.01, 6)
})

test("net-based inline current probe emits 0V sense source without simulation_experiment", async () => {
  const circuitJson = buildAmmeterDividerCircuit({
    type: "simulation_current_probe",
    simulation_current_probe_id: "cp_net",
    name: "I_NET",
    positive_source_net_id: "net_vin",
    negative_source_net_id: "net_out",
  })

  const netlist = circuitJsonToSpice(circuitJson)
  const exportedSpice = netlist.toSpiceString()

  expect(exportedSpice).toContain("Vsense_cp_net N1 OUT DC 0")
  expect(exportedSpice).not.toContain(".PRINT")
  expect(exportedSpice).not.toContain(".SAVE")

  netlist.analysisCommand = ".op"
  const result = await runOperatingPoint(netlist.toSpiceString())

  expect(getRealValue(result, "v(out)")).toBeCloseTo(10, 4)
  expect(getRealValue(result, "i(vsense_cp_net)")).toBeCloseTo(0.01, 6)
})

test("tscircuit <ammeter> conducts in SPICE export without an explicit simulation experiment", async () => {
  const circuit = new Circuit()
  circuit.pcbDisabled = true
  circuit.add(
    <board routingDisabled>
      <voltagesource
        name="V1"
        voltage="10V"
        connections={{ pin1: "net.VIN", pin2: "net.GND" }}
      />
      <ammeter name="AM1" connections={{ pos: "net.VIN", neg: "net.OUT" }} />
      <resistor
        name="R1"
        resistance="1k"
        connections={{ pin1: "net.OUT", pin2: "net.GND" }}
      />
      <voltageprobe name="OUT" connectsTo="net.OUT" />
    </board>,
  )
  await circuit.renderUntilSettled()

  const netlist = circuitJsonToSpice(circuit.getCircuitJson())
  const exportedSpice = netlist.toSpiceString()

  expect(exportedSpice).toMatch(/Vsense_\w+\s+N1\s+OUT\s+DC\s+0/)

  const senseMatch = exportedSpice.match(/^(Vsense_\w+)\s+/m)
  expect(senseMatch).not.toBeNull()
  const senseSourceName = senseMatch![1]

  netlist.analysisCommand = ".op"
  const result = await runOperatingPoint(netlist.toSpiceString())

  expect(getRealValue(result, "v(out)")).toBeCloseTo(10, 4)
  expect(getRealValue(result, `i(${senseSourceName})`)).toBeCloseTo(0.01, 6)
})

test("inline current probe is not duplicated when a simulation_experiment is present", () => {
  const circuitJson: AnyCircuitElement[] = [
    ...buildAmmeterDividerCircuit({
      type: "simulation_current_probe",
      simulation_current_probe_id: "cp1",
      name: "AM1",
      positive_source_port_id: "AM1_pos",
      negative_source_port_id: "AM1_neg",
    }),
    {
      type: "simulation_experiment",
      simulation_experiment_id: "se1",
      name: "DC OP",
      experiment_type: "spice_dc_operating_point",
    },
  ]

  const spiceString = circuitJsonToSpice(circuitJson).toSpiceString()
  const senseLines = spiceString
    .split("\n")
    .filter((line) => line.startsWith("Vsense_cp1 "))

  expect(senseLines).toEqual(["Vsense_cp1 N1 OUT DC 0"])
  expect(spiceString).toContain(".PRINT OP V(OUT) I(Vsense_cp1)")
  expect(spiceString).toContain(".SAVE V(OUT) I(Vsense_cp1)")
  expect(spiceString).toContain(
    `* tscircuit_current_probe {"simulation_current_probe_id":"cp1","name":"AM1","spice_vector":"I(Vsense_cp1)","sense_voltage_source_name":"Vsense_cp1","positive_node_name":"N1","negative_node_name":"OUT"}`,
  )
})
