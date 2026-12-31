import { test, expect } from "bun:test"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import type { AnyCircuitElement } from "circuit-json"
import singleResistorCircuit from "./assets/single-resistor-circuit.json"
import rcCircuitWithTrace from "./assets/RC-circuit-with-trace.json"
import circuitWithSimulationVoltageSource from "./assets/circuit-with-simulation-voltage-source.json"

test("empty circuit JSON", () => {
  const circuitJson: AnyCircuitElement[] = []
  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.components).toHaveLength(0)
  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    .END"
  `)
})

test("single resistor circuit", async () => {
  const circuitJson = singleResistorCircuit as any
  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.components).toHaveLength(1)
  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    RR1 N1 0 1K
    .END"
  `)
})

test("RC circuit with trace", async () => {
  const circuitJson = rcCircuitWithTrace as any
  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.components).toHaveLength(2)
  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    RR1 0 N1 1K
    CC1 N1 0 1U
    .END"
  `)
})

test("circuit with simulation voltage source", async () => {
  const circuitJson = circuitWithSimulationVoltageSource as any
  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.components).toHaveLength(2)
  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    RR1 N1 0 1K
    Vsimulation_voltage_source_0 N1 0 DC 5
    .END"
  `)
})

test("square simulation voltage source uses explicit pulse timing controls", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_net",
      source_net_id: "net_en",
      name: "EN",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "V_EN_pos",
      name: "pos",
      source_component_id: "V_EN",
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "V_EN_neg",
      name: "neg",
      source_component_id: "V_EN",
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_en",
      connected_source_port_ids: ["V_EN_pos"],
      connected_source_net_ids: ["net_en"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["V_EN_neg"],
      connected_source_net_ids: ["net_gnd"],
    } as AnyCircuitElement,
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "simulation_voltage_source_en",
      is_dc_source: false,
      terminal1_source_port_id: "V_EN_pos",
      terminal2_source_port_id: "V_EN_neg",
      voltage: 4.2,
      wave_shape: "square",
      pulse_delay: 0.001,
      rise_time: 0.000001,
      fall_time: 0.000001,
      pulse_width: 2,
      period: 4,
    } as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    Vsimulation_voltage_source_en N1 0 PULSE(0 4.2 1u 1n 1n 2m 4m)
    .END"
  `)
})

test("square simulation voltage source preserves explicit zero pulse timing controls", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_net",
      source_net_id: "net_en",
      name: "EN",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "V_EN_pos",
      name: "pos",
      source_component_id: "V_EN",
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "V_EN_neg",
      name: "neg",
      source_component_id: "V_EN",
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_en",
      connected_source_port_ids: ["V_EN_pos"],
      connected_source_net_ids: ["net_en"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["V_EN_neg"],
      connected_source_net_ids: ["net_gnd"],
    } as AnyCircuitElement,
    {
      type: "simulation_voltage_source",
      simulation_voltage_source_id: "simulation_voltage_source_en",
      is_dc_source: false,
      terminal1_source_port_id: "V_EN_pos",
      terminal2_source_port_id: "V_EN_neg",
      voltage: 4.2,
      wave_shape: "square",
      frequency: 1000,
      pulse_delay: 0,
      rise_time: 0,
      fall_time: 0,
    } as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    Vsimulation_voltage_source_en N1 0 PULSE(0 4.2 0 0 0 500u 1m)
    .END"
  `)
})

test("simple led emits diode element and LED model", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "LED1",
      name: "LED1",
      ftype: "simple_led",
      color: "red",
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_vcc",
      name: "VCC",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "LED1_anode",
      source_component_id: "LED1",
      name: "anode",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "LED1_cathode",
      source_component_id: "LED1",
      name: "cathode",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_vcc",
      connected_source_port_ids: ["LED1_anode"],
      connected_source_net_ids: ["net_vcc"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["LED1_cathode"],
      connected_source_net_ids: ["net_gnd"],
    } as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.components).toHaveLength(1)
  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    .MODEL LED D(IS=1e-20 N=2 RS=10 CJO=2p EG=2.1 BV=5 IBV=10u)
    DLED1 N1 0 LED
    .END"
  `)
})

test("simple switch uses simulation switch control", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "RLOAD",
      name: "R1",
      ftype: "simple_resistor",
      resistance: 1000,
    } as AnyCircuitElement,
    {
      type: "source_component",
      source_component_id: "SW1",
      name: "SW1",
      ftype: "simple_switch",
    },
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_vin",
      name: "VIN",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_vout",
      name: "VOUT",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "RLOAD_pin1",
      source_component_id: "RLOAD",
      name: "pin1",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "RLOAD_pin2",
      source_component_id: "RLOAD",
      name: "pin2",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "SW1_pin1",
      source_component_id: "SW1",
      name: "pin1",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "SW1_pin2",
      source_component_id: "SW1",
      name: "pin2",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_vout",
      connected_source_port_ids: ["RLOAD_pin1", "SW1_pin2"],
      connected_source_net_ids: ["net_vout"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["RLOAD_pin2"],
      connected_source_net_ids: ["net_gnd"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_vin",
      connected_source_port_ids: ["SW1_pin1"],
      connected_source_net_ids: ["net_vin"],
    } as AnyCircuitElement,
    {
      type: "simulation_switch",
      simulation_switch_id: "switch_SW1",
      source_component_id: "SW1",
      switching_frequency: 1000,
      starts_closed: false,
    } as unknown as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)

  expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
    "* Circuit JSON to SPICE Netlist
    .MODEL SW_SW1 SW(Ron=0.1 Roff=1e9 Vt=2.5 Vh=0.1)
    RR1 N1 0 1K
    VCTRL_SW1 NCTRL_SW1 0 PULSE(0 5 0 1n 1n 0.0005 0.001)
    SSW1 N2 N1 NCTRL_SW1 0 SW_SW1
    .END"
  `)
})

