import type { CSSProperties, ReactNode } from 'react';
import { pageDescription, pageLabel } from '../navigation';
import { useSidebar } from '../hooks/useSidebar';
import type { Session } from '../types';
import { HeaderClock } from './HeaderClock';
import { NotificationMenu } from './NotificationMenu';
import { ProfileMenu } from './ProfileMenu';
import { Sidebar } from './Sidebar';
import '../styles/workspace-shell.css';
export function WorkspaceLayout({
  session,
  page,
  nav,
  unread,
  busy,
  onNavigate,
  onSignOut,
  onSignIn,
  onOpenPath,
  onNotificationsChanged,
  children,
  hidePageHeading = false,
  breadcrumbs,
}: {
  session: Session;
  page: string;
  nav: string[];
  unread: number | null;
  busy: boolean;
  onNavigate: (page: string) => Promise<void>;
  onSignOut: () => void;
  onSignIn: () => void;
  onOpenPath: (path: string) => void;
  onNotificationsChanged: () => void;
  children: ReactNode;
  hidePageHeading?: boolean;
  breadcrumbs?: string[];
}) {
  const sidebar = useSidebar();
  return (
    <div
      className={`app-layout ${sidebar.expanded ? 'sidebar-expanded' : 'sidebar-collapsed'}`}
      style={
        sidebar.width !== null && !sidebar.mobile
          ? ({ '--sidebar-expanded-width': `${sidebar.width}px` } as CSSProperties)
          : undefined
      }
    >
      <Sidebar
        width={sidebar.width}
        session={session}
        busy={busy}
        onSignOut={onSignOut}
        onSignIn={onSignIn}
        onResize={sidebar.setWidth}
        expanded={sidebar.expanded}
        mobile={sidebar.mobile}
        page={page}
        nav={nav}
        onToggle={sidebar.toggle}
        onNavigate={onNavigate}
      />
      <div className="main-wrap">
        <header className="workspace-header">
          <nav className="workspace-breadcrumbs" aria-label="Breadcrumb">
            <span>Fleet office</span>
            {(breadcrumbs ?? [pageLabel(page)]).map((label, index, items) => (
              <BreadcrumbSegment key={index} label={label} current={index === items.length - 1} />
            ))}
          </nav>
          <div className="header-actions">
            <HeaderClock />
            {session.user && (
              <NotificationMenu
                unread={unread}
                onOpenPath={onOpenPath}
                onChanged={onNotificationsChanged}
              />
            )}
            <ProfileMenu
              session={session}
              busy={busy}
              direction="down"
              variant="header"
              onNavigate={onNavigate}
              onSignOut={onSignOut}
              onSignIn={onSignIn}
            />
          </div>
        </header>
        <main className="content">
          {!hidePageHeading && (
            <div className="page-heading">
              <div>
                <span className="eyebrow">WEE CHIN / COMPANY OPERATIONS</span>
                <h1>{page === 'Overview' ? 'Your fleet office' : pageLabel(page)}</h1>
                <p className="muted">{pageDescription(page)}</p>
              </div>
            </div>
          )}
          {children}{' '}
          <footer>
            Wee Chin Fleet Office <span>Private operations workspace</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

function BreadcrumbSegment({ label, current }: { label: string; current: boolean }) {
  return (
    <>
      <span className="header-divider" aria-hidden="true">
        /
      </span>
      <span aria-current={current ? 'page' : undefined}>{label}</span>
    </>
  );
}
