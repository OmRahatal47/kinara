import React, { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth, validateRoleDomain } from '../../context/AuthContext';
import {
  Mail,
  Lock,
  User,
  ArrowRight,
  ArrowLeft,
  ChefHat,
  ShieldCheck,
  UtensilsCrossed,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  BarChart3,
  Coffee,
  CreditCard
} from 'lucide-react';

export default function AuthPage({ initialRole = 'customer', onBackToHome, onAuthSuccess }) {
  const { loginWithEmail, signupWithEmail, loginWithGoogle } = useAuth();

  const [selectedRole, setSelectedRole] = useState(initialRole || 'customer');
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [adminBootstrapped, setAdminBootstrapped] = useState(true);

  useEffect(() => {
    getDoc(doc(db, 'systemConfig', 'adminBootstrap'))
      .then((snap) => setAdminBootstrapped(snap.exists()))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialRole) {
      setSelectedRole(initialRole);
    }
  }, [initialRole]);

  const roles = [
    { id: 'customer', label: 'Guest', domain: '@gmail.com', icon: UtensilsCrossed, hint: 'Dine-In & Reservations' },
    { id: 'waiter', label: 'Waiter', domain: '@waiter.com', icon: Coffee, hint: 'Floor & Table Service' },
    { id: 'kitchen', label: 'Chef', domain: '@staff.com', icon: ChefHat, hint: 'Kitchen Display' },
    { id: 'cashier', label: 'Cashier', domain: '@cashier.com', icon: CreditCard, hint: 'Billing & Payments' },
    { id: 'manager', label: 'Manager', domain: '@admin.com', icon: ShieldCheck, hint: 'Restaurant Operations' },
    { id: 'admin', label: 'Admin', domain: '@admin.com', icon: BarChart3, hint: 'System Administration' }
  ];

  const currentRole = roles.find((r) => r.id === selectedRole) || roles[0];

  const handleApplyDomain = () => {
    const username = email.split('@')[0] || 'staff';
    setEmail(`${username}${currentRole.domain}`);
  };

  const handleRoleChange = (roleId) => {
    setSelectedRole(roleId);
    setErrorMsg('');
    setSuccessMsg('');
    const target = roles.find((r) => r.id === roleId);
    if (email && target) {
      const username = email.split('@')[0];
      setEmail(`${username}${target.domain}`);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!email || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }

    const domainError = validateRoleDomain(email, selectedRole);
    if (domainError) {
      setErrorMsg(domainError);
      return;
    }

    if (isRegister) {
      if (!fullName.trim()) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long.');
        return;
      }
      if (confirmPassword && password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setIsLoading(true);
    try {
      const result = isRegister
        ? await signupWithEmail(email, password, fullName, selectedRole)
        : await loginWithEmail(email, password, selectedRole);

      setIsLoading(false);

      if (result.success) {
        setSuccessMsg(
          isRegister ? 'Account created successfully. Signing in...' : 'Signed in successfully.'
        );
        if (onAuthSuccess) onAuthSuccess(result.user);
      } else {
        setErrorMsg(result.error || 'Authentication failed. Please verify credentials.');
      }
    } catch {
      setIsLoading(false);
      setErrorMsg('An unexpected error occurred. Please try again.');
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setIsLoading(true);
    const result = await loginWithGoogle();
    setIsLoading(false);
    if (result.success) {
      if (onAuthSuccess) onAuthSuccess(result.user);
    } else {
      setErrorMsg(result.error || 'Google sign-in was cancelled or failed.');
    }
  };

  return (
    <div className="min-h-screen w-full bg-neutral-50 text-neutral-800 flex flex-col font-sans">
      <header className="w-full bg-white border-b border-neutral-200 px-6 py-3.5 flex items-center justify-between sticky top-0 z-30">
        <button
          type="button"
          onClick={onBackToHome}
          className="flex items-center gap-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>Back to Home</span>
        </button>

        <span className="text-sm font-bold text-neutral-900 tracking-tight">
          Kokan Kinara
        </span>
      </header>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 my-auto">
        <div className="w-full max-w-lg bg-white border border-neutral-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-5">
          <div className="text-center">
            <h1 className="text-xl font-bold text-neutral-900">
              {isRegister ? 'Create Staff / Guest Account' : 'Sign In to Kokan Kinara'}
            </h1>
            <p className="text-xs text-neutral-500 mt-1">
              {currentRole.hint}
            </p>
          </div>

          <div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 bg-neutral-100 rounded-lg">
              {roles.map((role) => {
                const Icon = role.icon;
                const isSelected = selectedRole === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => handleRoleChange(role.id)}
                    className={`py-2 px-1 text-[11px] font-semibold rounded-md transition-colors flex flex-col items-center justify-center gap-1 cursor-pointer ${
                      isSelected
                        ? 'bg-white text-neutral-900 shadow-2xs'
                        : 'text-neutral-500 hover:text-neutral-900'
                    }`}
                  >
                    <Icon size={14} />
                    <span className="truncate">{role.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex border-b border-neutral-200">
            <button
              type="button"
              onClick={() => {
                setIsRegister(false);
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`flex-1 pb-2.5 text-xs font-semibold text-center cursor-pointer ${
                !isRegister
                  ? 'border-b-2 border-neutral-900 text-neutral-900'
                  : 'text-neutral-400 hover:text-neutral-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setIsRegister(true);
                setErrorMsg('');
                setSuccessMsg('');
              }}
              className={`flex-1 pb-2.5 text-xs font-semibold text-center cursor-pointer ${
                isRegister
                  ? 'border-b-2 border-neutral-900 text-neutral-900'
                  : 'text-neutral-400 hover:text-neutral-600'
              }`}
            >
              Create Account
            </button>
          </div>

          {isRegister && !adminBootstrapped && selectedRole !== 'customer' && selectedRole !== 'admin' && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs space-y-2">
              <p className="font-medium">
                Initial Setup: Create the first <strong>Admin</strong> account first, then add Waiter, Chef, Cashier, and Manager staff inside System Admin.
              </p>
              <button
                type="button"
                onClick={() => handleRoleChange('admin')}
                className="px-2.5 py-1 bg-amber-900 text-white rounded text-[11px] font-semibold cursor-pointer"
              >
                Switch to Admin Setup →
              </button>
            </div>
          )}
          {isRegister && !adminBootstrapped && selectedRole === 'admin' && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              First-time setup: This registers the primary System Admin account and initializes tables &amp; menu in Firestore.
            </div>
          )}
          {isRegister && adminBootstrapped && ['waiter', 'kitchen', 'cashier', 'manager'].includes(selectedRole) && (
            <div className="p-3 rounded-lg bg-neutral-100 border border-neutral-200 text-neutral-700 text-xs">
              Use an email that System Admin or Manager has already added to the Staff Roster.
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div>
                <label className="text-xs font-semibold text-neutral-700 mb-1 block">Full Name</label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    required
                    placeholder="Enter full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-neutral-700">Email Address</label>
                <button
                  type="button"
                  onClick={handleApplyDomain}
                  className="text-[11px] text-neutral-600 hover:underline font-medium cursor-pointer"
                >
                  Use {currentRole.domain}
                </button>
              </div>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="email"
                  required
                  placeholder={`name${currentRole.domain}`}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-neutral-700 mb-1 block">Password</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {isRegister && (
              <div>
                <label className="text-xs font-semibold text-neutral-700 mb-1 block">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-neutral-300 rounded-lg text-sm"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold text-xs sm:text-sm rounded-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{isLoading ? 'Please wait...' : isRegister ? 'Create Account' : 'Sign In'}</span>
              <ArrowRight size={15} />
            </button>
          </form>

          {selectedRole === 'customer' && (
            <div className="pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isLoading}
                className="w-full py-2.5 px-4 bg-white hover:bg-neutral-50 border border-neutral-200 text-neutral-700 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Continue with Google</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