test.each([
  { ftype: "simple_chip" },
  { ftype: "simple_diode" },
  { ftype: "simple_led" },
  { ftype: "simple_resistor", resistance: 1000 },
  { ftype: "simple_capacitor", capacitance: 0.000001 },
  { ftype: "simple_inductor", inductance: 0.001 },
  { ftype: "simple_switch" },
])("$ftype uses only its custom SPICE subcircuit", (component) => {
  const rectifierDiodeModel = `
.subckt RECTIFIER_DIODE ANODE CATHODE
D1 ANODE CATHODE DGEN
.model DGEN D
.ends RECTIFIER_DIODE
`.trim()

  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "source_component_diode",
      name: "D_CUSTOM",
      ...component,
    } as AnyCircuitElement,
    {
      type: "source_component",
      source_component_id: "source_component_resistor",
      name: "R1",
      ftype: "simple_resistor",
      resistance: 1000,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "source_port_anode",
      source_component_id: "source_component_diode",
      name: "ANODE",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "source_port_cathode",
      source_component_id: "source_component_diode",
      name: "CATHODE",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "resistor_pin1",
      source_component_id: "source_component_resistor",
      name: "pin1",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "resistor_pin2",
      source_component_id: "source_component_resistor",
      name: "GND",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_vp_in",
      name: "VP_IN",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_vp_out",
      name: "VP_OUT",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_net",
      source_net_id: "net_gnd",
      name: "GND",
      member_source_group_ids: [],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_anode",
      connected_source_port_ids: ["source_port_anode"],
      connected_source_net_ids: ["net_vp_in"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_cathode",
      connected_source_port_ids: ["source_port_cathode", "resistor_pin1"],
      connected_source_net_ids: ["net_vp_out"],
    } as AnyCircuitElement,
    {
      type: "source_trace",
      source_trace_id: "trace_gnd",
      connected_source_port_ids: ["resistor_pin2"],
      connected_source_net_ids: ["net_gnd"],
    } as AnyCircuitElement,
    {
      type: "simulation_voltage_probe",
      simulation_voltage_probe_id: "probe_vp_in",
      signal_input_source_net_id: "net_vp_in",
      name: "VP_IN",
    } as AnyCircuitElement,
    {
      type: "simulation_voltage_probe",
      simulation_voltage_probe_id: "probe_vp_out",
      signal_input_source_net_id: "net_vp_out",
      name: "VP_OUT",
    } as AnyCircuitElement,
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "simulation_spice_subcircuit_0",
      source_component_id: "source_component_diode",
      spice_pin_to_source_port_map: {
        CATHODE: "source_port_cathode",
        ANODE: "source_port_anode",
      },
      subcircuit_source: rectifierDiodeModel,
    } as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)
  const spiceString = netlist.toSpiceString()

  expect(netlist.components).toHaveLength(2)
  expect([...netlist.models.values()]).toEqual([
    `.SUBCKT library_simulation_spice_subcircuit_0 ANODE CATHODE
${rectifierDiodeModel}
Xentry ANODE CATHODE RECTIFIER_DIODE
.ENDS library_simulation_spice_subcircuit_0`,
  ])
  expect(spiceString).toContain("RR1 VP_OUT 0 1K")
  expect(spiceString).toContain(".subckt RECTIFIER_DIODE ANODE CATHODE")
  expect(spiceString).toContain(".ends RECTIFIER_DIODE")
  expect(spiceString).toContain(
    "Xsimulation_spice_subcircuit_0 VP_IN VP_OUT library_simulation_spice_subcircuit_0",
  )
})

test.each(["", ".model DGEN D", ".subckt RECTIFIER_DIODE"])(
  "unparseable subcircuit %j preserves the built-in diode model",
  (subcircuitSource) => {
    const circuitJson: AnyCircuitElement[] = [
      {
        type: "source_component",
        source_component_id: "source_component_diode",
        name: "D1",
        ftype: "simple_diode",
      } as AnyCircuitElement,
      {
        type: "source_port",
        source_port_id: "source_port_anode",
        source_component_id: "source_component_diode",
        name: "anode",
        pin_number: 1,
      } as AnyCircuitElement,
      {
        type: "source_port",
        source_port_id: "source_port_cathode",
        source_component_id: "source_component_diode",
        name: "cathode",
        pin_number: 2,
      } as AnyCircuitElement,
      {
        type: "simulation_spice_subcircuit",
        simulation_spice_subcircuit_id: "simulation_spice_subcircuit_0",
        source_component_id: "source_component_diode",
        spice_pin_to_source_port_map: {
          ANODE: "source_port_anode",
          CATHODE: "source_port_cathode",
        },
        subcircuit_source: subcircuitSource,
      } as AnyCircuitElement,
    ]

    const netlist = circuitJsonToSpice(circuitJson)

    expect(netlist.components).toHaveLength(1)
    expect(netlist.toSpiceString()).toMatchInlineSnapshot(`
      "* Circuit JSON to SPICE Netlist
      .MODEL D D
      DD1 N1 N2 D
      .END"
    `)
  },
)

