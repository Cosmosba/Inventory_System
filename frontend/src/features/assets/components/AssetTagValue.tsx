import { cn } from '@/lib/utilities/classNames'

/** The system asset tag in a monospaced face, so similar tags are easy to compare. */
export function AssetTagValue({ assetTag, className }: { assetTag: string; className?: string }) {
  return <span className={cn('font-mono text-[0.8125rem] tracking-tight', className)}>{assetTag}</span>
}
