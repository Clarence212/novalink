import React from 'react';
import { Bell, CheckCheck, Settings2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EmptyState } from './ui/Primitives';

const parseUtc = (value) => {
  if (!value) return null;
  const parsed = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDate = (value) => {
  const date = parseUtc(value);
  return date ? date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
};

export const NotificationCenter = ({ onClose, onOpenPreferences }) => {
  const {
    notifications = [], notificationPreferencesReady,
    markNotificationRead, markAllNotificationsRead,
  } = useApp();
  const unread = notifications.filter((item) => !item.readAt).length;

  return (
    <div className="ui-modal-backdrop items-start justify-end p-0 sm:p-4" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="flex h-full w-full flex-col border-l border-slate-200 bg-white text-slate-900 shadow-2xl sm:h-auto sm:max-h-[calc(100vh-2rem)] sm:max-w-md sm:rounded-2xl sm:border" role="dialog" aria-modal="true" aria-labelledby="notification-center-title">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-5">
          <div><h2 id="notification-center-title" className="text-xl font-bold text-slate-900">Notifications</h2><p className="mt-1 text-base text-slate-600">{unread ? `${unread} unread message${unread === 1 ? '' : 's'}` : 'You are all caught up'}</p></div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-200 hover:text-slate-900" aria-label="Close notifications"><X className="h-5 w-5" /></button>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <button type="button" onClick={onOpenPreferences} className="flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-base font-semibold text-blue-800 transition hover:bg-blue-50"><Settings2 className="h-5 w-5" /> Preferences</button>
          {unread > 0 && <button type="button" onClick={markAllNotificationsRead} className="flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-base font-semibold text-slate-700 transition hover:bg-slate-100"><CheckCheck className="h-5 w-5" /> Mark all read</button>}
        </div>

        <div className="flex-1 overflow-y-auto">
          {!notificationPreferencesReady ? (
            <div className="m-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-base leading-6 text-amber-950">In-app notifications will be available after database migration 005 is applied.</div>
          ) : notifications.length === 0 ? (
            <EmptyState icon={Bell} title="No notifications yet" description="Account, payment, reservation, and community updates will appear here." />
          ) : notifications.map((item) => (
            <button key={item.id} type="button" onClick={() => !item.readAt && markNotificationRead(item.id)} className={`block w-full border-b border-slate-100 px-5 py-5 text-left transition hover:bg-blue-50/70 ${item.readAt ? 'bg-white' : 'bg-blue-50/70'}`}>
              <div className="flex items-start gap-3"><span className={`mt-2 h-3 w-3 shrink-0 rounded-full ${item.readAt ? 'bg-slate-300' : 'bg-blue-600 ring-4 ring-blue-100'}`} /><div className="min-w-0"><p className="text-base font-bold text-slate-900">{item.subject}</p><p className="mt-1 text-base leading-6 text-slate-700">{item.body}</p><p className="mt-2 text-sm font-medium text-slate-500">{formatDate(item.createdAt)}</p></div></div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
