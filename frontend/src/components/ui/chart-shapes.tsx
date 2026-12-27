import type * as React from 'react'
import { Rectangle, Sector, type BarShapeProps, type PieSectorShapeProps } from 'recharts'

export function fadedBarShape(fill: string, count: number): (props: BarShapeProps) => React.ReactElement {
  return function FadedBar(props: BarShapeProps): React.ReactElement {
    const fillOpacity = count > 1 ? 1 - (props.index / (count - 1)) * 0.75 : 1
    return <Rectangle {...props} fill={fill} fillOpacity={fillOpacity} />
  }
}

export function coloredSectorShape(colors: readonly string[]): (props: PieSectorShapeProps) => React.ReactElement {
  return function ColoredSector(props: PieSectorShapeProps): React.ReactElement {
    return <Sector {...props} fill={colors.at(props.index) ?? props.fill} />
  }
}
