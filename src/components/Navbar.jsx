import React, { useState } from 'react';
import { useAuth, getRoleMetadata } from '../context/AuthContext';
import { LogOut, ChevronDown } from 'lucide-react';

export default function Navbar({ onNavigate, onOpenAuth }) {
  const { currentUser, logout } = useAuth();
  const [showUserMenu, setShowUserMenu] = useState(false);

  const handleNav = (path) => {
    if (onNavigate) {
      onNavigate(path);
    } else if (typeof window !== 'undefined') {
      window.location.href = path;
    }
  };

  const roleMeta = currentUser ? getRoleMetadata(currentUser.role) : null;

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
        <div
          className="flex items-center gap-2 cursor-pointer select-none shrink-0"
          onClick={() => handleNav('/')}
        >
          <img
            src="/favicon.svg?v=2"
            alt="Kokan Kinara"
            className="w-7 h-7 rounded-md shrink-0"
          />
          <span className="text-lg font-bold tracking-tight text-neutral-900">
            Kokan Kinara
          </span>
          {roleMeta && (
            <span className="hidden sm:inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 border border-neutral-200">
              {roleMeta.label}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {currentUser ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-neutral-50 border border-neutral-200 text-left cursor-pointer"
              >
                <div className="w-6 h-6 rounded-full bg-neutral-900 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {currentUser.displayName ? currentUser.displayName[0].toUpperCase() : 'U'}
                </div>
                <div className="hidden sm:block">
                  <div className="text-xs font-semibold text-neutral-900 truncate max-w-[120px] leading-tight">
                    {currentUser.displayName || 'User'}
                  </div>
                  <div className="text-[10px] text-neutral-500 capitalize">
                    {currentUser.roleLabel || currentUser.role}
                  </div>
                </div>
                <ChevronDown size={13} className="text-neutral-400" />
              </button>

              {showUserMenu && (
                <div className="absolute right-0 top-11 w-56 p-2 z-50 shadow-lg bg-white border border-neutral-200 rounded-xl text-xs text-neutral-900">
                  <div className="p-2 border-b border-neutral-100 mb-1">
                    <div className="font-semibold text-neutral-900">
                      {currentUser.displayName || 'User'}
                    </div>
                    <div className="text-[11px] text-neutral-500 font-mono truncate">
                      {currentUser.email}
                    </div>
                    <div className="text-[10px] font-bold text-neutral-600 uppercase mt-1">
                      {currentUser.roleLabel || currentUser.role}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setShowUserMenu(false);
                      if (onOpenAuth) onOpenAuth();
                    }}
                    className="w-full text-left p-2 rounded-lg hover:bg-rose-50 text-rose-600 flex items-center gap-2 font-semibold cursor-pointer"
                  >
                    <LogOut size={13} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="text-xs font-semibold px-3.5 py-1.5 text-neutral-700 hover:text-neutral-900 border border-neutral-200 rounded-lg hover:bg-neutral-50 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
