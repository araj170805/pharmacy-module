import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Boxes,
  Pill,
  PackagePlus,
  History,
  FileSpreadsheet,
  FileText,
  Truck,
  ShoppingCart,
  Receipt,
  RotateCcw,
  CalendarClock,
  AlertTriangle,
  Bell,
  BarChart3,
  TrendingUp,
  Users,
  ShieldCheck,
  Settings,
  ScrollText,
  LogOut,
  Menu,
  X,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../api/client';
import { PERMISSIONS } from '../constants/permissions';
import { Modal, FormField, inputCls, btnPrimaryCls, btnSecondaryCls } from '../components/ui/TableAndModals';
import { useToast } from '../context/ToastContext';

const NAV_GROUPS = [
  {
    title: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/inventory', label: 'Inventory Overview', icon: Boxes, perm: PERMISSIONS.INVENTORY_READ },
    ],
  },
  {
    title: 'Medicines & Stock',
    items: [
      { to: '/medicines', label: 'Medicine List', icon: Pill, perm: PERMISSIONS.MEDICINE_READ },
      { to: '/stock', label: 'Stock Management', icon: PackagePlus, perm: PERMISSIONS.INVENTORY_READ },
      { to: '/stock/transactions', label: 'Stock Ledger', icon: History, perm: PERMISSIONS.STOCK_LEDGER_READ },
      { to: '/expiry', label: 'Expiry Management', icon: CalendarClock, perm: PERMISSIONS.BATCH_READ },
      { to: '/low-stock', label: 'Low Stock', icon: AlertTriangle, perm: PERMISSIONS.INVENTORY_READ },
    ],
  },
  {
    title: 'Data Import',
    items: [
      { to: '/imports/spreadsheet', label: 'Excel / CSV Import', icon: FileSpreadsheet, perm: PERMISSIONS.IMPORT_READ },
      { to: '/imports/pdf', label: 'PDF Extraction', icon: FileText, perm: PERMISSIONS.IMPORT_READ },
    ],
  },
  {
    title: 'Procurement',
    items: [
      { to: '/suppliers', label: 'Suppliers', icon: Truck, perm: PERMISSIONS.SUPPLIER_READ },
      { to: '/purchases', label: 'Purchases', icon: ShoppingCart, perm: PERMISSIONS.PURCHASE_READ },
    ],
  },
  {
    title: 'Billing & Sales',
    items: [
      { to: '/billing', label: 'Billing / POS', icon: Receipt, perm: PERMISSIONS.BILLING_CREATE },
      { to: '/sales', label: 'Sales History', icon: History, perm: PERMISSIONS.BILLING_READ },
      { to: '/returns', label: 'Sales Returns', icon: RotateCcw, perm: PERMISSIONS.RETURN_READ },
    ],
  },
  {
    title: 'Reports & Alerts',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell, perm: PERMISSIONS.NOTIFICATION_READ },
      { to: '/reports/inventory', label: 'Inventory Reports', icon: BarChart3, perm: PERMISSIONS.REPORT_READ },
      { to: '/reports/sales', label: 'Sales Reports', icon: TrendingUp, perm: PERMISSIONS.REPORT_READ },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/users', label: 'Users', icon: Users, perm: PERMISSIONS.USER_READ },
      { to: '/roles', label: 'Roles & Permissions', icon: ShieldCheck, perm: PERMISSIONS.ROLE_MANAGE },
      { to: '/settings', label: 'Pharmacy Settings', icon: Settings, perm: PERMISSIONS.SETTINGS_MANAGE },
      { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText, perm: PERMISSIONS.AUDIT_READ },
    ],
  },
];

