import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Plus, Bell, X, AlertTriangle, LoaderCircle, CalendarDays, Send } from 'lucide-react';
import { EmptyState, PageHeader } from '../components/ui/Primitives';

const priorityConfig = {
  urgent: { label: 'Urgent', tone: 'border-red-200 bg-red-50 text-red-800', edge: 'border-l-red-600' },
  important: { label: 'Important', tone: 'border-amber-200 bg-amber-50 text-amber-900', edge: 'border-l-amber-500' },
  normal: { label: 'General', tone: 'border-blue-200 bg-blue-50 text-blue-800', edge: 'border-l-blue-600' },
};

export const AnnouncementsView = () => {
  const { announcements, addAnnouncement, currentUser } = useApp();
  const isAdmin = currentUser?.role === 'admin';
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', content: '', priority: 'normal' });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    const title = form.title.trim();
    const content = form.content;
    if (!title || !content.trim()) {
      setSubmitError('Enter both a title and announcement details before posting.');
      return;
    }
    if (title.length > 180 || content.length > 10000) {
      setSubmitError('The title must be 180 characters or fewer, and the details must be 10,000 characters or fewer.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await addAnnouncement({ title, content, priority: form.priority });
      if (!result?.success) {
        setSubmitError(result?.message || 'The announcement could not be published. Please try again.');
        return;
      }
      setForm({ title: '', content: '', priority: 'normal' });
      setShowForm(false);
    } catch (error) {
      setSubmitError(error.message || 'The announcement could not be published. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="announcement-page w-full space-y-6 px-4 py-5 sm:px-8 sm:py-8 lg:px-10">
      <PageHeader
        eyebrow="Community notices"
        title="Announcements"
        description={isAdmin ? 'Post clear updates for Novaville residents.' : 'Updates and notices from Novaville HOA Administration.'}
        actions={isAdmin && <button type="button" onClick={() => { setShowForm((open) => !open); setSubmitError(''); }} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white hover:bg-blue-800"><Plus className="h-5 w-5" /> Post notice</button>}
      />

      {isAdmin && showForm && <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 border-l-4 border-l-blue-600 bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-wide text-blue-800">New notice</p><h2 className="mt-1 text-xl font-extrabold text-slate-900">Write an announcement</h2></div><button type="button" onClick={() => { setShowForm(false); setSubmitError(''); }} disabled={submitting} aria-label="Close announcement form" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50"><X className="h-5 w-5" /></button></div>
        <div className="space-y-5">
          {submitError && <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-base leading-6 text-red-900" role="alert"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /><p>{submitError}</p></div>}
          <label className="block"><span className="mb-2 block text-base font-bold text-slate-800">Title</span><input type="text" required maxLength={180} value={form.title} onChange={(event) => { setForm({ ...form, title: event.target.value }); setSubmitError(''); }} placeholder="Short, clear headline" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" /></label>
          <label className="block"><span className="mb-2 block text-base font-bold text-slate-800">Details</span><textarea required rows={5} maxLength={10000} value={form.content} onChange={(event) => { setForm({ ...form, content: event.target.value }); setSubmitError(''); }} placeholder="Write the information residents need." className="w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-base leading-7 text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100" /></label>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><label className="block"><span className="mb-2 block text-base font-bold text-slate-800">Priority</span><select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"><option value="normal">General</option><option value="important">Important</option><option value="urgent">Urgent</option></select><span className="mt-1 block text-sm text-slate-600">Use urgent for time-sensitive safety or access notices.</span></label>
            <div className="flex flex-wrap gap-3"><button type="submit" disabled={submitting} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60">{submitting ? <><LoaderCircle className="h-5 w-5 animate-spin" /> Posting…</> : <><Send className="h-4 w-4" /> Post and notify</>}</button><button type="button" disabled={submitting} onClick={() => { setShowForm(false); setSubmitError(''); }} className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button></div>
          </div>
        </div>
      </form>}

      <section aria-labelledby="announcement-list-heading">
        <div className="mb-2 flex items-end justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-wide text-blue-800">Bulletin</p><h2 id="announcement-list-heading" className="mt-1 text-2xl font-extrabold text-slate-900">Latest notices</h2></div></div>
        {announcements.length === 0 ? <div className="border-y border-slate-200 bg-white"><EmptyState icon={Bell} title="No announcements yet" description="Published community updates will appear here." action={isAdmin && <button type="button" onClick={() => setShowForm(true)} className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white">Post the first notice</button>} /></div> : <div className="space-y-4">{announcements.map((announcement) => {
          const config = priorityConfig[announcement.priority] || priorityConfig.normal;
          return <article key={announcement.id} className={`announcement-item w-full min-w-0 rounded-xl border border-slate-200 border-l-4 bg-white px-4 py-5 shadow-sm sm:px-7 sm:py-6 ${config.edge}`}>
            <div className="mb-3 flex w-full flex-wrap items-center gap-x-4 gap-y-2"><span className={`inline-flex rounded-full border px-3 py-1 text-sm font-extrabold ${config.tone}`}>{config.label}</span><span className="inline-flex items-center gap-2 text-sm font-medium text-slate-600"><CalendarDays className="h-4 w-4" /><time>{announcement.datePosted}</time></span><span className="text-sm font-medium text-slate-500">Posted by NHAI Administration</span></div>
            <h3 className="w-full text-xl font-extrabold leading-snug text-slate-950">{announcement.title}</h3>
            <p className="announcement-message mt-2 w-full text-base leading-7 text-slate-700">{announcement.content}</p>
          </article>;
        })}</div>}
      </section>
    </div>
  );
};
