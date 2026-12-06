'use client';

import React, { useMemo, useCallback, useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  FileText as NotesIcon,
  Target as GoalsIcon,
  Lock as VaultIcon,
  Settings as SettingsIcon,
  Plus,
} from 'lucide-react';

import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { useFAB } from '@/context/FABContext';

/**
 * Persistent unified bottom bar with integrated central FAB.
 * Order: ideas → goals → [ CENTRAL FAB ] → vault → settings
 */
export function UnifiedBottomBar() {
  const pathname = usePathname();
  const { open: openUnified } = useUnifiedDrawer();
  const { config } = useFAB();

  const currentTab = useMemo(() => {
    if (pathname?.startsWith('/app') || pathname?.startsWith('/idea') || pathname?.startsWith('/notes')) return 'note';
    if (pathname?.startsWith('/goals') || pathname?.startsWith('/goal') || pathname?.startsWith('/events') || pathname?.startsWith('/event')) return 'goal';
    if (pathname?.startsWith('/forms') || pathname?.startsWith('/form')) return 'goal';
    if (pathname?.startsWith('/vault') || pathname?.startsWith('/totp') || pathname?.startsWith('/credentials')) return 'vault';
    if (pathname?.startsWith('/settings')) return 'settings';
    return null;
  }, [pathname]);

  const primarySurfaceColor = useMemo(() => {
    if (config.mainColor) return config.mainColor;
    return '#6366F1';
  }, [config.mainColor]);

  const defaultMainClick = useCallback(() => {
    if (pathname?.startsWith('/goals') || pathname?.startsWith('/goal')) {
      window.dispatchEvent(new CustomEvent('kylrix:open-create-goal'));
      return;
    }
    if (pathname?.startsWith('/events') || pathname?.startsWith('/event')) {
      window.dispatchEvent(new CustomEvent('kylrix:open-create-event'));
      return;
    }
    if (pathname?.startsWith('/vault') || pathname?.startsWith('/totp') || pathname?.startsWith('/credentials')) {
      window.dispatchEvent(new CustomEvent('kylrix:vault-add'));
      return;
    }
    // Default: unconditionally open note / object create drawer
    openUnified('note', { isPublic: false, isGuest: false });
  }, [pathname, openUnified]);

  const fabActions = config.actions || [];
  const [actionsOpen, setActionsOpen] = useState(false);

  useEffect(() => {
    setActionsOpen(false);
  }, [pathname]);

  const handleFabClick = useCallback(() => {
    if (fabActions.length > 0) {
      setActionsOpen((open) => !open);
      return;
    }
    if (config.onMainClick) {
      try {
        config.onMainClick();
        return;
      } catch (e) {
        console.error('Error invoking config.onMainClick:', e);
      }
    }
    defaultMainClick();
  }, [config, defaultMainClick, fabActions.length]);

  const runFabAction = useCallback(
    (onClick?: () => void, href?: string) => {
      setActionsOpen(false);
      if (href) {
        window.location.href = href;
        return;
      }
      try {
        onClick?.();
      } catch (e) {
        console.error('Error invoking FAB action:', e);
      }
    },
    [],
  );

  const leftNavItems = [
    { key: 'note', route: '/app', icon: NotesIcon, label: 'Ideas' },
    { key: 'goal', route: '/goals', icon: GoalsIcon, label: 'Goals' },
  ];

  const rightNavItems = [
    { key: 'vault', route: '/vault', icon: VaultIcon, label: 'Vault' },
    { key: 'settings', route: '/settings', icon: SettingsIcon, label: 'Settings' },
  ];

  // Fixed persistent bottom navbar for the six core surfaces:
  // 1. idea (/app, /notes, /idea)
  // 2. form (/forms, /form)
  // 3. goals (/goals, /goal)
  // 4. events (/events, /event)
  // 5. secrets (/vault, /credentials)
  // 6. totp (/vault/totp, /totp)
  const isIdeaRoute = Boolean(
    pathname === '/app' ||
    pathname?.startsWith('/app/') ||
    pathname === '/idea' ||
    pathname?.startsWith('/idea/') ||
    pathname === '/notes' ||
    pathname?.startsWith('/notes/')
  );

  const isFormRoute = Boolean(
    pathname === '/forms' ||
    pathname?.startsWith('/forms/') ||
    pathname === '/form' ||
    pathname?.startsWith('/form/')
  );

  const isGoalsRoute = Boolean(
    pathname === '/goals' ||
    pathname?.startsWith('/goals/') ||
    pathname === '/goal' ||
    pathname?.startsWith('/goal/')
  );

  const isEventsRoute = Boolean(
    pathname === '/events' ||
    pathname?.startsWith('/events/') ||
    pathname === '/event' ||
    pathname?.startsWith('/event/')
  );

  const isSecretsRoute = Boolean(
    (pathname === '/vault' || pathname?.startsWith('/vault/') || pathname === '/credentials' || pathname?.startsWith('/credentials/')) &&
    !pathname?.startsWith('/vault/reset')
  );

  const isTotpRoute = Boolean(
    pathname === '/vault/totp' ||
    pathname?.startsWith('/vault/totp/') ||
    pathname === '/totp' ||
    pathname?.startsWith('/totp/')
  );

  const isAllowedSurface =
    isIdeaRoute ||
    isFormRoute ||
    isGoalsRoute ||
    isEventsRoute ||
    isSecretsRoute ||
    isTotpRoute;

  const isSpecificPostPage = Boolean(
    pathname?.match(/^\/connect\/post\/[^/]+$/) || pathname?.startsWith('/moment/')
  );
  const isSpecificProjectPage = Boolean(pathname?.match(/^\/workspace\/[^/]+$/));

  if (
    !isAllowedSurface ||
    isSpecificProjectPage ||
    isSpecificPostPage
  ) {
    return null;
  }

  return (
    <footer
      className="fixed left-0 right-0 bottom-0 z-[1300] block md:hidden pointer-events-auto select-none"
      style={{ touchAction: 'manipulation' }}
    >
      <div className="w-full bg-[#000000] border-t-2 border-[#FFFFFF]/30 rounded-t-[24px] px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl">
        <nav className="flex w-full items-center justify-around h-[64px]" aria-label="Bottom Navigation">
          {leftNavItems.map((item) => {
            const Icon = item.icon;
            const isSelected = currentTab === item.key;
            const itemColor = '#6366F1';

            return (
              <Link
                key={item.key}
                href={item.route}
                aria-current={isSelected ? 'page' : undefined}
                onClick={(e) => {
                  if (pathname === item.route) {
                    e.preventDefault();
                  }
                }}
                className="flex flex-col items-center justify-center flex-1 h-full py-1 rounded-xl transition-transform active:scale-95 cursor-pointer no-underline group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
                style={{
                  color: isSelected ? itemColor : '#FFFFFF',
                  opacity: 1,
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <div className="relative flex items-center justify-center transition-all">
                  <Icon
                    size={22}
                    strokeWidth={isSelected ? 2.3 : 1.8}
                    className="transition-all duration-200"
                    style={{
                      color: isSelected ? itemColor : '#FFFFFF',
                      filter: isSelected ? `drop-shadow(0 0 6px ${itemColor}80)` : undefined,
                    }}
                  />
                  {isSelected && (
                    <div
                      className="absolute -bottom-1.5 w-1.5 h-1.5 rounded-full animate-fadeIn"
                      style={{ backgroundColor: itemColor }}
                    />
                  )}
                </div>
                <span
                  className="text-[10px] font-bold mt-1 tracking-tight font-satoshi transition-colors"
                  style={{
                    color: isSelected ? itemColor : '#FFFFFF',
                    fontFamily: 'var(--font-satoshi)',
                  }}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}

          {/* CENTRAL INTEGRATED FAB ITEM */}
          <div className="relative flex items-center justify-center px-1">
            {actionsOpen && fabActions.length > 0 && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-52 rounded-2xl border border-white/10 bg-[#161412] shadow-[0_12px_40px_rgba(0,0,0,0.6)] p-1.5 flex flex-col gap-0.5 z-50">
                {config.onMainClick && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      try {
                        config.onMainClick?.();
                      } catch (e) {
                        console.error('Error invoking config.onMainClick:', e);
                      }
                    }}
                    className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-xs font-bold text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    style={{ color: primarySurfaceColor }}
                  >
                    <Plus size={15} style={{ color: primarySurfaceColor }} />
                    Quick create
                  </button>
                )}
                {fabActions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => runFabAction(action.onClick, action.href)}
                    className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-xs font-bold text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <span className="text-[#9B9691]">{action.icon}</span>
                    {action.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleFabClick}
              aria-label="Create new item"
              title="Create new item"
              className="flex items-center justify-center w-12 h-12 rounded-2xl text-black shadow-lg transition-all duration-300 active:scale-90 border border-black/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
              style={{
                backgroundColor: primarySurfaceColor,
                boxShadow: `0 6px 20px ${primarySurfaceColor}66`,
              }}
            >
              {config.mainIcon || <Plus size={26} strokeWidth={3} className="text-black transition-transform duration-200" />}
            </button>
          </div>

          {rightNavItems.map((item) => {
            const Icon = item.icon;
            const isSelected = currentTab === item.key;
            const itemColor = '#6366F1';

            return (
              <Link
                key={item.key}
                href={item.route}
                aria-current={isSelected ? 'page' : undefined}
                onClick={(e) => {
                  if (pathname === item.route) {
                    e.preventDefault();
                  }
                }}
                className="flex flex-col items-center justify-center flex-1 h-full py-1 rounded-xl transition-transform active:scale-95 cursor-pointer no-underline group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
                style={{
                  color: isSelected ? itemColor : '#FFFFFF',
                  opacity: 1,
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                <div className="relative flex items-center justify-center transition-all">
                  <Icon
                    size={22}
                    strokeWidth={isSelected ? 2.3 : 1.8}
                    className="transition-all duration-200"
                    style={{
                      color: isSelected ? itemColor : '#FFFFFF',
                      filter: isSelected ? `drop-shadow(0 0 6px ${itemColor}80)` : undefined,
                    }}
                  />
                  {isSelected && (
                    <div
                      className="absolute -bottom-1.5 w-1.5 h-1.5 rounded-full animate-fadeIn"
                      style={{ backgroundColor: itemColor }}
                    />
                  )}
                </div>
                <span
                  className="text-[10px] font-bold mt-1 tracking-tight font-satoshi transition-colors"
                  style={{
                    color: isSelected ? itemColor : '#FFFFFF',
                    fontFamily: 'var(--font-satoshi)',
                  }}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </footer>
  );
}
