import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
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
  const toast = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-64">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
        <div>
          <span className="text-sm font-semibold text-slate-900 tracking-tight">
            MedCore Pharmacy
          </span>
          <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
            {user?.clinic?.name || 'Pharmacy Module'}
          </p>
        </div>
        <button
          type="button"
          className="lg:hidden text-slate-500"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.perm || hasPermission(item.perm)
          );
          if (!visibleItems.length) return null;

          return (
            <div key={group.title}>
              <p className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/stock' || item.to === '/medicines'}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                          isActive
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.to === '/notifications' && unreadCount > 0 && (
                        <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {unreadCount}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-2">
        <div className="px-2">
          <p className="text-xs font-medium text-slate-900 truncate">{user?.name}</p>
          <p className="text-[11px] text-slate-500 truncate">{user?.role}</p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setPwModalOpen(true)}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-3.5 w-3.5" /> Password
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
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
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-md border border-slate-200 p-1.5 text-slate-600"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-xs text-slate-500 hidden sm:inline">
              Clinic Scope: <strong className="text-slate-700">{user?.clinic?.code}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            {hasPermission(PERMISSIONS.BILLING_CREATE) && (
              <button
                type="button"
                onClick={() => navigate('/billing')}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                New Bill / POS
              </button>
            )}
            {hasPermission(PERMISSIONS.NOTIFICATION_READ) && (
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                className="relative rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] rounded-full bg-rose-600 px-1 text-[10px] font-semibold text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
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
