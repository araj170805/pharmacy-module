import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingState } from '../components/ui/TableAndModals';

export function ProtectedRoute({ permission, children }) {
  const { isAuthenticated, loading, hasPermission } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingState message="Verifying session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (permission && !hasPermission(permission)) {
    return (
      <div className="p-8">
        <div className="rounded-lg border border-rose-200 bg-white p-6 max-w-md mx-auto text-center">
          <h2 className="text-base font-semibold text-slate-900">Access Restricted</h2>
          <p className="text-sm text-slate-500 mt-1">
            You do not have permission to view this page.
          </p>
        </div>
      </div>
    );
  }

  return children || <Outlet />;
}
