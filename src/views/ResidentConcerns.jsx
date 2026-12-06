import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Plus, X, MessageSquare, CheckCircle, Clock, AlertTriangle, LifeBuoy, Send, CalendarDays } from 'lucide-react';
import { EmptyState, PageHeader } from '../components/ui/Primitives';

const statusConfig = {
  pending: { label: 'Awaiting review', badge: 'border-amber-200 bg-amber-50 text-amber-800', icon: Clock },
  'in-progress': { label: 'In progress', badge: 'border-blue-200 bg-blue-50 text-blue-800', icon: AlertTriangle },
  resolved: { label: 'Resolved', badge: 'border-emerald-200 bg-emerald-50 text-emerald-800', icon: CheckCircle },
};

export const ResidentConcerns = () => {
  const { currentUser, currentHomeowner, concerns, homeowners, submitConcern, respondToConcern } = useApp();
  const isAdmin = currentUser?.role === 'admin';
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ concernType: 'Maintenance', subject: '', description: '' });
  const [selectedConcern, setSelectedConcern] = useState(null);
  const [responseForm, setResponseForm] = useState({ response: '', status: 'in-progress' });
  const myConcerns = isAdmin ? concerns : concerns.filter((concern) => concern.homeownerId === currentHomeowner?.id);
  const resolvedCount = myConcerns.filter((concern) => concern.status === 'resolved').length;
  const activeCount = myConcerns.length - resolvedCount;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const result = await submitConcern(form);
    if (result.success) {
      setForm({ concernType: 'Maintenance', subject: '', description: '' });
      setShowForm(false);
    }
  };

  const handleRespond = async (event) => {
    event.preventDefault();
    const result = await respondToConcern(selectedConcern.id, responseForm.response, responseForm.status);
    if (result.success) {
      setSelectedConcern(null);
      setResponseForm({ response: '', status: 'in-progress' });
    }
  };

  const concernTypes = ['Maintenance', 'Security', 'Noise Complaint', 'Sanitation', 'Billing Inquiry', 'Request', 'Other'];

  return (
    <div className="resident-feature-page mx-auto max-w-7xl space-y-7 p-5 sm:p-8">
      <PageHeader
        eyebrow="Community support"
        title={isAdmin ? 'Concern Management' : 'My Concerns'}
        description={isAdmin ? 'Review resident concerns and share a clear update.' : 'Send a concern to the HOA and follow its progress here.'}
        actions={!isAdmin && <button type="button" onClick={() => setShowForm((open) => !open)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-800"><Plus className="h-5 w-5" /> Submit a concern</button>}
      />

      {!isAdmin && <section className="resident-feature-banner flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div className="flex items-start gap-4"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-blue-700 shadow-sm"><LifeBuoy className="h-7 w-7" /></span><div><h2 className="text-xl font-extrabold text-slate-900">We’re here to help</h2><p className="mt-1 max-w-2xl text-base leading-7 text-slate-700">Send one concern at a time. The HOA will post its response and status in your history below.</p></div></div>
        <div className="grid grid-cols-2 gap-3 sm:min-w-64"><div className="rounded-2xl border border-white/80 bg-white/85 p-4"><p className="text-sm font-semibold text-slate-600">Open</p><p className="mt-1 text-2xl font-extrabold text-blue-800">{activeCount}</p></div><div className="rounded-2xl border border-white/80 bg-white/85 p-4"><p className="text-sm font-semibold text-slate-600">Resolved</p><p className="mt-1 text-2xl font-extrabold text-emerald-800">{resolvedCount}</p></div></div>
      </section>}

      {!isAdmin && showForm && <section className="resident-feature-panel p-5 sm:p-7" aria-labelledby="concern-form-title">
        <div className="mb-5 flex items-start justify-between gap-4"><div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-700"><MessageSquare className="h-5 w-5" /></span><div><h2 id="concern-form-title" className="text-xl font-extrabold text-slate-900">Tell us what happened</h2><p className="text-base text-slate-600">Add enough detail so the HOA can follow up.</p></div></div><button type="button" onClick={() => setShowForm(false)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Close concern form"><X className="h-5 w-5" /></button></div>
        <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2">
          <label className="block"><span className="mb-2 block text-base font-bold text-slate-700">Category</span><select value={form.concernType} onChange={(event) => setForm({ ...form, concernType: event.target.value })} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100">{concernTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label className="block"><span className="mb-2 block text-base font-bold text-slate-700">Subject</span><input type="text" required maxLength="160" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="A short title for your concern" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" /></label>
          <label className="block sm:col-span-2"><span className="mb-2 block text-base font-bold text-slate-700">Details</span><textarea required rows={5} maxLength="10000" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe where and when this happened, and any details that may help." className="w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-base leading-7 text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" /></label>
          <div className="flex flex-wrap gap-3 sm:col-span-2"><button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white hover:bg-blue-800"><Send className="h-4 w-4" /> Send concern</button><button type="button" onClick={() => setShowForm(false)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-700 hover:bg-slate-50">Cancel</button></div>
        </form>
      </section>}

      {isAdmin && selectedConcern && <div className="ui-modal-backdrop" role="presentation"><div className="ui-modal max-h-[92vh] max-w-5xl overflow-y-auto p-6 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="concern-response-title">
        <div className="mb-7 flex items-start justify-between gap-4"><div><p className="ui-eyebrow">Resident follow-up</p><h2 id="concern-response-title" className="mt-1 text-2xl font-extrabold text-slate-900">Respond to concern</h2><p className="mt-1 text-base text-slate-500">Review the request and send an update to the resident.</p></div><button type="button" onClick={() => setSelectedConcern(null)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Close"><X className="h-5 w-5" /></button></div>
        <div className="grid gap-7 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6"><p className="text-sm font-bold uppercase tracking-wide text-blue-800">{selectedConcern.concernType}</p><p className="mt-2 text-xl font-bold text-slate-900">{selectedConcern.subject}</p><p className="mt-3 whitespace-pre-wrap text-base leading-7 text-slate-700">{selectedConcern.description}</p></section>
          <form onSubmit={handleRespond} className="space-y-5"><label className="block"><span className="mb-2 block text-base font-bold text-slate-700">Official response</span><textarea required rows={9} value={responseForm.response} onChange={(event) => setResponseForm({ ...responseForm, response: event.target.value })} placeholder="Write an update for the resident" className="w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-base leading-7 text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" /></label><label className="block"><span className="mb-2 block text-base font-bold text-slate-700">Update status</span><select value={responseForm.status} onChange={(event) => setResponseForm({ ...responseForm, status: event.target.value })} className="w-full min-h-14 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900"><option value="in-progress">In progress</option><option value="resolved">Resolved</option></select></label><div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end"><button type="button" onClick={() => setSelectedConcern(null)} className="min-h-12 rounded-xl border border-slate-300 px-5 text-base font-bold text-slate-700">Cancel</button><button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-base font-bold text-white"><Send className="h-4 w-4" /> Send update</button></div></form>
        </div>
      </div></div>}

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="ui-eyebrow">{isAdmin ? 'Incoming requests' : 'Your history'}</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">{isAdmin ? 'Resident concerns' : 'Concern updates'}</h2></div><span className="rounded-full border border-blue-100 bg-white px-4 py-2 text-base font-bold text-blue-800">{myConcerns.length} {myConcerns.length === 1 ? 'record' : 'records'}</span></div>
        {myConcerns.length === 0 ? <div className="resident-feature-panel"><EmptyState icon={MessageSquare} title="No concerns submitted" description={isAdmin ? 'New resident concerns will appear here.' : 'Your concern history and HOA responses will appear here.'} action={!isAdmin && <button type="button" onClick={() => setShowForm(true)} className="rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white">Submit your first concern</button>} /></div> : <div className="grid gap-4 xl:grid-cols-2">
          {myConcerns.map((concern) => {
            const config = statusConfig[concern.status] || statusConfig.pending;
            const StatusIcon = config.icon;
            const homeowner = isAdmin ? homeowners.find((item) => item.id === concern.homeownerId) : null;
            return <article key={concern.id} className="resident-feature-panel relative overflow-hidden p-5 sm:p-6">
              <div className={`absolute inset-y-0 left-0 w-1.5 ${concern.status === 'resolved' ? 'bg-emerald-500' : concern.status === 'in-progress' ? 'bg-blue-500' : 'bg-amber-400'}`} />
              <div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700">{concern.concernType}</span><span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-bold ${config.badge}`}><StatusIcon className="h-4 w-4" />{config.label}</span></div>
              {isAdmin && homeowner && <p className="mt-4 text-base font-semibold text-blue-800">From {homeowner.ownerName} · {homeowner.blockLot}</p>}
              <h3 className="mt-4 text-xl font-extrabold leading-snug text-slate-950">{concern.subject}</h3>
              <p className="mt-2 whitespace-pre-wrap text-base leading-7 text-slate-700">{concern.description}</p>
              <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4 text-sm font-medium text-slate-600"><CalendarDays className="h-4 w-4 text-blue-700" /> Submitted {concern.submittedAt}</div>
              {concern.adminResponse && <div className="mt-5 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:p-5"><p className="text-sm font-extrabold uppercase tracking-wide text-blue-800">HOA response · {concern.respondedAt}</p><p className="mt-2 whitespace-pre-wrap text-base leading-7 text-slate-800">{concern.adminResponse}</p></div>}
              {isAdmin && concern.status !== 'resolved' && <button type="button" onClick={() => setSelectedConcern(concern)} className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-5 text-base font-bold text-white hover:bg-blue-800"><MessageSquare className="h-4 w-4" /> Respond</button>}
            </article>;
          })}
        </div>}
      </section>
    </div>
  );
};
