import type { ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { AppLogo } from '@/components/layout/AppLogo'
import { APP_FULL_NAME, APP_TAGLINE } from '@/config/appConfig'

interface AuthPageLayoutProps {
  children: ReactNode
}

/**
 * Frame for the sign-in and password screens: a brand panel on large screens
 * and the form on a plain surface. Deliberately quiet: no imagery or animation.
 */
export function AuthPageLayout({ children }: AuthPageLayoutProps) {
  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:40px_40px]"
          aria-hidden
        />
        <AppLogo tone="inverse" className="relative" />
        <div className="relative max-w-sm space-y-3">
          <h2 className="text-2xl leading-snug font-semibold text-white">{APP_FULL_NAME}</h2>
          <p className="text-sm leading-relaxed text-white/80">{APP_TAGLINE}</p>
        </div>
        <p className="relative flex items-center gap-2 text-xs text-white/70">
          <ShieldCheck className="size-4" aria-hidden />
          Internal system. Authorised personnel only.
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          <AppLogo className="mb-10 lg:hidden" />
          {children}
        </div>
      </main>
    </div>
  )
}
