import type * as React from 'react'
import { useRef, useState } from 'react'
import { cn } from '../lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip'

interface TruncatedTextProps {
  text: string
  className?: string
}

export function TruncatedText({ text, className }: TruncatedTextProps): React.ReactElement {
  const ref = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)

  const handleOpenChange = (next: boolean): void => {
    const el = ref.current
    setOpen(next && el !== null && el.scrollWidth > el.clientWidth)
  }

  return (
    <Tooltip open={open} onOpenChange={handleOpenChange}>
      <TooltipTrigger asChild>
        <span ref={ref} className={cn('truncate', className)}>
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-80 break-words">
        {text}
      </TooltipContent>
    </Tooltip>
  )
}