export function AppLayout() {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications-unread-count'],
    queryFn: async () => {
      const res = await apiClient.get('/notifications?limit=1&isRead=false');
      return res.data.data;
    },
    enabled: hasPermission(PERMISSIONS.NOTIFICATION_READ),
    refetchInterval: 60000,
  });

  const unreadCount = notifData?.unreadCount || 0;
  const routeTitleOverrides = {
    '/medicines/new': ['Add medicine', 'Create a catalog record'],
    '/purchases/new': ['Create purchase', 'Receive stock from a supplier'],
  };
  const pageTitles = {
    '/dashboard': ['Dashboard', 'Your pharmacy at a glance'],
    '/inventory': ['Inventory overview', 'Stock levels and batch valuation'],
    '/medicines': ['Medicine catalog', 'Manage your medicine catalog'],
    '/stock': ['Stock management', 'Review and adjust on-hand inventory'],
    '/stock/transactions': ['Stock ledger', 'Audited stock movements'],
    '/imports/spreadsheet': ['Spreadsheet import', 'Import medicine and inventory data'],
    '/imports/pdf': ['PDF extraction', 'Extract purchase data from supplier invoices'],
    '/suppliers': ['Suppliers', 'Manage supplier relationships'],
    '/purchases': ['Purchases', 'Review procurement activity'],
    '/billing': ['Point of sale', 'Create a new customer invoice'],
    '/sales': ['Sales history', 'Review completed invoices'],
    '/returns': ['Sales returns', 'Manage returned items'],
    '/expiry': ['Expiry management', 'Review batches approaching expiry'],
    '/low-stock': ['Low stock', 'Replenishment alerts'],
    '/notifications': ['Notifications', 'Operational alerts and updates'],
    '/reports/inventory': ['Inventory reports', 'Stock valuation and movement'],
    '/reports/sales': ['Sales reports', 'Sales, margin and financial performance'],
    '/users': ['Users', 'Manage pharmacy team access'],
    '/roles': ['Roles & permissions', 'Configure access control'],
    '/settings': ['Pharmacy settings', 'Manage pharmacy preferences'],
    '/audit-logs': ['Audit logs', 'Review recent system activity'],
  };
  const activeTitle =
    routeTitleOverrides[location.pathname] ||
    (location.pathname.startsWith('/medicines/') && location.pathname.endsWith('/edit')
      ? ['Edit medicine', 'Update a catalog record']
      : location.pathname.startsWith('/medicines/')
        ? ['Medicine details', 'Catalog record']
        : location.pathname.startsWith('/batches/')
          ? ['Batch details', 'Inventory record']
          : location.pathname.startsWith('/suppliers/')
            ? ['Supplier details', 'Supplier record']
            : location.pathname.startsWith('/purchases/')
              ? ['Purchase order', 'Procurement record']
              : location.pathname.startsWith('/billing/invoices/')
                ? ['Invoice details', 'Sales record']
                : ['Pharmacy workspace', user?.clinic?.name || '']);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwSaving(true);
    try {
      await apiClient.post('/auth/change-password', pwForm);
      toast.success('Password updated. Please sign in again.');
      setPwModalOpen(false);
      await logout();
      navigate('/login');
    } catch (err) {
      toast.error(err?.response?.data?.error?.message || 'Failed to change password');
    } finally {
      setPwSaving(false);
    }
  };

  const navContent = (
    <div className={`app-sidebar flex h-full flex-col border-r border-[#0D4A43] bg-[#073D38] transition-[width] duration-200 ${sidebarCollapsed ? 'w-[76px]' : 'w-64'}`}>
      <div className={`flex h-[72px] items-center border-b border-white/10 ${sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime-300 text-[#073D38] shadow-sm">
            <Pill className="h-[18px] w-[18px]" />
          </span>
          {!sidebarCollapsed && (
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold tracking-tight text-white">MedCore Pharmacy</span>
              <span className="block max-w-[150px] truncate text-[11px] text-[#AFC9C0]">
                {user?.clinic?.name || 'Pharmacy workspace'}
              </span>
            </span>
          )}
        </div>
        {!sidebarCollapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden rounded-md p-1.5 text-[#D7E5DF] hover:bg-white/10 lg:inline-flex"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          className="rounded-md p-1 text-[#D7E5DF] hover:bg-white/10 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className={`flex-1 overflow-y-auto py-4 ${sidebarCollapsed ? 'px-2' : 'px-3'}`}>
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.perm || hasPermission(item.perm)
          );
          if (!visibleItems.length) return null;

          return (
            <div key={group.title} className="mb-5">
              {!sidebarCollapsed ? (
                <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#AFC9C0]">
                  {group.title}
                </p>
              ) : (
                <div className="mx-auto mb-2 h-px w-8 bg-white/15" />
              )}
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/stock' || item.to === '/medicines'}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `group relative flex min-h-9 items-center rounded-lg text-[13px] font-medium transition-colors ${
                          isActive
                            ? 'bg-lime-300 text-[#073D38] shadow-sm'
                            : 'text-[#D7E5DF] hover:bg-white/10 hover:text-white'
                        } ${sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-2.5'}`
                      }
                      title={sidebarCollapsed ? item.label : undefined}
                    >
                      <span className={`flex min-w-0 items-center ${sidebarCollapsed ? 'justify-center' : 'gap-2.5'}`}>
                        <Icon className="h-[17px] w-[17px] shrink-0 text-current opacity-75" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && item.to === '/notifications' && unreadCount > 0 && (
                        <span className="rounded-full bg-lime-300 px-1.5 py-0.5 text-[10px] font-semibold text-[#073D38]">
                          {unreadCount}
                        </span>
                      )}
                      {sidebarCollapsed && item.to === '/notifications' && unreadCount > 0 && (
                        <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-lime-300" />
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className={`border-t border-white/10 p-3 ${sidebarCollapsed ? 'space-y-2' : 'space-y-3'}`}>
        <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-2.5 px-1'}`} title={sidebarCollapsed ? user?.name : undefined}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-semibold text-white">
            {(user?.name || 'U').trim().slice(0, 1).toUpperCase()}
          </span>
          {!sidebarCollapsed && <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{user?.name}</p>
            <p className="truncate text-[11px] text-[#AFC9C0]">{user?.role}</p>
          </div>}
        </div>
        <div className={`flex ${sidebarCollapsed ? 'flex-col items-center' : 'gap-1.5'}`}>
          <button
            type="button"
            onClick={() => setPwModalOpen(true)}
            title={sidebarCollapsed ? 'Change password' : undefined}
            className={`sidebar-footer-button inline-flex items-center justify-center rounded-lg border py-1.5 text-xs font-medium ${sidebarCollapsed ? 'h-9 w-9' : 'flex-1 gap-1'}`}
          >
            <KeyRound className="h-3.5 w-3.5" /> {!sidebarCollapsed && 'Password'}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title={sidebarCollapsed ? 'Sign out' : undefined}
            className={`sidebar-footer-button sidebar-logout inline-flex items-center justify-center rounded-lg border py-1.5 text-xs font-medium ${sidebarCollapsed ? 'h-9 w-9' : 'flex-1 gap-1'}`}
          >
            <LogOut className="h-3.5 w-3.5" /> {!sidebarCollapsed && 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0">{navContent}</aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-50">{navContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="app-header sticky top-0 z-30 flex min-h-[72px] items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => { setSidebarCollapsed(false); setSidebarOpen(true); }}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="hidden items-center gap-2 text-[11px] text-slate-400 sm:flex">
                <span>Workspace</span><span>/</span><span className="truncate text-slate-500">{activeTitle[0]}</span>
              </div>
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">{activeTitle[0]}</h1>
              <p className="hidden text-xs text-slate-500 sm:block">{activeTitle[1]}</p>
            </div>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 lg:inline-flex"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {hasPermission(PERMISSIONS.BILLING_CREATE) && (
              <button
                type="button"
                onClick={() => navigate('/billing')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-lime-300 px-3 text-xs font-semibold text-[#073D38] hover:bg-lime-400"
              >
                <Plus className="h-4 w-4" /><span className="hidden sm:inline">New bill</span><span className="sm:hidden">Bill</span>
              </button>
            )}
            {hasPermission(PERMISSIONS.NOTIFICATION_READ) && (
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-lime-300 px-1 text-[10px] font-semibold text-[#073D38]">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((open) => !open)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 rounded-lg p-1.5 text-left hover:bg-slate-50"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                  {(user?.name || 'U').trim().slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[140px] sm:block">
                  <span className="block truncate text-xs font-semibold text-slate-800">{user?.name}</span>
                  <span className="block truncate text-[10px] text-slate-500">{user?.role}</span>
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>
              {profileOpen && (
                <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <div className="border-b border-slate-100 px-3 py-2">
                    <p className="truncate text-sm font-semibold text-slate-900">{user?.name}</p>
                    <p className="truncate text-xs text-slate-500">{user?.email || user?.role}</p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setProfileOpen(false); setPwModalOpen(true); }}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <KeyRound className="h-4 w-4" /> Change password
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setProfileOpen(false); handleLogout(); }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="app-main mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:px-8 lg:py-7">
          <Outlet />
        </main>
      </div>

      <Modal open={pwModalOpen} onClose={() => setPwModalOpen(false)} title="Change Password">
        <form onSubmit={handleChangePassword} className="space-y-4">
          <FormField label="Current Password" required>
            <input
              type="password"
              required
              className={inputCls}
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            />
          </FormField>
          <FormField label="New Password (min 8 chars, uppercase & number)" required>
            <input
              type="password"
              required
              minLength={8}
              className={inputCls}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPwModalOpen(false)}
              className={btnSecondaryCls}
            >
              Cancel
            </button>
            <button type="submit" disabled={pwSaving} className={btnPrimaryCls}>
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
