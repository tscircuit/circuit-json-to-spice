import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"

test("simulation_op_amp uses only its custom SPICE subcircuit when valid, and falls back when unparseable", () => {
  const customOpAmpModel = [
    ".SUBCKT CUSTOM_OPAMP INP INN VCC VEE OUT",
    "E1 OUT 0 INP INN 50k",
    ".ENDS CUSTOM_OPAMP",
  ].join("\n")

  const createOpAmpCircuit = (
    subcircuitSource: string,
  ): AnyCircuitElement[] => [
    {
      type: "source_component",
      source_component_id: "u1",
      name: "U1",
      ftype: "simple_chip",
    },
    {
      type: "source_port",
      source_port_id: "p_inp",
      source_component_id: "u1",
      name: "INP",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "p_inn",
      source_component_id: "u1",
      name: "INN",
      pin_number: 2,
    },
    {
      type: "source_port",
      source_port_id: "p_vcc",
      source_component_id: "u1",
      name: "VCC",
      pin_number: 3,
    },
    {
      type: "source_port",
      source_port_id: "p_vee",
      source_component_id: "u1",
      name: "VEE",
      pin_number: 4,
    },
    {
      type: "source_port",
      source_port_id: "p_out",
      source_component_id: "u1",
      name: "OUT",
      pin_number: 5,
    },
    {
      type: "simulation_op_amp",
      simulation_op_amp_id: "sim_op_amp_1",
      source_component_id: "u1",
      non_inverting_input_source_port_id: "p_inp",
      inverting_input_source_port_id: "p_inn",
      positive_supply_source_port_id: "p_vcc",
      negative_supply_source_port_id: "p_vee",
      output_source_port_id: "p_out",
    },
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "sub_op_amp_1",
      source_component_id: "u1",
      spice_pin_to_source_port_map: {
        INP: "p_inp",
        INN: "p_inn",
        VCC: "p_vcc",
        VEE: "p_vee",
        OUT: "p_out",
      },
      subcircuit_source: subcircuitSource,
    },
  ]

  const overriddenSpice = circuitJsonToSpice(
    createOpAmpCircuit(customOpAmpModel),
  ).toSpiceString()
  expect(overriddenSpice).toContain(
    "Xsub_op_amp_1 N1 N2 N3 N4 N5 library_sub_op_amp_1",
  )
  expect(overriddenSpice).not.toContain("GENERIC_OPAMP")
  expect(overriddenSpice).not.toContain("Xsim_op_amp_1")

  const fallbackSpice = circuitJsonToSpice(
    createOpAmpCircuit(""),
  ).toSpiceString()
  expect(fallbackSpice).toContain("Xsim_op_amp_1 N1 N2 N3 N4 N5 GENERIC_OPAMP")
})