test("simulation spice subcircuit emits call pins from continued subckt header", () => {
  const drv8876LikeModel = `
.SUBCKT DRV8876_TRANS CPH CPL EN_IN1 GND IMODE IPROPI nFAULT nSLEEP OUT1 OUT2 PGND PAD
+  PH_IN2 PMODE VCP VM VREF
R1 VM GND 1Meg
.ENDS DRV8876_TRANS
`.trim()

  const pinNames = [
    "CPH",
    "CPL",
    "EN_IN1",
    "GND",
    "IMODE",
    "IPROPI",
    "nFAULT",
    "nSLEEP",
    "OUT1",
    "OUT2",
    "PGND",
    "PAD",
    "PH_IN2",
    "PMODE",
    "VCP",
    "VM",
    "VREF",
  ]

  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "source_component_drv8876",
      name: "U1",
      ftype: "simple_chip",
    } as AnyCircuitElement,
    ...pinNames.map(
      (pinName, index) =>
        ({
          type: "source_port",
          source_port_id: `source_port_${pinName}`,
          source_component_id: "source_component_drv8876",
          name: pinName,
          pin_number: index + 1,
        }) as AnyCircuitElement,
    ),
    ...pinNames.map(
      (pinName) =>
        ({
          type: "source_net",
          source_net_id: `net_${pinName}`,
          name: `N_${pinName}`,
          member_source_group_ids: [],
        }) as AnyCircuitElement,
    ),
    ...pinNames.map(
      (pinName) =>
        ({
          type: "source_trace",
          source_trace_id: `trace_${pinName}`,
          connected_source_port_ids: [`source_port_${pinName}`],
          connected_source_net_ids: [`net_${pinName}`],
        }) as AnyCircuitElement,
    ),
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "simulation_spice_subcircuit_0",
      source_component_id: "source_component_drv8876",
      spice_pin_to_source_port_map: Object.fromEntries(
        pinNames.map((pinName) => [pinName, `source_port_${pinName}`]),
      ),
      subcircuit_source: drv8876LikeModel,
    } as AnyCircuitElement,
  ]

  const netlist = circuitJsonToSpice(circuitJson)
  const spiceString = netlist.toSpiceString()

  expect(spiceString).toContain(
    "Xsimulation_spice_subcircuit_0 N1 N2 N3 0 N4 N5 N6 N7 N8 N9 0 N10 N11 N12 N13 N14 N15 library_simulation_spice_subcircuit_0",
  )
})

test("simple switches whose names sanitize to the same identifier keep separate control nodes and sources", () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "source_component",
      source_component_id: "sw_a",
      name: "SW-1",
      ftype: "simple_switch",
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "sw_a_1",
      source_component_id: "sw_a",
      name: "pin1",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "sw_a_2",
      source_component_id: "sw_a",
      name: "pin2",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "source_component",
      source_component_id: "sw_b",
      name: "SW_1",
      ftype: "simple_switch",
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "sw_b_1",
      source_component_id: "sw_b",
      name: "pin1",
      pin_number: 1,
    } as AnyCircuitElement,
    {
      type: "source_port",
      source_port_id: "sw_b_2",
      source_component_id: "sw_b",
      name: "pin2",
      pin_number: 2,
    } as AnyCircuitElement,
    {
      type: "simulation_switch",
      simulation_switch_id: "sim_sw_a",
      source_component_id: "sw_a",
      starts_closed: true,
    } as unknown as AnyCircuitElement,
    {
      type: "simulation_switch",
      simulation_switch_id: "sim_sw_b",
      source_component_id: "sw_b",
      starts_closed: false,
    } as unknown as AnyCircuitElement,
  ]

  const spiceString = circuitJsonToSpice(circuitJson).toSpiceString()

  expect(spiceString).toContain(".MODEL SW_SW_1 SW(")
  expect(spiceString).toContain(".MODEL SW_SW_1_2 SW(")
  expect(spiceString).toContain("VCTRL_SW_1 NCTRL_SW_1 0 DC 5")
  expect(spiceString).toContain("VCTRL_SW_1_2 NCTRL_SW_1_2 0 DC 0")
  expect(spiceString).toContain("SSW_1 N1 N2 NCTRL_SW_1 0 SW_SW_1")
  expect(spiceString).toContain("SSW_1_2 N3 N4 NCTRL_SW_1_2 0 SW_SW_1_2")
})
