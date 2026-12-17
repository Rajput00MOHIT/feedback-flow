import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  Send,
  MessageSquareWarning,
  BarChart3,
  Zap,
  Plug,
  Settings,
  Bell,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/contacts', label: 'Contacts', icon: Users },
  { to: '/surveys', label: 'Surveys', icon: ClipboardList },
  { to: '/campaigns', label: 'Campaigns', icon: Send },
  { to: '/feedback', label: 'Feedback', icon: MessageSquareWarning },
  { to: '/reports', label: 'Analytics & Reports', icon: BarChart3 },
  { to: '/automations', label: 'Automations', icon: Zap },
  { to: '/integrations', label: 'Integrations', icon: Plug },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const loadNotifications = () => {
    apiRequest<{ notifications: any[] }>('/settings/notifications')
      .then((res) => setNotifications(res.notifications))
      .catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 30000);
    return () => clearInterval(timer);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: string, linkUrl?: string) => {
    await apiRequest(`/settings/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setNotifOpen(false);
    if (linkUrl) navigate(linkUrl);
  };

  return (
    <div className="min-h-screen flex bg-white">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0A0B0D]/30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Light Coinbase Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-[#EEF0F3] flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#EEF0F3]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#0052FF] flex items-center justify-center font-bold text-white text-xs">
              FF
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight text-[#0A0B0D]">FeedbackFlow</div>
              <div className="text-[11px] text-[#8A919E]">SMS Feedback</div>
            </div>
          </div>
          <button
            className="lg:hidden text-[#5B616E] hover:text-[#0A0B0D]"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-2.5 rounded-full text-sm font-semibold ${
                    isActive
                      ? 'bg-[#0052FF] text-white'
                      : 'text-[#5B616E] hover:bg-[#EEF0F3] hover:text-[#0A0B0D]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#EEF0F3]">
          <div className="text-xs text-[#8A919E] truncate">{user?.email}</div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0052FF]">
              {user?.role.replace('_', ' ')}
            </span>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B616E] hover:text-[#0A0B0D]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        <header className="h-16 bg-white border-b border-[#EEF0F3] px-4 sm:px-8 flex items-center justify-between sticky top-0 z-20">
          <button
            className="lg:hidden p-2 rounded-full text-[#5B616E] hover:bg-[#EEF0F3]"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="hidden lg:block text-sm font-medium text-[#5B616E]">
            monday.com &amp; Direct SMS Feedback Operations
          </div>

          <div className="flex items-center gap-3 relative">
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              className="relative p-2.5 rounded-full bg-[#EEF0F3] text-[#0A0B0D] hover:bg-[#E2E5EA]"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#0052FF] text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 bg-white rounded-3xl border border-[#EEF0F3] z-30 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#EEF0F3] flex items-center justify-between bg-[#EEF0F3]">
                  <span className="text-xs font-semibold text-[#0A0B0D]">Notifications</span>
                  <span className="text-xs text-[#5B616E]">{unreadCount} unread</span>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#EEF0F3]">
                  {notifications.length === 0 ? (
                    <div className="p-5 text-xs text-[#8A919E] text-center">No notifications</div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => markRead(n.id, n.linkUrl)}
                        className={`w-full text-left px-5 py-3 hover:bg-[#EEF0F3]/60 ${
                          !n.isRead ? 'bg-[#0052FF]/5' : ''
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#0A0B0D]">{n.title}</div>
                        <div className="text-xs text-[#5B616E] mt-0.5">{n.message}</div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2.5 pl-2">
              <div className="w-9 h-9 rounded-full bg-[#EEF0F3] text-[#0A0B0D] font-semibold text-xs flex items-center justify-center">
                {user?.name?.slice(0, 2).toUpperCase() || 'FF'}
              </div>
              <div className="hidden sm:block">
                <div className="text-xs font-semibold text-[#0A0B0D]">{user?.name}</div>
                <div className="text-[11px] text-[#8A919E]">{user?.role.replace('_', ' ')}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
