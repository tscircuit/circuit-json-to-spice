import { parseSpiceNetlist } from "spicets"

export function parseSpiceSubckt(
  source: string,
): { modelName: string; pinNames: string[] } | null {
  const subckt = parseSpiceNetlist(source).subckts[0]
  if (!subckt || subckt.pins.length === 0) return null
  return {
    modelName: subckt.name,
    pinNames: subckt.pins.map((pin) => pin.name),
  }
}
