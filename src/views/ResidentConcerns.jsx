import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  AlertCircle, CalendarDays, Check, CheckCheck, CheckCircle, Clock3, History as HistoryIcon, LifeBuoy,
  MessageCircle, MessageSquare, Plus, Send, X,
} from 'lucide-react';
import { EmptyState, PageHeader } from '../components/ui/Primitives';

const statusConfig = {
  pending: { label: 'Awaiting review', style: 'border-amber-200 bg-amber-50 text-amber-900', icon: Clock3 },
  'in-progress': { label: 'In progress', style: 'border-blue-200 bg-blue-50 text-blue-900', icon: AlertCircle },
  resolved: { label: 'Resolved', style: 'border-emerald-200 bg-emerald-50 text-emerald-900', icon: CheckCircle },
};

const dateLabel = (value) => {
  if (!value) return 'Just now';
  const date = new Date(String(value).replace(' ', 'T') + (String(value).endsWith('Z') ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
};

const concernReference = (id) => String(id || '').replaceAll('-', '').slice(0, 8).toUpperCase();

export const ResidentConcerns = () => {
  const { currentUser, currentHomeowner, concerns, homeowners, concernChatReady, submitConcern, replyToConcern, updateConcernStatus, refreshState } = useApp();
  const isAdmin = currentUser?.role === 'admin';
  const [showForm, setShowForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [form, setForm] = useState({ concernType: 'Maintenance', subject: '', description: '' });
  const [selectedId, setSelectedId] = useState(null);
  const [message, setMessage] = useState('');
  const [replyStatus, setReplyStatus] = useState('in-progress');
  const threadEndRef = useRef(null);
  const selectedConcern = concerns.find((item) => item.id === selectedId) || null;
  const myConcerns = useMemo(() => (isAdmin
    ? [...concerns].sort((a, b) => new Date(b.updatedAt || b.submittedAt) - new Date(a.updatedAt || a.submittedAt))
    : concerns.filter((item) => item.homeownerId === currentHomeowner?.id)), [concerns, currentHomeowner?.id, isAdmin]);
  const openCount = myConcerns.filter((item) => item.status !== 'resolved').length;
  const resolvedCount = myConcerns.length - openCount;
  const visibleConcerns = myConcerns.filter((item) => (item.status === 'resolved') === showHistory);
  const concernTypes = ['Maintenance', 'Security', 'Noise Complaint', 'Sanitation', 'Billing Inquiry', 'Request', 'Other'];

  useEffect(() => {
    if (!selectedId) return undefined;
    const timer = window.setInterval(() => refreshState(true), 8000);
    return () => window.clearInterval(timer);
  }, [refreshState, selectedId]);

  useEffect(() => {
    if (selectedConcern) threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [selectedConcern?.messages?.length, selectedId]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const result = await submitConcern(form);
    if (result.success) {
      setForm({ concernType: 'Maintenance', subject: '', description: '' });
      setShowForm(false);
      if (result.id) setSelectedId(result.id);
    }
  };

  const handleReply = async (event) => {
    event.preventDefault();
    if (!selectedConcern || !message.trim()) return;
    const result = await replyToConcern(selectedConcern.id, message.trim());
    if (result.success) setMessage('');
  };

  const handleStatusChange = async (event) => {
    if (!selectedConcern) return;
    const nextStatus = event.target.value;
    setReplyStatus(nextStatus);
    const result = await updateConcernStatus(selectedConcern.id, nextStatus);
    if (!result.success) setReplyStatus(selectedConcern.status);
  };

  const openConcern = (concern) => {
    setSelectedId(concern.id);
    setMessage('');
    setReplyStatus(concern.status === 'resolved' ? 'resolved' : 'in-progress');
  };

  return (
    <div className="resident-feature-page mx-auto w-full max-w-[1600px] space-y-7 p-5 sm:p-8">
      <PageHeader
        eyebrow="Community support"
        title={isAdmin ? 'Concern Management' : 'My Concerns'}
        description={isAdmin ? 'Review resident concerns and share a clear update.' : 'Send a concern to the HOA and follow its progress here.'}
        actions={!isAdmin && <button type="button" onClick={() => setShowForm((value) => !value)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white shadow-sm hover:bg-blue-800"><Plus className="h-5 w-5" /> Submit a concern</button>}
      />

      <section className="resident-feature-banner flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div className="flex items-start gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-blue-700 shadow-sm"><LifeBuoy className="h-7 w-7" /></span>
          <div><h2 className="text-xl font-extrabold text-slate-900">{isAdmin ? 'Incoming requests' : 'We’re here to help'}</h2><p className="mt-1 max-w-3xl text-base leading-7 text-slate-700">{isAdmin ? 'Open a concern to read its history and send an update.' : 'Submit a concern, then follow the HOA response and continue the conversation here.'}</p></div>
        </div>
        <div className="grid grid-cols-3 gap-3 sm:min-w-[390px]">
          <div className="rounded-2xl border border-white/80 bg-white/85 p-4"><p className="text-sm font-semibold text-slate-600">Concerns</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{myConcerns.length}</p></div>
          <div className="rounded-2xl border border-white/80 bg-white/85 p-4"><p className="text-sm font-semibold text-slate-600">Open</p><p className="mt-1 text-2xl font-extrabold text-blue-800">{openCount}</p></div>
          <div className="rounded-2xl border border-white/80 bg-white/85 p-4"><p className="text-sm font-semibold text-slate-600">Resolved</p><p className="mt-1 text-2xl font-extrabold text-emerald-800">{resolvedCount}</p></div>
        </div>
      </section>

      {!isAdmin && showForm && <section className="resident-feature-panel p-5 sm:p-7" aria-labelledby="concern-form-title">
        <div className="mb-5 flex items-start justify-between gap-4"><div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-700"><MessageSquare className="h-5 w-5" /></span><div><h2 id="concern-form-title" className="text-xl font-extrabold text-slate-900">Tell us what happened</h2><p className="text-base text-slate-600">Add enough detail so the HOA can follow up.</p></div></div><button type="button" onClick={() => setShowForm(false)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Close concern form"><X className="h-5 w-5" /></button></div>
        <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2">
          <label className="block"><span className="mb-2 block text-base font-bold text-slate-700">Category</span><select value={form.concernType} onChange={(event) => setForm({ ...form, concernType: event.target.value })} className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900">{concernTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label className="block"><span className="mb-2 block text-base font-bold text-slate-700">Subject</span><input required maxLength="160" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="A short title for your concern" className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-500" /></label>
          <label className="block sm:col-span-2"><span className="mb-2 block text-base font-bold text-slate-700">Details</span><textarea required rows={5} maxLength="10000" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe what happened and include details the HOA needs to help." className="w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-base leading-7 text-slate-900 placeholder:text-slate-500" /></label>
          <div className="flex flex-wrap gap-3 sm:col-span-2"><button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white hover:bg-blue-800"><Send className="h-4 w-4" /> Submit concern</button><button type="button" onClick={() => setShowForm(false)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-700 hover:bg-slate-50">Cancel</button></div>
        </form>
      </section>}

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="ui-eyebrow">{showHistory ? 'Resolved history' : isAdmin ? 'Incoming requests' : 'Your open concerns'}</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">{showHistory ? 'Resolved concerns' : isAdmin ? 'Resident concerns' : 'Concern updates'}</h2></div><div className="flex items-center gap-3"><span className="rounded-full border border-blue-100 bg-white px-4 py-2 text-base font-bold text-blue-800">{visibleConcerns.length} {visibleConcerns.length === 1 ? 'concern' : 'concerns'}</span><button type="button" onClick={() => setShowHistory((value) => !value)} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold ${showHistory ? 'border-blue-200 bg-blue-50 text-blue-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}><HistoryIcon className="h-4 w-4" />{showHistory ? 'Open concerns' : `History (${resolvedCount})`}</button></div></div>
        {!visibleConcerns.length ? <div className="resident-feature-panel"><EmptyState icon={showHistory ? HistoryIcon : MessageSquare} title={showHistory ? 'No resolved concerns yet' : 'No open concerns'} description={showHistory ? 'Resolved concerns will appear here.' : isAdmin ? 'New resident concerns will appear here.' : 'Your active concerns and HOA responses will appear here.'} action={!isAdmin && !showHistory && myConcerns.length === 0 && <button type="button" onClick={() => setShowForm(true)} className="rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white">Submit your first concern</button>} /></div> : <div className="resident-feature-panel overflow-hidden p-0">
          <div className="hidden grid-cols-[minmax(0,1.8fr)_minmax(150px,0.75fr)_minmax(170px,0.8fr)_minmax(160px,0.75fr)_auto] gap-5 border-b border-slate-200 bg-slate-50 px-6 py-4 text-sm font-extrabold uppercase tracking-wide text-slate-500 lg:grid"><span>Concern</span><span>Resident</span><span>Last update</span><span>Status</span><span /></div>
          <div className="divide-y divide-slate-100">
            {visibleConcerns.map((concern) => {
              const config = statusConfig[concern.status] || statusConfig.pending;
              const StatusIcon = config.icon;
              const homeowner = isAdmin ? homeowners.find((item) => item.id === concern.homeownerId) : null;
              const messages = concern.messages || [];
              const lastMessage = messages[messages.length - 1];
              return <button key={concern.id} type="button" onClick={() => openConcern(concern)} className="grid w-full gap-4 px-5 py-5 text-left transition hover:bg-blue-50/60 sm:px-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(150px,0.75fr)_minmax(170px,0.8fr)_minmax(160px,0.75fr)_auto] lg:items-center lg:gap-5">
                <span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><span className="rounded-lg bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-blue-800">#{concernReference(concern.id)}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-700">{concern.concernType}</span></span><span className="mt-2 block truncate text-lg font-extrabold text-slate-950">{concern.subject}</span><span className="mt-1 block truncate text-sm text-slate-600">{lastMessage?.message || concern.description}</span></span>
                <span className="text-sm font-semibold text-slate-700">{homeowner ? <>{homeowner.ownerName}<span className="mt-1 block font-normal text-slate-500">{homeowner.blockLot}</span></> : <span className="text-slate-500">{messages.length} {messages.length === 1 ? 'message' : 'messages'}</span>}</span>
                <span className="inline-flex items-center gap-2 text-sm text-slate-600"><CalendarDays className="h-4 w-4 shrink-0 text-blue-700" />{dateLabel(lastMessage?.sentAt || concern.submittedAt)}</span>
                <span className={`inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-bold ${config.style}`}><StatusIcon className="h-4 w-4" />{config.label}</span>
                <span className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white"><MessageCircle className="h-4 w-4" /><span className="lg:hidden">View conversation</span><span className="hidden lg:inline">View</span></span>
              </button>;
            })}
          </div>
        </div>}
      </section>

      {selectedConcern && <div className="ui-modal-backdrop z-[80]" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null); }}><section className="ui-modal flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="concern-title">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-8"><div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><p className="font-mono text-sm font-extrabold text-blue-800">CONCERN #{concernReference(selectedConcern.id)}</p><span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-bold ${(statusConfig[selectedConcern.status] || statusConfig.pending).style}`}>{(statusConfig[selectedConcern.status] || statusConfig.pending).label}</span></div><h2 id="concern-title" className="mt-2 truncate text-2xl font-extrabold text-slate-950">{selectedConcern.subject}</h2><p className="mt-1 text-sm text-slate-600">{selectedConcern.concernType} · Submitted {dateLabel(selectedConcern.submittedAt)}</p></div><button type="button" onClick={() => setSelectedId(null)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Close concern"><X className="h-6 w-6" /></button></header>
        {isAdmin && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3 sm:px-8"><div className="text-sm text-slate-600">Resident: <strong className="text-slate-900">{homeowners.find((item) => item.id === selectedConcern.homeownerId)?.ownerName || 'Household'}</strong></div><label className="flex items-center gap-3 text-sm font-bold text-slate-700">Update status<select value={replyStatus} onChange={handleStatusChange} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="pending">Awaiting review</option><option value="in-progress">In progress</option><option value="resolved">Resolved</option></select></label></div>}
        <div className="flex-1 space-y-5 overflow-y-auto bg-slate-50/70 px-5 py-6 sm:px-8">
          {(selectedConcern.messages?.length ? selectedConcern.messages : [{ id: 'initial', senderRole: 'resident', message: selectedConcern.description, sentAt: selectedConcern.submittedAt }]).map((entry, index) => {
            const ownMessage = entry.senderRole === (isAdmin ? 'admin' : 'resident');
            const label = entry.senderRole === 'admin' ? 'NHAI Support' : isAdmin ? (homeowners.find((item) => item.id === selectedConcern.homeownerId)?.ownerName || 'Resident') : 'You';
            return <div key={entry.id || index} className={`flex ${ownMessage ? 'justify-end' : 'justify-start'}`}><article className={`max-w-[min(85%,760px)] rounded-2xl px-5 py-4 shadow-sm ${ownMessage ? 'rounded-br-md bg-blue-700 text-white' : 'rounded-bl-md border border-slate-200 bg-white text-slate-900'}`}><div className={`mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${ownMessage ? 'text-blue-100' : 'text-slate-500'}`}><strong className={ownMessage ? 'text-white' : 'text-slate-800'}>{label}</strong><span>{dateLabel(entry.sentAt)}</span></div><p className="whitespace-pre-wrap text-base leading-7">{entry.message}</p></article></div>;
          })}
          <div ref={threadEndRef} />
        </div>
        {concernChatReady ? <form onSubmit={handleReply} className="border-t border-slate-200 bg-white p-4 sm:p-6"><label className="sr-only" htmlFor="concern-reply">Write a reply</label><div className="flex items-end gap-3"><textarea id="concern-reply" rows={2} maxLength="10000" required value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder={selectedConcern.status === 'resolved' && !isAdmin ? 'Reply to reopen this concern' : 'Write a reply… (Enter to send, Shift+Enter for a new line)'} className="min-h-14 flex-1 resize-y rounded-xl border border-slate-300 px-4 py-3 text-base leading-6 text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" /><button type="submit" disabled={!message.trim()} className="inline-flex min-h-14 shrink-0 items-center gap-2 rounded-xl bg-blue-700 px-5 text-base font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"><Send className="h-4 w-4" /><span className="hidden sm:inline">Send reply</span></button></div><p className="mt-2 flex items-center gap-2 text-xs text-slate-500"><CheckCheck className="h-4 w-4" /> Replies stay with this concern so you can follow the full conversation.</p></form> : <p className="border-t border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-950 sm:px-8">Conversation replies need database migration 015. The concern and existing response are still visible.</p>}
        <footer className="flex justify-end border-t border-slate-100 px-5 py-3 sm:px-8"><button type="button" onClick={() => setSelectedId(null)} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-bold text-slate-600 hover:bg-slate-100"><Check className="h-4 w-4" /> Close conversation</button></footer>
      </section></div>}
    </div>
  );
};
