import { expect, test } from "bun:test"
import { circuitJsonToSpice } from "lib/circuitJsonToSpice"
import type { AnyCircuitElement, SourceSimpleFuse } from "circuit-json"

const fuse: SourceSimpleFuse = {
  type: "source_component",
  ftype: "simple_fuse",
  source_component_id: "source_fuse",
  name: "F1",
  current_rating_amps: 1,
  voltage_rating_volts: 12,
}

const ports: AnyCircuitElement[] = [1, 2].map((pin) => ({
  type: "source_port",
  source_component_id: fuse.source_component_id,
  source_port_id: `fuse_pin_${pin}`,
  name: `pin${pin}`,
  pin_number: pin,
}))

test("identifies an omitted device in the exported netlist", () => {
  const netlist = circuitJsonToSpice([fuse, ...ports])

  expect(netlist.components).toHaveLength(0)
  expect(netlist.toSpiceString()).toContain(
    '* Warning: omitted "F1" (simple_fuse) because it has no SPICE model.',
  )
})

test("a custom model replaces the omitted-device warning", () => {
  const netlist = circuitJsonToSpice([
    fuse,
    ...ports,
    {
      type: "simulation_spice_subcircuit",
      simulation_spice_subcircuit_id: "sim_fuse",
      source_component_id: fuse.source_component_id,
      subcircuit_source: ".SUBCKT FUSE a b\nR1 a b 0.1\n.ENDS FUSE",
      spice_pin_to_source_port_map: { a: "fuse_pin_1", b: "fuse_pin_2" },
    },
  ])

  expect(netlist.components).toHaveLength(1)
  expect(netlist.toSpiceString()).not.toContain("Warning: omitted")
})

test("a multiline component name stays inside one SPICE comment", () => {
  const netlist = circuitJsonToSpice([{ ...fuse, name: "F1\nF2" }, ...ports])

  expect(netlist.toSpiceString().split("\n")).toHaveLength(3)
  expect(netlist.toSpiceString()).toContain('"F1\\nF2"')
})
