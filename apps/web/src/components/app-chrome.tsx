'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { apiRequest } from '../lib/api';

type IconName =
  | 'overview'
  | 'projects'
  | 'datasets'
  | 'cleaning'
  | 'explore'
  | 'analytics'
  | 'dashboards'
  | 'ai'
  | 'reports'
  | 'team'
  | 'settings';

const paths = {
  project: /\/projects\/([^/]+)/,
  workspace: /\/workspaces\/([^/]+)/,
} as const;

function Icon({ name }: { name: IconName }) {
  const pathsByName: Record<IconName, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    projects: <><path d="M3 7h6l2 2h10v10H3z" /><path d="M3 7V5h6l2 2" /></>,
    datasets: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7" /></>,
    cleaning: <><path d="m4 20 7-7" /><path d="m14 4 6 6" /><path d="m12 6 6 6" /><path d="M3 21h7l10-10-7-7L3 14z" /></>,
    explore: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    analytics: <><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" /></>,
    dashboards: <><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="5" rx="1" /><rect x="13" y="10" width="8" height="11" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /></>,
    ai: <><path d="M12 3v3" /><path d="M12 18v3" /><path d="m4.2 6.2 2.1 2.1" /><path d="m17.7 15.7 2.1 2.1" /><path d="M3 12h3" /><path d="M18 12h3" /><circle cx="12" cy="12" r="6" /><path d="M10 11h.01M14 11h.01M10 14h4" /></>,
    reports: <><path d="M6 2h9l4 4v16H6z" /><path d="M14 2v5h5" /><path d="M9 13h6M9 17h6" /></>,
    team: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2" /><path d="M3 20c0-4 2-6 6-6s6 2 6 6" /><path d="M15 15c3 0 5 1.5 5 4" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6 1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
  };
  return <svg aria-hidden="true" className="size-[1.05rem]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">{pathsByName[name]}</svg>;
}

export function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const workspaceId = paths.workspace.exec(pathname)?.[1];
  const projectId = paths.project.exec(pathname)?.[1];
  const projectBase = workspaceId && projectId ? `/app/workspaces/${workspaceId}/projects/${projectId}` : null;
  const navigation: Array<{ label: string; icon: IconName; href: string; active: boolean }> = [
    { label: 'Overview', icon: 'overview', href: '/app', active: pathname === '/app' },
    { label: 'Projects', icon: 'projects', href: '/app', active: pathname === '/app' },
    { label: 'Datasets', icon: 'datasets', href: projectBase ? `${projectBase}/datasets` : '/app', active: pathname.includes('/datasets') && !pathname.match(/\/(cleaning|explore|statistics)/) },
    { label: 'Cleaning', icon: 'cleaning', href: projectBase ? `${projectBase}/datasets` : '/app', active: pathname.includes('/cleaning') },
    { label: 'Explore', icon: 'explore', href: projectBase ? `${projectBase}/datasets` : '/app', active: pathname.includes('/explore') },
    { label: 'Analytics', icon: 'analytics', href: projectBase ? `${projectBase}/datasets` : '/app', active: pathname.includes('/statistics') },
    { label: 'Dashboards', icon: 'dashboards', href: projectBase ? `${projectBase}/dashboards` : '/app', active: pathname.includes('/dashboards') },
    { label: 'AI Analyst', icon: 'ai', href: projectBase ? `${projectBase}/datasets` : '/app', active: pathname.includes('/ai') },
    { label: 'Reports', icon: 'reports', href: projectBase ? `${projectBase}/datasets` : '/app', active: pathname.includes('/reports') },
  ];

  async function logout() {
    await apiRequest('/auth/logout', { method: 'POST', retryAuth: false, body: '{}' }).catch(() => undefined);
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="app-frame">
      <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} type="button" data-open={mobileOpen} />
      <aside className="app-sidebar" data-open={mobileOpen}>
        <Link className="app-logo" href="/app" onClick={() => setMobileOpen(false)}>
          <span className="app-logo-mark"><span /><span /><span /></span><span>HiData</span>
        </Link>
        <nav aria-label="Primary navigation" className="app-nav">
          {navigation.map((item) => (
            <Link aria-current={item.active ? 'page' : undefined} className="app-nav-item" data-active={item.active} href={item.href} key={item.label} onClick={() => setMobileOpen(false)}>
              <Icon name={item.icon} /><span>{item.label}</span>
            </Link>
          ))}
          <span className="app-nav-separator" />
          <Link className="app-nav-item" data-active={pathname.includes('/governance')} href={workspaceId ? `/app/workspaces/${workspaceId}/governance` : '/app'}><Icon name="team" /><span>Team & audit</span></Link>
          <Link className="app-nav-item" data-active={false} href="/app"><Icon name="settings" /><span>Settings</span></Link>
        </nav>
        <div className="app-sidebar-foot">
          <div className="app-workspace-avatar">H</div>
          <div className="min-w-0"><p>Current workspace</p><strong>HiData workspace</strong></div>
          <span aria-hidden="true">⌄</span>
        </div>
      </aside>
      <div className="app-stage">
        <header className="app-topbar">
          <button className="app-menu-button" aria-expanded={mobileOpen} aria-label="Open navigation" onClick={() => setMobileOpen(true)} type="button">☰</button>
          <label className="app-search"><span aria-hidden="true">⌕</span><span className="sr-only">Search HiData</span><input placeholder="Search datasets, projects, dashboards…" type="search" /></label>
          <div className="app-topbar-actions"><button aria-label="Notifications" className="app-icon-button" type="button">♢</button><button className="app-avatar" onClick={() => void logout()} title="Sign out" type="button">HI</button></div>
        </header>
        <div className="app-content">{children}</div>
      </div>
    </div>
  );
}
