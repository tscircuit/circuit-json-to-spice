export function applyPotentiometerTaper({
  position,
  taper,
}: {
  position: number
  taper: string
}): number {
  const normalizedTaper = taper.toLowerCase()
  if (
    normalizedTaper === "log" ||
    normalizedTaper === "logarithmic" ||
    normalizedTaper === "audio"
  ) {
    return (81 ** position - 1) / 80
  }
  if (
    normalizedTaper === "antilog" ||
    normalizedTaper === "reverse_log" ||
    normalizedTaper === "reverse-log"
  ) {
    return 1 - (81 ** (1 - position) - 1) / 80
  }
  return position
}
