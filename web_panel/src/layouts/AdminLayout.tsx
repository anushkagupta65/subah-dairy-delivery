import { Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { cn } from '../utils/cn';

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

interface AdminLayoutProps {
  navItems: NavItem[];
  footer?: ReactNode;
}

/**
 * Responsive admin shell: fixed sidebar on large screens, slide-over drawer
 * below `lg`. Pages render through <Outlet />.
 */
export function AdminLayout({ navItems, footer }: AdminLayoutProps) {
  const [isNavOpen, setIsNavOpen] = useState(false);

  const nav = (
    <nav className="flex flex-col gap-0.5 p-3">
      {navItems.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end
          onClick={() => setIsNavOpen(false)}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors [&_svg]:size-4',
              isActive
                ? 'bg-primary-light text-primary-dark'
                : 'text-ink-secondary hover:bg-surface-muted hover:text-ink',
            )
          }
        >
          {item.icon}
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  const brand = (
    <div className="flex h-16 items-center gap-2 px-6">
      <span className="flex size-8 items-center justify-center rounded-md bg-primary font-bold text-white">S</span>
      <span className="text-lg font-semibold tracking-tight text-primary-dark">Subah</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface lg:flex">
        {brand}
        <div className="flex-1 overflow-y-auto">{nav}</div>
        {footer && <div className="border-t border-line-soft p-3">{footer}</div>}
      </aside>

      {isNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setIsNavOpen(false)} aria-hidden />
          <aside className="relative h-full w-64 bg-surface shadow-popover">
            <div className="flex items-center justify-between pr-3">
              {brand}
              <button
                type="button"
                onClick={() => setIsNavOpen(false)}
                className="rounded-md p-2 text-ink-secondary hover:bg-surface-muted"
                aria-label="Close navigation"
              >
                <X className="size-5" />
              </button>
            </div>
            {nav}
            {footer && <div className="border-t border-line-soft p-3">{footer}</div>}
          </aside>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 flex h-16 items-center border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setIsNavOpen(true)}
            className="rounded-md p-2 text-ink-secondary hover:bg-surface-muted"
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </button>
          <span className="ml-2 font-semibold text-primary-dark">Subah</span>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
