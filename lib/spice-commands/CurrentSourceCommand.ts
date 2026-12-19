import type { BaseSpiceCommand } from "./BaseSpiceCommand"

export interface CurrentSourceCommandProps {
  name: string
  positiveNode: string
  negativeNode: string
  value?: string
  acMagnitude?: string
  acPhase?: string
}

export class CurrentSourceCommand implements BaseSpiceCommand {
  commandName = "current_source" as const
  props: CurrentSourceCommandProps

  constructor(props: CurrentSourceCommandProps) {
    this.props = props
  }

  toSpiceString(): string {
    const { name, positiveNode, negativeNode, value, acMagnitude, acPhase } =
      this.props
    let spiceString = `I${name} ${positiveNode} ${negativeNode}`
    if (value) {
      spiceString += ` ${value}`
    }
    if (acMagnitude || acPhase) {
      spiceString += ` AC ${acMagnitude ?? "1"}`
      if (acPhase) {
        spiceString += ` ${acPhase}`
      }
    }
    return spiceString
  }
}
