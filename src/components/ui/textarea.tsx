import * as React from 'react'
import { cn } from '../../lib'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(({ className, ...props }, ref) => (
  <textarea className={cn('min-h-28 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm', className)} ref={ref} {...props} />
))
Textarea.displayName = 'Textarea'
