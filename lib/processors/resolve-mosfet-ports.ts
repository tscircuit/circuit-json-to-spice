import type { SourcePort } from "circuit-json"

const TERMINAL_ALIASES = [
  ["drain", new Set(["drain", "d"])],
  ["gate", new Set(["gate", "g"])],
  ["source", new Set(["source", "s"])],
  ["substrate", new Set(["substrate", "body", "bulk", "b"])],
] as const

export interface ResolvedMosfetPorts {
  drainPort?: SourcePort
  gatePort?: SourcePort
  sourcePort?: SourcePort
  substratePort?: SourcePort
}

export const resolveMosfetPorts = (
  componentPorts: SourcePort[],
): ResolvedMosfetPorts => {
  const usedPorts = new Set<SourcePort>()
  const resolved: Record<
    "drain" | "gate" | "source" | "substrate",
    SourcePort | undefined
  > = {
    drain: undefined,
    gate: undefined,
    source: undefined,
    substrate: undefined,
  }

  for (const [terminal, aliases] of TERMINAL_ALIASES) {
    for (const port of componentPorts) {
      if (usedPorts.has(port)) continue
      const normalizedName = port.name?.trim().toLowerCase()
      const matchesName = Boolean(normalizedName && aliases.has(normalizedName))
      const matchesHint =
        port.port_hints?.some((hint) =>
          aliases.has(hint.trim().toLowerCase()),
        ) ?? false
      if (matchesName || matchesHint) {
        resolved[terminal] = port
        usedPorts.add(port)
        break
      }
    }
  }

  for (const [terminal] of TERMINAL_ALIASES) {
    if (resolved[terminal]) continue
    for (const port of componentPorts) {
      if (usedPorts.has(port)) continue
      resolved[terminal] = port
      usedPorts.add(port)
      break
    }
  }

  return {
    drainPort: resolved.drain,
    gatePort: resolved.gate,
    sourcePort: resolved.source,
    substratePort: resolved.substrate,
  }
}
