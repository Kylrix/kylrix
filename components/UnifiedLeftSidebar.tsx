'use client';

import React, { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Box, Paper, Tooltip } from '@/lib/openbricks/primitives';
import {
  FileText as NotesIcon,
  FormInput as FormsIcon,
  Target as GoalsIcon,
  Calendar as EventsIcon,
  Lock as VaultIcon,
  Shield as TotpIcon,
  Settings as SettingsIcon,
  Heart as HeartIcon,
} from 'lucide-react';

import { useAppChrome } from '@/components/providers/AppChromeProvider';
import { useDrawerState } from '@/components/ui/DrawerStateContext';
import { useOverlay } from '@/components/ui/OverlayContext';
import { useSidebar } from '@/components/ui/SidebarContext';
import { useAuth } from '@/context/auth/AuthContext';
import { NativeSidebarMount } from '@/components/layout/NativeSidebarMount';
import { SponsorSidebar } from '@/components/sponsor/SponsorSidebar';
import { NATIVE_SIDEBAR_WIDTHS, useNativeSidebarOptional } from '@/context/RightRailContext';
import WorkspaceSwitcherPanel from '@/components/workspace/WorkspaceSwitcherPanel';
import { FlowContributionHost } from '@/components/flows/FlowContributionHost';
import { useFlowUi } from '@/lib/flows/use-flows';
import { getPublicProductName } from '@/lib/config/product-client';

type NavId = 'note' | 'form' | 'goal' | 'event' | 'vault' | 'totp' | 'settings';

/** Desktop Left Sidebar Primary Items: Ideas, Forms, Goals, Events, Secrets (Vault), TOTPs, Settings */
const NAV_COLORS: Record<NavId, string> = {
  note: '#6366F1',
  form: '#6366F1',
  goal: '#6366F1',
  event: '#6366F1',
  vault: '#6366F1',
  totp: '#6366F1',
  settings: '#6366F1',
};

const WORKSPACE_SIDEBAR_KEY = 'workspace-switcher';
const SPONSOR_SIDEBAR_KEY = 'sponsor';




import { useWorkspace } from '@/context/WorkspaceContext';
import { ChevronDown as WorkspaceChevronIcon, Bot as BotIcon } from 'lucide-react';
import { Sparkles, Briefcase, Home, Heart, Rocket, Code, Leaf, Zap, type LucideIcon } from 'lucide-react';
import { getWorkspaceTheme } from '@/lib/utils/workspace-theme';
import { useWorkspacePresence } from '@/hooks/useWorkspacePresence';

const WORKSPACE_ICON_COMPONENTS: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  briefcase: Briefcase,
  home: Home,
  heart: Heart,
  rocket: Rocket,
  code: Code,
  leaf: Leaf,
  zap: Zap,
};

