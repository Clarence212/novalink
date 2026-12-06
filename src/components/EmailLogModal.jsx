import React from 'react';
import { X, Mail, Clock } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const EmailLogModal = ({ onClose }) => {
  const { emailLog } = useApp();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
        {}
        <div className="flex items-center justify-between border-b border-slate-200 px-7 py-5">
          <div className="flex items-center gap-2">
            <Mail className="w-5 h-5 text-blue-400" />
            <h2 className="text-lg font-bold text-slate-900">System Email Log & Notifications</h2>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">{emailLog.length} records</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close email log" className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
            <X className="w-5 h-5" />
          </button>
        </div>

        {}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-7">
          {emailLog.length === 0 ? (
            <div className="py-16 text-center text-base text-slate-500">No emails dispatched yet.</div>
          ) : (
            emailLog.map((email) => (
              <div key={email.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-base font-bold text-slate-900">{email.subject}</div>
                    <div className="mt-1 text-sm text-blue-800">To: {email.to}</div>
                    <div className="mt-3 whitespace-pre-wrap break-words text-base leading-7 text-slate-700">{email.body}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-sm text-slate-500">
                    <span className={email.status === 'sent' ? 'font-bold text-emerald-700' : email.status === 'failed' ? 'font-bold text-red-700' : 'font-bold text-amber-700'}>{email.status}</span>
                    <Clock className="h-4 w-4" />
                    {email.sentAt}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
