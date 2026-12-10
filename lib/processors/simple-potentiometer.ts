import { SpiceComponent } from "lib/spice-classes/SpiceComponent"
import { ResistorCommand } from "lib/spice-commands"
import type { SourcePort, SourceSimplePotentiometer } from "circuit-json"
import { formatResistance, sanitizeIdentifier } from "./helpers"

/**
 * SPICE cannot solve a matrix holding a zero ohm resistor, so every leg of the
 * potentiometer is clamped to this value. It is far below any real
 * potentiometer's total resistance, but large enough for ngspice to converge.
 */
const MINIMUM_SEGMENT_RESISTANCE = 1e-3

/**
 * The taper changes how the wiper position maps onto the two resistance legs.
 * `linear` is the physical default, `log`/`antilog` are approximated with a
 * quadratic curve so the resistance stays continuous and monotonic.
 */
export type PotentiometerTaper = "linear" | "log" | "antilog"

const isWiperPort = (port: SourcePort): boolean =>
  [port.name, ...(port.port_hints ?? [])]
    .filter((label): label is string => typeof label === "string")
    .some((label) => /^(wiper|w|pin2|2)$/i.test(label))

const readWiperPosition = (component: SourceSimplePotentiometer): number => {
  const raw =
    (component as { sim_wiper_position?: unknown }).sim_wiper_position ??
    (component as { wiper_position?: unknown }).wiper_position ??
    (component as { position?: unknown }).position

  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0.5

  return Math.min(1, Math.max(0, raw))
}

const readTaper = (
  component: SourceSimplePotentiometer,
): PotentiometerTaper => {
  const taper =
    (component as { sim_taper?: unknown }).sim_taper ??
    (component as { taper?: unknown }).taper

  return taper === "log" || taper === "antilog" ? taper : "linear"
}

/** Fraction of the total resistance that sits between pin1 and the wiper. */
const wiperFraction = (position: number, taper: PotentiometerTaper): number => {
  if (position <= 0) return 0
  if (position >= 1) return 1
  if (taper === "log") return position * position
  if (taper === "antilog") return 1 - (1 - position) * (1 - position)
  return position
}

const potentiometerResistor = (
  name: string,
  startNode: string,
  endNode: string,
  resistance: number,
): SpiceComponent =>
  new SpiceComponent(
    name,
    new ResistorCommand({
      name,
      positiveNode: startNode,
      negativeNode: endNode,
      value: formatResistance(resistance),
    }),
    [startNode, endNode],
  )

/**
 * A `<potentiometer>` is a two-resistor voltage divider: one resistor between
 * pin1 and the wiper and one between the wiper and pin3, so the two legs always
 * add up to `max_resistance`.
 *
 * Two terminal potentiometers are rheostats (the wiper is bonded to one end of
 * the track), which collapses into a single resistor across both terminals.
 */
export const processSimplePotentiometer = ({
  component,
  componentPorts,
  nodeMap,
}: {
  component: SourceSimplePotentiometer
  componentPorts: SourcePort[]
  nodeMap: Map<string, string>
}): SpiceComponent[] => {
  const maxResistance = component.max_resistance

  if (
    typeof maxResistance !== "number" ||
    !Number.isFinite(maxResistance) ||
    maxResistance <= 0
  ) {
    return []
  }

  const baseName = sanitizeIdentifier(
    component.name ?? component.source_component_id,
    "POT",
  )
  const nodeFor = (port: SourcePort | undefined): string =>
    (port ? nodeMap.get(port.source_port_id) : undefined) ?? "0"

  // Sort by pin number so the wiper is the middle terminal, whatever order the
  // ports happen to be declared in.
  const terminals = componentPorts
    .slice()
    .sort(
      (a, b) =>
        (a.pin_number ?? Number.MAX_SAFE_INTEGER) -
        (b.pin_number ?? Number.MAX_SAFE_INTEGER),
    )

  // Only a three-terminal part has a wiper we can divide across.
  const wiperPort =
    terminals.length > 2
      ? (terminals.find(isWiperPort) ?? terminals[1])
      : undefined
  const [startPort, endPort] = terminals.filter((port) => port !== wiperPort)

  if (!startPort || !endPort) return []

  if (!wiperPort) {
    // Rheostat: two terminals, the wiper is bonded to one of them. The full
    // track resistance is what a two terminal part exposes.
    return [
      potentiometerResistor(
        baseName,
        nodeFor(startPort),
        nodeFor(endPort),
        maxResistance,
      ),
    ]
  }

  const fraction = wiperFraction(
    readWiperPosition(component),
    readTaper(component),
  )

  return [
    potentiometerResistor(
      `${baseName}_upper`,
      nodeFor(startPort),
      nodeFor(wiperPort),
      Math.max(fraction * maxResistance, MINIMUM_SEGMENT_RESISTANCE),
    ),
    potentiometerResistor(
      `${baseName}_lower`,
      nodeFor(wiperPort),
      nodeFor(endPort),
      Math.max((1 - fraction) * maxResistance, MINIMUM_SEGMENT_RESISTANCE),
    ),
  ]
}
