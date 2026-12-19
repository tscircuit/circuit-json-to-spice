import { expect, test } from "bun:test"
import type { AnyCircuitElement, SimulationExperiment } from "circuit-json"
import { Simulation } from "eecircuit-engine"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import { processSimulationExperiment } from "lib/processors/process-simulation-experiment"
import { SpiceNetlist } from "lib/spice-classes/SpiceNetlist"

if (!WebAssembly.instantiateStreaming) {
  WebAssembly.instantiateStreaming = async (
    source: Response | PromiseLike<Response>,
    importObject?: WebAssembly.Imports,
  ): Promise<WebAssembly.WebAssemblyInstantiatedSource> => {
    const response = await source
    return WebAssembly.instantiate(await response.arrayBuffer(), importObject)
  }
}

const createBaseCircuit = (
  experiments: SimulationExperiment[],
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
    name: "p1",
    pin_number: 1,
  },
  {
    type: "source_port",
    source_port_id: "R1_p2",
    source_component_id: "R1",
    name: "p2",
    pin_number: 2,
  },
  {
    type: "source_net",
    source_net_id: "net_gnd",
    name: "GND",
    member_source_group_ids: [],
  },
  {
    type: "source_trace",
    source_trace_id: "trace_gnd",
    connected_source_port_ids: ["R1_p2"],
    connected_source_net_ids: ["net_gnd"],
  },
  {
    type: "simulation_voltage_source",
    simulation_voltage_source_id: "vin",
    is_dc_source: true,
    positive_source_port_id: "R1_p1",
    negative_source_port_id: "R1_p2",
    voltage: 5,
    ac_magnitude: 1,
  },
  {
    type: "simulation_voltage_probe",
    simulation_voltage_probe_id: "vout",
    name: "OUT",
    signal_input_source_port_id: "R1_p1",
  },
  ...experiments,
]

const returnCurrentExperiment: SimulationExperiment = {
  type: "simulation_experiment",
  simulation_experiment_id: "exp_return_current",
  name: "PCB return current",
  experiment_type: "pcb_return_current",
}

test("skips pcb_return_current experiment and runs subsequent SPICE transient experiment in ngspice", async () => {
  const spiceNetlist = circuitJsonToSpice(
    createBaseCircuit([
      returnCurrentExperiment,
      {
        type: "simulation_experiment",
        simulation_experiment_id: "exp_tran",
        name: "Transient analysis",
        experiment_type: "spice_transient_analysis",
        time_per_step: 0.1,
        end_time_ms: 1,
      },
    ]),
  ).toSpiceString()

  expect(spiceNetlist).toContain(".PRINT TRAN V(OUT)")
  expect(spiceNetlist).toContain(".SAVE V(OUT)")
  expect(spiceNetlist).toContain(".tran 0.0001 0.001 UIC")

  const sim = new Simulation()
  await sim.start()
  sim.setNetList(spiceNetlist)
  const result = await sim.runSim()

  expect(sim.getError()).toEqual([])
  const voutSeries = result.data.find((d) => d.name === "v(out)")
  expect(voutSeries).toBeDefined()
  const samples = voutSeries!.values as number[]
  expect(samples.length).toBeGreaterThan(0)
  expect(samples[samples.length - 1]).toBeCloseTo(5, 3)
})

test("skips pcb_return_current experiment before DC OP, DC sweep, and AC SPICE experiments", () => {
  const opNetlist = circuitJsonToSpice(
    createBaseCircuit([
      returnCurrentExperiment,
      {
        type: "simulation_experiment",
        simulation_experiment_id: "exp_op",
        name: "DC OP",
        experiment_type: "spice_dc_operating_point",
      },
    ]),
  ).toSpiceString()
  expect(opNetlist).toContain(".PRINT OP V(OUT)")
  expect(opNetlist).toContain("\n.op\n.END")

  const dcNetlist = circuitJsonToSpice(
    createBaseCircuit([
      returnCurrentExperiment,
      {
        type: "simulation_experiment",
        simulation_experiment_id: "exp_dc",
        name: "DC sweep",
        experiment_type: "spice_dc_sweep",
        dc_sweep_voltage_source_id: "vin",
        dc_sweep_start: 0,
        dc_sweep_stop: 5,
        dc_sweep_step: 1,
        dc_sweep_unit: "V",
      },
    ]),
  ).toSpiceString()
  expect(dcNetlist).toContain(".PRINT DC V(OUT)")
  expect(dcNetlist).toContain(".dc Vvin 0 5 1")

  const acNetlist = circuitJsonToSpice(
    createBaseCircuit([
      returnCurrentExperiment,
      {
        type: "simulation_experiment",
        simulation_experiment_id: "exp_ac",
        name: "AC sweep",
        experiment_type: "spice_ac_analysis",
        ac_sweep_type: "decade",
        ac_samples_per_interval: 10,
        ac_start_frequency_hz: 10,
        ac_stop_frequency_hz: 1e5,
      },
    ]),
  ).toSpiceString()
  expect(acNetlist).toContain(".PRINT AC V(OUT)")
  expect(acNetlist).toContain(".ac dec 10 10 100000")
})

test("pcb_return_current alone does not emit malformed .PRINT or .SAVE directives", () => {
  const spiceNetlist = circuitJsonToSpice(
    createBaseCircuit([returnCurrentExperiment]),
  ).toSpiceString()

  expect(spiceNetlist).not.toContain(".PRINT")
  expect(spiceNetlist).not.toContain(".SAVE")
  expect(spiceNetlist).not.toContain(".tran")
  expect(spiceNetlist).not.toContain(".op")
  expect(spiceNetlist).not.toContain(".dc")
  expect(spiceNetlist).not.toContain(".ac")
})

test("processSimulationExperiment ignores non-SPICE experiment types directly", () => {
  const netlist = new SpiceNetlist("* Test")
  const nodeMap = new Map<string, string>([["R1_p1", "OUT"]])

  processSimulationExperiment({
    netlist,
    simulationExperiment: returnCurrentExperiment,
    simulationVoltageProbes: [
      {
        type: "simulation_voltage_probe",
        simulation_voltage_probe_id: "vout",
        name: "OUT",
        signal_input_source_port_id: "R1_p1",
      },
    ],
    simulationCurrentProbes: [],
    sourceTraces: [],
    nodeMap,
  })

  expect(netlist.printStatements).toEqual([])
  expect(netlist.saveStatements).toEqual([])
  expect(netlist.metadataComments).toEqual([])
  expect(netlist.analysisCommand).toBeNull()
})
