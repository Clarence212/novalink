import React, { useEffect, useRef, useState } from 'react';
import { Bell, EllipsisVertical, LogOut, Menu, RefreshCw, User } from 'lucide-react';
import { useApp } from '../context/AppContext';

const formatUpdated = (date) => date ? new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric',
  minute: '2-digit',
}).format(date) : 'Not refreshed yet';

export const Navbar = ({ onSignOut, onOpenNotifications, toggleSidebar }) => {
  const { currentUser, isGuestMode, refreshState, isRefreshing, lastUpdatedAt, notifications = [] } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const roleLabel = isGuestMode ? 'Guest' : currentUser?.role === 'admin'
    ? 'Administrator' : currentUser?.role === 'security'
      ? 'Security Guard' : 'Resident';
  const unreadNotifications = notifications.filter((item) => !item.readAt).length;

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const refresh = async () => {
    await refreshState();
    setMenuOpen(false);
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
        {!isGuestMode && <button onClick={onOpenNotifications} className="relative rounded-xl p-2.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800" aria-label={`Open notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ''}`}><Bell className="h-5 w-5" />{unreadNotifications > 0 && <span className="absolute right-1.5 top-1.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] font-bold leading-4 text-white">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}</button>}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <div className="hidden items-center gap-2 border-l border-slate-200 pl-3 sm:flex">
          <div className="hidden text-right lg:block"><div className="text-sm font-bold leading-tight text-slate-700">{roleLabel}</div><div className="mt-0.5 text-xs font-medium text-slate-500">Secure portal</div></div>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-blue-800 text-white shadow-sm ring-2 ring-blue-100" aria-hidden="true"><User className="h-5 w-5" /></div>
        </div>
        <button onClick={onSignOut} className="hidden rounded-xl p-2.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 md:block" aria-label="Sign out"><LogOut className="h-4 w-4" /></button>

        <div className="relative md:hidden" ref={menuRef}>
          <button type="button" onClick={() => setMenuOpen((open) => !open)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Open account and system menu" aria-expanded={menuOpen}><EllipsisVertical className="h-5 w-5" /></button>
          {menuOpen && <div className="absolute right-0 top-12 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
            <div className="border-b border-slate-100 px-3 py-2.5"><p className="text-sm font-bold text-slate-800">{roleLabel}</p><p className="mt-0.5 text-xs text-slate-500">{!isGuestMode && `Updated ${formatUpdated(lastUpdatedAt)}`}</p></div>
            {!isGuestMode && <button type="button" onClick={refresh} disabled={isRefreshing} className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-100"><RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} /> Refresh data</button>}
            {!isGuestMode && <button type="button" onClick={() => { onOpenNotifications(); setMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-100"><Bell className="h-4 w-4" /> Notifications{unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}</button>}
            <button type="button" onClick={onSignOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" /> Sign out</button>
          </div>}
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-blue-600" />
    </header>
  );
};
