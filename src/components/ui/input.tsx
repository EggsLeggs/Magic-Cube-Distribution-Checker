import * as React from 'react'
import { cn } from '../../lib'

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(({ className, ...props }, ref) => (
  <input
    className={cn('flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm', className)}
    ref={ref}
    {...props}
  />
))
Input.displayName = 'Input'

export { Input }
