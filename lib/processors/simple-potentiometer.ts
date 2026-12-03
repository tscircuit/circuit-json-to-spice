import type { SourcePort, SourceSimplePotentiometer } from "circuit-json"
import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import { ResistorCommand } from "lib/spice-commands"
import type { SourcePortOrNetIdToSpiceNodeNameMap } from "lib/spice-node-map"
import { applyPotentiometerTaper } from "./apply-potentiometer-taper"
import { findPotentiometerPort } from "./find-potentiometer-port"
import { formatResistance, sanitizeIdentifier } from "./helpers"

const DEFAULT_WIPER_POSITION = 0.5
const FLOOR_RESISTANCE_OHMS = 1e-6
const MAX_ENDPOINT_RESISTANCE_OHMS = 1e-3
const ENDPOINT_RESISTANCE_FRACTION = 1e-6

export const processSimplePotentiometer = ({
  component,
  componentPorts,
  nodeMap,
}: {
  component: SourceSimplePotentiometer
  componentPorts: SourcePort[]
  nodeMap: SourcePortOrNetIdToSpiceNodeNameMap
}): SpiceComponent[] => {
  const sanitizedBase = sanitizeIdentifier(
    component.name || component.source_component_id,
    "POT",
  )

  const rawWiperPosition =
    "sim_wiper_position" in component &&
    typeof component.sim_wiper_position === "number"
      ? component.sim_wiper_position
      : "wiper_position" in component &&
          typeof component.wiper_position === "number"
        ? component.wiper_position
        : DEFAULT_WIPER_POSITION

  const normalizedPosition = Number.isFinite(rawWiperPosition)
    ? Math.min(Math.max(rawWiperPosition, 0), 1)
    : DEFAULT_WIPER_POSITION

  const taper =
    "taper" in component && typeof component.taper === "string"
      ? component.taper
      : "linear"

  const taperFraction = applyPotentiometerTaper({
    position: normalizedPosition,
    taper,
  })

  const totalResistance = Number.isFinite(component.max_resistance)
    ? Math.max(0, component.max_resistance)
    : 0
  const minimumResistance = Math.max(
    FLOOR_RESISTANCE_OHMS,
    Math.min(
      MAX_ENDPOINT_RESISTANCE_OHMS,
      totalResistance * ENDPOINT_RESISTANCE_FRACTION,
    ),
  )

  const explicitPin1Port = findPotentiometerPort({
    componentPorts,
    pinNumber: 1,
    aliases: ["pin1", "1"],
  })
  const explicitPin2Port = findPotentiometerPort({
    componentPorts,
    pinNumber: 2,
    aliases: ["pin2", "2", "wiper"],
  })
  const explicitPin3Port = findPotentiometerPort({
    componentPorts,
    pinNumber: 3,
    aliases: ["pin3", "3"],
  })
  const unlabelledPorts = componentPorts.filter(
    (port) =>
      port !== explicitPin1Port &&
      port !== explicitPin2Port &&
      port !== explicitPin3Port,
  )
  let unlabelledIndex = 0
  const pin1Port =
    explicitPin1Port ?? unlabelledPorts[unlabelledIndex++] ?? null
  const pin2Port =
    explicitPin2Port ?? unlabelledPorts[unlabelledIndex++] ?? null
  const pin3Port =
    explicitPin3Port ??
    (componentPorts.length >= 3
      ? (unlabelledPorts[unlabelledIndex++] ?? null)
      : null)

  const pinVariant =
    "pin_variant" in component && typeof component.pin_variant === "string"
      ? component.pin_variant
      : null
  const isThreePin =
    pinVariant === "three_pin" ||
    (pinVariant !== "two_pin" && pin3Port !== null)

  const componentLabel = component.name || component.source_component_id
  const pin1Node = pin1Port ? nodeMap.get(pin1Port.source_port_id) : undefined
  const pin2Node = pin2Port ? nodeMap.get(pin2Port.source_port_id) : undefined
  if (!pin1Node || !pin2Node) {
    throw new Error(
      `Potentiometer "${componentLabel}" is missing required ${!pin1Node ? "pin1" : "pin2"} terminal`,
    )
  }

  if (!isThreePin) {
    const rheostatResistance = Math.max(
      taperFraction * totalResistance,
      minimumResistance,
    )
    const resistorCmd = new ResistorCommand({
      name: sanitizedBase,
      positiveNode: pin1Node,
      negativeNode: pin2Node,
      value: formatResistance(rheostatResistance),
    })
    return [
      new SpiceComponent(sanitizedBase, resistorCmd, [pin1Node, pin2Node]),
    ]
  }

  const pin3Node = pin3Port ? nodeMap.get(pin3Port.source_port_id) : undefined
  if (!pin3Node) {
    throw new Error(
      `Three-pin potentiometer "${componentLabel}" is missing required pin3 terminal`,
    )
  }
  const degenerateLegResistance = Math.max(
    totalResistance / 2,
    FLOOR_RESISTANCE_OHMS,
  )
  const firstLegResistance =
    totalResistance <= minimumResistance * 2
      ? degenerateLegResistance
      : Math.min(
          Math.max(taperFraction * totalResistance, minimumResistance),
          totalResistance - minimumResistance,
        )
  const secondLegResistance =
    totalResistance <= minimumResistance * 2
      ? degenerateLegResistance
      : totalResistance - firstLegResistance

  const firstResistorName = `${sanitizedBase}_1`
  const secondResistorName = `${sanitizedBase}_2`

  const firstResistorCmd = new ResistorCommand({
    name: firstResistorName,
    positiveNode: pin1Node,
    negativeNode: pin2Node,
    value: formatResistance(firstLegResistance),
  })
  const secondResistorCmd = new ResistorCommand({
    name: secondResistorName,
    positiveNode: pin2Node,
    negativeNode: pin3Node,
    value: formatResistance(secondLegResistance),
  })

  return [
    new SpiceComponent(firstResistorName, firstResistorCmd, [
      pin1Node,
      pin2Node,
    ]),
    new SpiceComponent(secondResistorName, secondResistorCmd, [
      pin2Node,
      pin3Node,
    ]),
  ]
}
