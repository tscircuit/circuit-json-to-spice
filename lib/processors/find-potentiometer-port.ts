import type { SourcePort } from "circuit-json"

export function findPotentiometerPort({
  componentPorts,
  pinNumber,
  aliases,
}: {
  componentPorts: SourcePort[]
  pinNumber: number
  aliases: string[]
}): SourcePort | null {
  for (const port of componentPorts) {
    const portName = port.name?.toLowerCase()
    if (portName && aliases.includes(portName)) {
      return port
    }
    if (port.port_hints?.some((hint) => aliases.includes(hint.toLowerCase()))) {
      return port
    }
    if (port.pin_number === pinNumber) {
      return port
    }
  }
  return null
}
