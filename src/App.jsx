import React, { useState, useEffect } from 'react';
import { RestaurantProvider } from './context/RestaurantContext';
import { AuthProvider, useAuth, getRoleMetadata } from './context/AuthContext';
import Navbar from './components/Navbar';
import LandingPage from './components/Landing/LandingPage';
import AuthPage from './components/Auth/AuthPage';
import CustomerPortal from './components/Customer/CustomerPortal';
import DineInQRPortal from './components/Customer/DineInQRPortal';
import KitchenDisplay from './components/Kitchen/KitchenDisplay';
import WaiterDashboard from './components/Waiter/WaiterDashboard';
import SystemManager from './components/System/SystemManager';
import CashierPOS from './components/Cashier/CashierPOS';
import AdminAnalytics from './components/Admin/AdminAnalytics';
import PWABadge from './PWABadge.jsx';
import { ShieldAlert, ArrowRight, LogOut } from 'lucide-react';

const ROUTE_REQUIRED_ROLE = {
  '/online': 'customer',
  '/waiter': 'waiter',
  '/kitchen': 'kitchen',
  '/cashier': 'cashier',
  '/manager': 'manager',
  '/system': 'manager',
  '/admin': 'admin'
};

function MainApp() {
  const { currentUser, loading, logout } = useAuth();

  const [currentPath, setCurrentPath] = useState(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname.toLowerCase();
      if (path && path !== '/') return path;
    }
    return '/';
  });

  const [targetRoleForAuth, setTargetRoleForAuth] = useState('customer');
  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.toLowerCase() || '/';
      setCurrentPath(path);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (path) => {
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', path);
      setCurrentPath(path.split('?')[0].toLowerCase() || '/');
    }
  };

  const handleOpenAuth = (role = 'customer') => {
    setTargetRoleForAuth(role);
    navigateTo('/auth');
  };

  const handleAuthSuccess = (user) => {
    const meta = getRoleMetadata(user?.role || 'customer');
    navigateTo(meta.defaultPath);
  };

  useEffect(() => {
    if (!loading && currentUser && currentPath === '/auth') {
      const meta = getRoleMetadata(currentUser.role);
      navigateTo(meta.defaultPath);
    }
  }, [currentUser, loading, currentPath]);

  const requiredRole = ROUTE_REQUIRED_ROLE[currentPath] || null;
  const isProtectedStationRoute = Boolean(requiredRole);

  // If user tries to access a role dashboard while logged out -> show Login for that role
  if (isProtectedStationRoute && !loading && !currentUser) {
    return (
      <div className="min-h-screen flex flex-col bg-neutral-50 text-neutral-900">
        <AuthPage
          initialRole={requiredRole}
          onBackToHome={() => navigateTo('/')}
          onAuthSuccess={handleAuthSuccess}
        />
        <PWABadge />
      </div>
    );
  }

  // While Firebase auth state is resolving on a protected route
  if (isProtectedStationRoute && loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 text-neutral-600 text-sm">
        Checking session...
      </div>
    );
  }

  const isRoleAuthorized = !requiredRole || (currentUser && currentUser.role === requiredRole);

  const renderProtectedContent = () => {
    if (!isRoleAuthorized && currentUser) {
      const userMeta = getRoleMetadata(currentUser.role);
      const targetMeta = getRoleMetadata(requiredRole);
      return (
        <div className="max-w-md mx-auto mt-16 px-4">
          <div className="bg-white border border-neutral-200 rounded-xl p-6 text-center space-y-4 shadow-xs">
            <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
              <ShieldAlert size={22} />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-neutral-900">Access Restricted</h2>
              <p className="text-xs text-neutral-600">
                You are signed in as <strong>{userMeta.label}</strong>. Only{' '}
                <strong>{targetMeta.label}</strong> accounts can access this dashboard.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => navigateTo(userMeta.defaultPath)}
                className="w-full py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Go to {userMeta.label} Dashboard</span>
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  handleOpenAuth(requiredRole);
                }}
                className="w-full py-2.5 px-4 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut size={14} />
                <span>Sign Out & Login as {targetMeta.label}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (currentPath === '/online') {
      return <CustomerPortal isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />;
    }
    if (currentPath === '/kitchen') return <KitchenDisplay />;
    if (currentPath === '/waiter') return <WaiterDashboard />;
    if (currentPath === '/manager' || currentPath === '/system') return <SystemManager />;
    if (currentPath === '/cashier') return <CashierPOS />;
    if (currentPath === '/admin') return <AdminAnalytics />;
    return null;
  };

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 text-neutral-900 selection:bg-red-600 selection:text-white">
      {/* 1. QR DINE-IN MENU (/dine-in?table=T5&token=...) */}
      {currentPath.startsWith('/dine-in') && (
        <DineInQRPortal onNavigateHome={() => navigateTo('/')} />
      )}

      {/* 2. AUTHENTICATION PAGE (/auth) */}
      {currentPath === '/auth' && (
        <AuthPage
          initialRole={targetRoleForAuth}
          onBackToHome={() => navigateTo('/')}
          onAuthSuccess={handleAuthSuccess}
        />
      )}

      {/* 3. HOME LANDING PAGE (/ or /home) */}
      {(currentPath === '/' || currentPath === '/home') && (
        <LandingPage
          onGetStarted={() => {
            if (currentUser?.role === 'customer') {
              navigateTo('/online');
            } else if (currentUser) {
              navigateTo('/online');
            } else {
              handleOpenAuth('customer');
            }
          }}
          onOpenDineIn={() => navigateTo('/dine-in')}
          onSelectRole={(role) => {
            const meta = getRoleMetadata(role);
            navigateTo(meta.defaultPath);
          }}
        />
      )}

      {/* 4. PROTECTED ROLE DASHBOARDS */}
      {!currentPath.startsWith('/dine-in') &&
        currentPath !== '/auth' &&
        currentPath !== '/' &&
        currentPath !== '/home' && (
          <>
            <Navbar
              onNavigate={navigateTo}
              onOpenAuth={() => handleOpenAuth(requiredRole || 'customer')}
            />
            <main className="flex-1 pb-10">{renderProtectedContent()}</main>
          </>
        )}

      <PWABadge />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <RestaurantProvider>
        <MainApp />
      </RestaurantProvider>
    </AuthProvider>
  );
}