export function UnifiedLeftSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const navPush = useCallback((href: string) => router.push(href), [router]);
  const { } = useAppChrome();
  const { } = useDrawerState();
  const { isOpen: _isOverlayOpen } = useOverlay();
  const { isCollapsed, userCollapsed } = useSidebar();
  const { user: _user, updatePreferences } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const nativeSidebar = useNativeSidebarOptional();
  const workspaceTheme = getWorkspaceTheme(activeWorkspace);
  const presencePeers = useWorkspacePresence(activeWorkspace?.isPersonal ? null : activeWorkspace?.id);
  const [workspacePanelOpen, setWorkspacePanelOpen] = React.useState(false);
  const [sponsorOpen, setSponsorOpen] = React.useState(false);

  // The rail is shared with idea details / agentic. If another surface takes it
  // over, drop our local state so the trigger highlight stays truthful.
  React.useEffect(() => {
    if (!workspacePanelOpen) return;
    const activeKey = nativeSidebar?.activeKey;
    if (activeKey && activeKey !== WORKSPACE_SIDEBAR_KEY) {
      setWorkspacePanelOpen(false);
    }
  }, [nativeSidebar?.activeKey, workspacePanelOpen]);

  React.useEffect(() => {
    if (!sponsorOpen) return;
    const activeKey = nativeSidebar?.activeKey;
    if (activeKey && activeKey !== SPONSOR_SIDEBAR_KEY) {
      setSponsorOpen(false);
    }
  }, [nativeSidebar?.activeKey, sponsorOpen]);

  React.useEffect(() => {
    setWorkspacePanelOpen(false);
    setSponsorOpen(false);
  }, [pathname]);

  // Only the user's own collapsed preference should dismiss the panel.
  // The effective `isCollapsed` is forced true while the right rail pushes
  // (including by this panel), so reading it here caused an open/close loop.
  React.useEffect(() => {
    if (userCollapsed) setWorkspacePanelOpen(false);
  }, [userCollapsed]);

  const toggleWorkspacePanel = () => {
    setWorkspacePanelOpen((open) => !open);
  };


  const getCurrentTab = (): NavId | null => {
    if (pathname?.startsWith('/app') || pathname?.startsWith('/idea')) return 'note';
    if (pathname?.startsWith('/forms') || pathname?.startsWith('/form')) return 'form';
    if (pathname?.startsWith('/goals') || pathname?.startsWith('/goal')) return 'goal';
    if (pathname?.startsWith('/events') || pathname?.startsWith('/event')) return 'event';
    if (pathname?.startsWith('/vault/totp')) return 'totp';
    if (pathname?.startsWith('/vault')) return 'vault';
    if (pathname?.startsWith('/settings')) return 'settings';
    return null;
  };

  const handleNavChange = (navId: NavId) => {
    const routes: Record<NavId, string> = {
      note: '/app',
      form: '/forms',
      goal: '/goals',
      event: '/events',
      vault: '/vault',
      totp: '/vault/totp',
      settings: '/settings',
    };
    navPush(routes[navId] || '/app');
  };

  const sidebarFlowItems = useFlowUi('sidebar');



  if (pathname?.startsWith('/accounts')) return null;

  const currentTab = getCurrentTab();

  const navItems: { id: NavId; label: string; icon: any }[] = [
    { id: 'note', label: 'Ideas', icon: NotesIcon },
    { id: 'form', label: 'Forms', icon: FormsIcon },
    { id: 'goal', label: 'Goals', icon: GoalsIcon },
    { id: 'event', label: 'Events', icon: EventsIcon },
    { id: 'vault', label: 'Vault', icon: VaultIcon },
    { id: 'totp', label: 'TOTPs', icon: TotpIcon },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];



  return (
    <Box
      component="nav"
      className="kylrix-sidebar"
      sx={{
        width: isCollapsed ? 72 : 240,
        flexShrink: 0,
        height: 'calc(100dvh - 88px)',
        position: 'fixed',
        top: '88px',
        left: 0,
        bottom: 0,
        zIndex: 10,
        display: { xs: 'none', md: 'block' },
        transition: 'width 0.25s cubic-bezier(0.4, 0, 0.2, 1)'}}
    >
      <Paper
        elevation={0}
        sx={{
          height: '100%',
          width: '100%',
          bgcolor: '#000000',
          backgroundImage: 'none',
          borderRight: '1px solid rgba(255, 255, 255, 0.18)',
          borderRadius: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: isCollapsed ? 'center' : 'stretch',
          py: 2,
          px: isCollapsed ? 0 : 1.5,
          boxSizing: 'border-box',
          overflow: 'hidden',
          transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)'}}
      >
        {/* Workspace Switcher Header (Sticky at top) */}
        <Box
          sx={{
            mb: 1.5,
            px: isCollapsed ? 0 : 0.5,
            width: '100%',
            flexShrink: 0,
            position: 'relative',
            zIndex: 2,
          }}
        >
          <Tooltip title={activeWorkspace?.title || 'Workspace'} placement="right" arrow={isCollapsed}>
            <Box
              onClick={toggleWorkspacePanel}
              sx={{
                width: '100%',
                maxWidth: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: isCollapsed ? 'center' : 'space-between',
                gap: 1,
                p: isCollapsed ? 1 : '8px 10px',
                borderRadius: '12px',
                bgcolor: workspacePanelOpen ? '#161412' : 'rgba(255, 255, 255, 0.04)',
                border: workspacePanelOpen ? '1px solid rgba(255, 255, 255, 0.16)' : '1px solid rgba(255, 255, 255, 0.08)',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                minWidth: 0,
                boxSizing: 'border-box',
                '&:hover': {
                  bgcolor: '#161412',
                  borderColor: 'rgba(255, 255, 255, 0.18)'}}}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0, flex: 1 }}>
                <Box
                  sx={{
                    width: 28,
                    height: 28,
                    borderRadius: '8px',
                    bgcolor: workspaceTheme.accentColor ? `${workspaceTheme.accentColor}26` : activeWorkspace?.isAgentic ? 'rgba(99, 102, 241, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                    color: workspaceTheme.accentColor || (activeWorkspace?.isAgentic ? '#818CF8' : '#F59E0B'),
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 900,
                    fontSize: '0.8rem',
                    flexShrink: 0}}
                >
                  {activeWorkspace?.isAgentic ? (
                    <BotIcon size={14} color="#818CF8" />
                  ) : workspaceTheme.icon && WORKSPACE_ICON_COMPONENTS[workspaceTheme.icon] ? (
                    React.createElement(WORKSPACE_ICON_COMPONENTS[workspaceTheme.icon], { size: 14 })
                  ) : (
                    (activeWorkspace?.title || 'W').charAt(0).toUpperCase()
                  )}
                </Box>
                {!isCollapsed && (
                  <Box sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textAlign: 'left' }}>
                    <span
                      style={{
                        display: 'block',
                        color: 'var(--ob-text-strong)',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        fontFamily: 'var(--font-satoshi)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        maxWidth: '100%',
                      }}
                    >
                      {activeWorkspace?.title || 'Workspace'}
                    </span>
                    <span style={{ display: 'block', color: 'var(--ob-text-strong)', opacity: 0.6, fontWeight: 600, fontSize: '0.68rem', fontFamily: 'var(--font-satoshi)' }}>
                      {activeWorkspace?.isPersonal ? 'Default workspace' : activeWorkspace?.isAgentic ? 'Agent workspace' : 'Workspace'}
                    </span>
                  </Box>
                )}
              </Box>
              {!isCollapsed && (
                <WorkspaceChevronIcon
                  size={15}
                  style={{
                    color: 'var(--ob-text-strong)',
                    opacity: 0.7,
                    transition: 'transform 0.2s',
                    transform: workspacePanelOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    flexShrink: 0}}
                />
              )}
            </Box>
          </Tooltip>

          {/* Presence — workspace members online right now */}
          {!isCollapsed && presencePeers.length > 0 && (
            <Box
              sx={{
                mt: 1,
                px: 0.75,
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                minWidth: 0,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                {presencePeers.slice(0, 5).map((peer, index) => (
                  <Box
                    key={peer.userId}
                    title={`${peer.name} is online`}
                    sx={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      bgcolor: workspaceTheme.accentColor || '#6366F1',
                      color: '#fff',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: '0.62rem',
                      fontWeight: 900,
                      border: '2px solid #161412',
                      ml: index === 0 ? 0 : '-6px',
                      position: 'relative',
                      flexShrink: 0,
                    }}
                  >
                    {peer.name.charAt(0).toUpperCase()}
                    <Box
                      sx={{
                        position: 'absolute',
                        bottom: -1,
                        right: -1,
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        bgcolor: '#10B981',
                        border: '1.5px solid #161412',
                      }}
                    />
                  </Box>
                ))}
              </Box>
              <span style={{ fontSize: '0.66rem', fontWeight: 700, color: 'rgba(var(--ob-ink-rgb), 0.45)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {presencePeers.length} online
              </span>
            </Box>
          )}

        </Box>

        {/* Core Nav Items (Scrollable when height is constrained) */}
        <Box
          sx={{
            width: '100%',
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            gap: 0.75,
            px: isCollapsed ? 0 : 0.5,
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isSelected = currentTab === item.id;
            const itemColor = NAV_COLORS[item.id];
            
            const itemContent = (
              <Box
                onClick={() => handleNavChange(item.id)}
                sx={{
                  position: 'relative',
                  width: isCollapsed ? 42 : '100%',
                  height: 40,
                  borderRadius: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: isCollapsed ? 'center' : 'flex-start',
                  px: isCollapsed ? 0 : 1.5,
                  gap: isCollapsed ? 0 : 1.5,
                  cursor: 'pointer',
                  color: isSelected ? itemColor : '#FFFFFF',
                  bgcolor: isSelected ? '#161412' : 'transparent',
                  transition: 'all 0.2s ease',
                  border: isSelected ? `1px solid ${itemColor}44` : '1px solid transparent',
                  boxSizing: 'border-box',
                  flexShrink: 0,
                  mx: isCollapsed ? 'auto' : 0,
                  '&:hover': {
                    color: isSelected ? itemColor : '#FFFFFF',
                    bgcolor: '#161412',
                    ...(isSelected ? {} : { borderColor: 'rgba(255, 255, 255, 0.08)' }),
                  },
                  '&:active': {
                    transform: 'scale(0.98)',
                  },
                }}
              >
                {isSelected && (
                  <Box
                    sx={{
                      position: 'absolute',
                      left: 0,
                      width: 3,
                      height: 18,
                      borderRadius: '0 4px 4px 0',
                      bgcolor: itemColor,
                      boxShadow: `0 0 10px ${itemColor}`,
                    }}
                  />
                )}

                <Icon
                  size={18}
                  strokeWidth={1.8}
                  style={{
                    flexShrink: 0,
                    transition: 'all 0.2s ease',
                    ...(isSelected && {
                      filter: `drop-shadow(0 0 6px ${itemColor}60)`,
                    }),
                  }}
                />

                {!isCollapsed && (
                  <span
                    style={{ 
                      fontFamily: 'var(--font-satoshi)', 
                      fontWeight: isSelected ? 800 : 600, 
                      fontSize: '0.82rem',
                      letterSpacing: '0.01em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.label}
                  </span>
                )}
              </Box>
            );

            if (isCollapsed) {
              return (
                <Tooltip key={item.id} title={item.label} placement="right" arrow>
                  {itemContent}
                </Tooltip>
              );
            }

            return React.cloneElement(itemContent, { key: item.id });
          })}

          {!isCollapsed && sidebarFlowItems.length > 0 && (
            <Box sx={{ mt: 1, pt: 1, borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
              <FlowContributionHost slot="sidebar" variant="sidebar" />
            </Box>
          )}
        </Box>

        {/* Footer CTAs (Compact, space-efficient) */}
        <Box
          sx={{
            mt: 'auto',
            pt: 1.5,
            width: '100%',
            flexShrink: 0,
            borderTop: '1px solid rgba(255, 255, 255, 0.05)',
            display: 'flex',
            flexDirection: 'column',
            gap: 0.75,
            px: isCollapsed ? 0 : 0.5,
          }}
        >
          {/* Sponsor CTA */}
          <Tooltip title={`Sponsor ${getPublicProductName()}`} placement="right" arrow={isCollapsed}>
            <button
              type="button"
              aria-label={`Sponsor ${getPublicProductName()}`}
              onClick={() => setSponsorOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: isCollapsed ? 'center' : 'flex-start',
                gap: isCollapsed ? '0px' : '10px',
                width: isCollapsed ? '42px' : '100%',
                height: '34px',
                borderRadius: '8px',
                cursor: 'pointer',
                color: '#6366F1',
                backgroundColor: 'rgba(99, 102, 241, 0.07)',
                border: '1px solid rgba(99, 102, 241, 0.2)',
                transition: 'all 0.2s ease',
                textDecoration: 'none',
                boxSizing: 'border-box',
                paddingLeft: isCollapsed ? '0px' : '10px',
                paddingRight: isCollapsed ? '0px' : '10px',
                margin: isCollapsed ? '0 auto' : '0',
                font: 'inherit',
                textAlign: 'left',
                appearance: 'none',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = '#818CF8';
                e.currentTarget.style.backgroundColor = 'rgba(99, 102, 241, 0.14)';
                e.currentTarget.style.borderColor = 'rgba(99, 102, 241, 0.4)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = '#6366F1';
                e.currentTarget.style.backgroundColor = 'rgba(99, 102, 241, 0.07)';
                e.currentTarget.style.borderColor = 'rgba(99, 102, 241, 0.2)';
              }}
            >
              <HeartIcon size={15} style={{ flexShrink: 0 }} />
              {!isCollapsed && (
                <span
                  style={{ 
                    fontFamily: 'var(--font-satoshi)', 
                    fontWeight: 700, 
                    fontSize: '0.78rem',
                    letterSpacing: '0.01em',
                  }}
                >
                  Sponsor
                </span>
              )}
            </button>
          </Tooltip>

          {/* GitHub CTA */}
          <Tooltip title="View Source on GitHub" placement="right" arrow={isCollapsed}>
            <a
              href="https://github.com/Kylrix/kylrix"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: isCollapsed ? 'center' : 'flex-start',
                gap: isCollapsed ? '0px' : '10px',
                width: isCollapsed ? '42px' : '100%',
                height: '34px',
                borderRadius: '8px',
                cursor: 'pointer',
                color: 'var(--ob-text-strong)',
                backgroundColor: 'var(--ob-surface)',
                border: '1px solid rgba(var(--ob-ink-rgb), 0.08)',
                transition: 'all 0.2s ease',
                textDecoration: 'none',
                boxSizing: 'border-box',
                paddingLeft: isCollapsed ? '0px' : '10px',
                paddingRight: isCollapsed ? '0px' : '10px',
                margin: isCollapsed ? '0 auto' : '0',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'var(--ob-text-strong)';
                e.currentTarget.style.backgroundColor = 'var(--ob-surface-alt)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.18)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--ob-text-strong)';
                e.currentTarget.style.backgroundColor = 'var(--ob-surface)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
              }}
            >
              <svg 
                style={{ width: '15px', height: '15px', fill: 'currentColor', flexShrink: 0 }} 
                viewBox="0 0 24 24"
              >
                <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              {!isCollapsed && (
                <span
                  style={{ 
                    fontFamily: 'var(--font-satoshi)', 
                    fontWeight: 700, 
                    fontSize: '0.78rem',
                    letterSpacing: '0.01em',
                  }}
                >
                  GitHub
                </span>
              )}
            </a>
          </Tooltip>

          {/* Discord CTA */}
          <Tooltip title="Join our Discord Community" placement="right" arrow={isCollapsed}>
            <a
              href="https://discord.gg/YjF5yCBCmx"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (typeof updatePreferences === 'function') {
                  void updatePreferences({ discordJoined: true }).catch(() => {});
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: isCollapsed ? 'center' : 'flex-start',
                gap: isCollapsed ? '0px' : '10px',
                width: isCollapsed ? '42px' : '100%',
                height: '34px',
                borderRadius: '8px',
                cursor: 'pointer',
                color: 'var(--ob-text-strong)',
                backgroundColor: 'var(--ob-surface)',
                border: '1px solid rgba(88, 101, 242, 0.3)',
                transition: 'all 0.2s ease',
                textDecoration: 'none',
                boxSizing: 'border-box',
                paddingLeft: isCollapsed ? '0px' : '10px',
                paddingRight: isCollapsed ? '0px' : '10px',
                margin: isCollapsed ? '0 auto' : '0',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'var(--ob-text-strong)';
                e.currentTarget.style.backgroundColor = 'var(--ob-surface-alt)';
                e.currentTarget.style.borderColor = 'rgba(88, 101, 242, 0.5)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--ob-text-strong)';
                e.currentTarget.style.backgroundColor = 'var(--ob-surface)';
                e.currentTarget.style.borderColor = 'rgba(88, 101, 242, 0.3)';
              }}
            >
              <svg 
                style={{ width: '15px', height: '15px', fill: 'currentColor', flexShrink: 0 }} 
                viewBox="0 0 127.14 96.36"
              >
                <path d="M107.7,8.07A105.15,105.15,0,0,0,77.26,0a77.19,77.19,0,0,0-3.3,6.83A96.67,96.67,0,0,0,53.22,6.83,77.19,77.19,0,0,0,49.88,0,105.15,105.15,0,0,0,19.44,8.07C3.66,31.58-1.86,54.65,1,77.53A105.73,105.73,0,0,0,32,96.36c2.65-3.6,5-7.46,7-11.5a68.88,68.88,0,0,1-11-5.26c.92-.68,1.82-1.39,2.69-2.13A75.14,75.14,0,0,0,96.5,77.47c.87.74,1.77,1.45,2.69,2.13a68.88,68.88,0,0,1-11,5.26c2,4,4.35,7.9,7,11.5a105.73,105.73,0,0,0,31-18.83C129,54.65,122.68,31.58,107.7,8.07ZM42.45,65.69C36.18,65.69,31,60,31,53S36.18,40.36,42.45,40.36,53.9,46,53.9,53,48.72,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.24,60,73.24,53S78.41,40.36,84.69,40.36,96.14,46,96.14,53,91,65.69,84.69,65.69Z"/>
              </svg>
              {!isCollapsed && (
                <span
                  style={{ 
                    fontFamily: 'var(--font-satoshi)', 
                    fontWeight: 700, 
                    fontSize: '0.78rem',
                    letterSpacing: '0.01em',
                  }}
                >
                  Discord
                </span>
              )}
            </a>
          </Tooltip>
        </Box>
      </Paper>

      <NativeSidebarMount
        active={workspacePanelOpen}
        sidebarKey={WORKSPACE_SIDEBAR_KEY}
        width={NATIVE_SIDEBAR_WIDTHS.compact}
        title="Agent Workspaces"
      >
        <WorkspaceSwitcherPanel onClose={() => setWorkspacePanelOpen(false)} />
      </NativeSidebarMount>

      <SponsorSidebar open={sponsorOpen} onClose={() => setSponsorOpen(false)} />
    </Box>
  );
}
