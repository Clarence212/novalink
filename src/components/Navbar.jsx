import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Menu, Moon, RefreshCw, Settings2, Sun, User } from 'lucide-react';
import { useApp } from '../context/AppContext';

const formatUpdated = (date) => date ? new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric',
  minute: '2-digit',
}).format(date) : 'Not refreshed yet';

export const Navbar = ({ onSignOut, onOpenNotifications, onOpenSettings, toggleSidebar, darkMode = false, onDarkModeChange }) => {
  const { currentUser, isGuestMode, refreshState, isRefreshing, lastUpdatedAt, notifications = [] } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const roleLabel = isGuestMode ? 'Guest' : currentUser?.role === 'admin'
    ? 'Administrator' : currentUser?.role === 'security'
      ? 'Security Guard' : 'Resident';
  const unreadNotifications = notifications.filter((item) => !item.readAt).length;
  const isResident = currentUser?.role === 'resident' && !isGuestMode;

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  const refresh = async () => {
    await refreshState();
    setMenuOpen(false);
  };

  const openSettings = () => {
    setMenuOpen(false);
    onOpenSettings?.();
  };

  const signOut = () => {
    setMenuOpen(false);
    onSignOut();
  };

  return (
    <header className="relative sticky top-0 z-40 flex min-h-[60px] shrink-0 items-center justify-between border-b border-slate-200/90 bg-white/95 px-3 py-2 shadow-[0_4px_20px_-16px_rgba(15,23,42,.5)] backdrop-blur-xl sm:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button onClick={toggleSidebar} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 lg:hidden" aria-label="Toggle navigation menu">
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2.5">
          <img src="/NHAI_Insignia.png" alt="NHAI Insignia" className="h-10 w-10 shrink-0 object-contain drop-shadow-sm sm:h-11 sm:w-11" />
          <div className="min-w-0">
            <div className="truncate text-base font-extrabold leading-none tracking-tight text-slate-900">NovaLink Portal</div>
            <div className="mt-1 hidden text-xs font-medium text-slate-500 sm:block">HOA Management System</div>
          </div>
        </div>
      </div>

      <div className="hidden items-center gap-1.5 md:flex">
        {!isGuestMode && <div className="mr-2 text-right"><p className="text-xs font-semibold text-slate-500">Updated {formatUpdated(lastUpdatedAt)}</p></div>}
        {!isGuestMode && <button onClick={refresh} disabled={isRefreshing} className="rounded-xl p-2.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50" aria-label="Refresh system data" title="Refresh system data"><RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} /></button>}
      </div>

      <div className="relative flex items-center gap-1.5 sm:gap-2" ref={menuRef}>
        <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={menuOpen} aria-label="Open profile menu" className="flex items-center gap-2 rounded-xl p-1.5 text-left transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:border-l sm:border-slate-200 sm:pl-3">
          <span className="hidden text-right lg:block"><span className="block text-sm font-bold leading-tight text-slate-700">{roleLabel}</span></span>
          <span className="resident-navbar-avatar flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-600 to-blue-800 text-white shadow-sm ring-2 ring-blue-100" aria-hidden="true">{currentUser?.role === 'resident' && currentUser.profileImagePath ? <img src={currentUser.profileImagePath} alt="" className="h-full w-full object-cover" /> : <User className="h-5 w-5" />}</span>
          <ChevronDown className={`hidden h-4 w-4 text-slate-500 transition sm:block ${menuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {menuOpen && <div className="absolute right-0 top-[calc(100%+.6rem)] z-50 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" role="menu" aria-label="Profile menu">
          <div className="border-b border-slate-100 px-3 py-2.5">
            <p className="text-sm font-bold text-slate-800">{currentUser?.fullName || roleLabel}</p>
            <p className="mt-0.5 text-xs text-slate-500">{currentUser?.email || roleLabel}{!isGuestMode && ` · Updated ${formatUpdated(lastUpdatedAt)}`}</p>
          </div>
          {isResident && <>
            <button type="button" role="menuitem" onClick={openSettings} className="mt-1 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100"><Settings2 className="h-5 w-5 text-blue-700" /> Settings</button>
            <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              <span className="flex items-center gap-3">{darkMode ? <Moon className="h-5 w-5 text-blue-700" /> : <Sun className="h-5 w-5 text-amber-600" />} Dark mode</span>
              <input type="checkbox" className="h-5 w-5 accent-blue-600" checked={darkMode} onChange={(event) => onDarkModeChange?.(event.target.checked)} aria-label="Dark mode" />
            </label>
          </>}
          {!isGuestMode && <>
            <button type="button" role="menuitem" onClick={refresh} disabled={isRefreshing} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} /> Refresh data</button>
            <button type="button" role="menuitem" onClick={() => { onOpenNotifications(); setMenuOpen(false); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100">Notifications{unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}</button>
          </>}
          <div className="my-1 border-t border-slate-100" />
          <button type="button" role="menuitem" onClick={signOut} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" /> Sign out</button>
        </div>}
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-blue-600" />
    </header>
  );
};
