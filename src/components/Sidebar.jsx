import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3, Bell, Calendar, Car, ChevronDown, ClipboardList, CreditCard,
  Eye, Home, Images, LayoutDashboard, Lock, Mail, MessageSquare, Settings2, Shield, Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const adminGroups = [
  { id: 'overview', label: 'Overview', items: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ] },
  { id: 'community', label: 'Community', items: [
    { id: 'homeowners', label: "Homeowners' Records", icon: Home },
    { id: 'user-management', label: 'User Management', icon: Users },
  ] },
  { id: 'finance', label: 'Finance', items: [
    { id: 'dues', label: 'Dues & Payments', icon: CreditCard },
  ] },
  { id: 'operations', label: 'Operations', items: [
    { id: 'reservations', label: 'Reservations', icon: Calendar },
    { id: 'visitor-management', label: 'Visitor Management', icon: Eye },
    { id: 'vehicles', label: 'Vehicle Records', icon: Car },
    { id: 'stickers', label: 'Sticker Renewals', icon: ClipboardList },
  ] },
  { id: 'communication', label: 'Communication', items: [
    { id: 'announcements', label: 'Announcements', icon: Bell },
    { id: 'login-slideshow', label: 'Login Slideshow', icon: Images },
    { id: 'concerns', label: 'Concern Management', icon: MessageSquare },
    { id: 'email-log', label: 'Email Delivery', icon: Mail },
    { id: 'notification-preferences', label: 'Notification Preferences', icon: Settings2 },
  ] },
];

const guardNav = [
  { id: 'dashboard', label: 'Security Overview', icon: LayoutDashboard },
  { id: 'visitor-management', label: 'Visitor Gate', icon: Shield },
  { id: 'announcements', label: 'Announcements', icon: Bell },
  { id: 'notification-preferences', label: 'Notification Preferences', icon: Settings2 },
];

const restrictedModules = ['reservations', 'stickers', 'concerns'];
const residentNav = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'announcements', label: 'Announcements', icon: Bell },
  { id: 'visitor-management', label: 'Visitor Passes', icon: Eye },
  { id: 'dues', label: 'Dues & Payments', icon: CreditCard },
  { id: 'reservations', label: 'Reservations', icon: Calendar },
  { id: 'concerns', label: 'My Concerns', icon: MessageSquare },
  { id: 'vehicles', label: 'My Vehicles', icon: Car },
  { id: 'stickers', label: 'Sticker Renewals', icon: ClipboardList },
  { id: 'notification-preferences', label: 'Notification Preferences', icon: Settings2 },
];

const NavButton = ({ item, activeView, setActiveView, locked }) => {
  const Icon = item.icon;
  const active = activeView === item.id;
  return (
    <button
      type="button"
      onClick={() => !locked && setActiveView(item.id)}
      aria-current={active ? 'page' : undefined}
      aria-disabled={locked}
      className={`group flex min-h-12 w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-base font-semibold transition
        ${active ? 'bg-blue-100 text-blue-950 ring-1 ring-inset ring-blue-200 [box-shadow:inset_3px_0_0_#2563eb]' : locked ? 'cursor-not-allowed text-slate-500' : 'text-slate-700 hover:bg-blue-50 hover:text-blue-950'}`}
    >
      {locked ? <Lock className="h-5 w-5 shrink-0" /> : <Icon className={`h-5 w-5 shrink-0 ${active ? 'text-blue-700' : 'text-slate-500 group-hover:text-blue-700'}`} />}
      <span className="truncate">{item.label}</span>
      {locked && <span className="ml-auto rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">LOCKED</span>}
    </button>
  );
};

export const Sidebar = ({ activeView, setActiveView, isOpen = false }) => {
  const { currentUser, isGuestMode, isRestricted } = useApp();
  const [expanded, setExpanded] = useState(() => Object.fromEntries(adminGroups.map((group) => [group.id, true])));
  const [isScrolling, setIsScrolling] = useState(false);
  const scrollTimer = useRef(null);

  useEffect(() => () => window.clearTimeout(scrollTimer.current), []);

  const showScrollbarWhileScrolling = () => {
    setIsScrolling(true);
    window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => setIsScrolling(false), 900);
  };

  useEffect(() => {
    const group = adminGroups.find((candidate) => candidate.items.some((item) => item.id === activeView));
    if (group) setExpanded((current) => ({ ...current, [group.id]: true }));
  }, [activeView]);

  const simpleNav = isGuestMode
    ? [{ id: 'guest', label: 'Facility Reservation', icon: Calendar }]
    : currentUser?.role === 'security' ? guardNav : residentNav;

  return (
    <aside onScroll={showScrollbarWhileScrolling} aria-label="Primary navigation" className={`sidebar-scrollbar ${isScrolling ? 'is-scrolling' : ''} fixed bottom-0 left-0 top-[60px] z-30 flex h-auto w-72 shrink-0 flex-col overflow-y-auto border-r border-blue-100 bg-slate-50 shadow-[4px_0_20px_-18px_rgba(30,64,175,.35)] transition-transform duration-200 lg:sticky lg:top-0 lg:h-full lg:w-64 ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
      <div className="border-b border-blue-100 bg-white/80 px-5 py-5">
        <p className="ui-eyebrow">{isGuestMode ? 'Guest access' : currentUser?.role === 'admin' ? 'Administrator' : currentUser?.role === 'security' ? 'Security personnel' : 'Resident portal'}</p>
        <p className="mt-1.5 truncate text-base font-bold text-slate-900">{isGuestMode ? 'Guest Visitor' : currentUser?.fullName}</p>
      </div>

      {isRestricted && currentUser?.role === 'resident' && <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-900"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" /><span>Some services are locked until overdue dues are settled.</span></div>}

      <nav className="flex-1 px-3 py-3">
        {currentUser?.role === 'admin' && !isGuestMode ? adminGroups.map((group) => (
          <section key={group.id} className="mb-2">
            <button type="button" onClick={() => setExpanded((current) => ({ ...current, [group.id]: !current[group.id] }))} className="flex min-h-10 w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-bold uppercase tracking-[0.1em] text-slate-500 transition hover:bg-blue-50 hover:text-blue-900" aria-expanded={expanded[group.id]}>
              {group.label}<ChevronDown className={`h-3.5 w-3.5 transition ${expanded[group.id] ? '' : '-rotate-90'}`} />
            </button>
            {expanded[group.id] && <div className="space-y-0.5">{group.items.map((item) => <NavButton key={item.id} item={item} activeView={activeView} setActiveView={setActiveView} />)}</div>}
          </section>
        )) : <div className="space-y-1">{simpleNav.map((item) => <NavButton key={item.id} item={item} activeView={activeView} setActiveView={setActiveView} locked={isRestricted && restrictedModules.includes(item.id)} />)}</div>}
      </nav>
      <div className="border-t border-blue-100 bg-white/90 px-5 py-4 text-sm font-extrabold leading-6 tracking-tight text-blue-800">NovaLink</div>
    </aside>
  );
};
