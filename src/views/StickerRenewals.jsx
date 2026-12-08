import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ClipboardList, CheckCircle, XCircle, Plus } from 'lucide-react';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui/Primitives';

const statusBadge = (s) => {
  const m = { pending: 'border-amber-200 bg-amber-50 text-amber-800', approved: 'border-emerald-200 bg-emerald-50 text-emerald-800', rejected: 'border-red-200 bg-red-50 text-red-800' };
  const label = { pending: 'Awaiting review', approved: 'Approved', rejected: 'Needs changes' }[s] || s;
  return <span className={`inline-flex rounded-full border px-3 py-1.5 text-sm font-bold ${m[s] || 'border-slate-200 bg-slate-100 text-slate-700'}`}>{label}</span>;
};

export const StickerRenewals = () => {
  const { currentUser, currentHomeowner, vehicles, stickerRenewals, homeowners, stickerRenewalPeriod, submitStickerRenewal, reviewStickerRenewal, setStickerRenewalPeriod, showToast } = useApp();
  const isAdmin = currentUser?.role === 'admin';
  const [periodInput, setPeriodInput] = useState(stickerRenewalPeriod || '');
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);

  const myVehicles = vehicles.filter(v => v.homeownerId === currentHomeowner?.id && v.approvalStatus === 'approved');
  const myRenewals = isAdmin ? stickerRenewals : stickerRenewals.filter(r => r.homeownerId === currentHomeowner?.id);

  const handleRequest = async (vehicleId) => {
    const existing = stickerRenewals.find(r => r.vehicleId === vehicleId && r.renewalPeriod === stickerRenewalPeriod && r.status === 'pending');
    if (existing) { showToast('A renewal request is already pending for this vehicle.', 'warning'); return; }
    await submitStickerRenewal(vehicleId);
  };

  const confirmReview = async () => {
    if (!confirmation) return;
    setBusy(true);
    await reviewStickerRenewal(confirmation.renewal.id, confirmation.status);
    setBusy(false);
    setConfirmation(null);
  };

  return (
    <div className="resident-feature-page mx-auto max-w-7xl space-y-7 p-5 sm:p-8">
      <PageHeader eyebrow="Vehicle access" title="HOA Vehicle Sticker Renewals" description={isAdmin ? 'Review and process vehicle-sticker renewal requests.' : 'Request sticker renewals for your approved registered vehicles.'} />

      {!isAdmin && <section className="resident-feature-banner flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7"><div className="flex items-start gap-4"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-blue-700 shadow-sm"><ClipboardList className="h-7 w-7" /></span><div><h2 className="text-xl font-extrabold text-slate-900">Keep your vehicle sticker current</h2><p className="mt-1 max-w-2xl text-base leading-7 text-slate-700">Choose an approved vehicle to request a sticker for the active renewal period.</p></div></div><div className="rounded-2xl border border-white/80 bg-white/85 px-5 py-3"><p className="text-sm font-bold uppercase tracking-wide text-slate-600">Active period</p><p className="mt-1 text-xl font-extrabold text-blue-900">{stickerRenewalPeriod || 'Not set'}</p></div></section>}

      {isAdmin && (
        <form onSubmit={async event => { event.preventDefault(); await setStickerRenewalPeriod(periodInput || stickerRenewalPeriod); }} className="resident-feature-panel flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:p-6">
          <label className="w-full max-w-sm">
            <span className="mb-2 block text-base font-bold text-slate-700">Active renewal period</span>
            <input type="text" required pattern="\d{4}-\d{4}" placeholder="2026-2027" value={periodInput || stickerRenewalPeriod}
              onChange={event => setPeriodInput(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900" />
          </label>
          <button type="submit" className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white hover:bg-blue-800">Update period</button>
        </form>
      )}

      {}
      {!isAdmin && (
        <section className="space-y-4">
          <div><p className="ui-eyebrow">Ready for renewal</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">Your eligible vehicles</h2></div>
          {myVehicles.length === 0 ? (
            <div className="resident-feature-panel"><EmptyState icon={ClipboardList} title="No approved vehicles yet" description="Register a vehicle and wait for HOA approval. It will appear here when it is ready for sticker renewal." /></div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {myVehicles.map(v => {
                const hasPendingRenewal = stickerRenewals.some(r => r.vehicleId === v.id && r.renewalPeriod === stickerRenewalPeriod && r.status === 'pending');
                const hasApproved = stickerRenewals.some(r => r.vehicleId === v.id && r.renewalPeriod === stickerRenewalPeriod && r.status === 'approved');
                return (
                  <article key={v.id} className="resident-feature-panel flex flex-col justify-between gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
                    <div className="flex items-start gap-4"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><ClipboardList className="h-7 w-7" /></span><div><h3 className="text-xl font-extrabold text-slate-950">{v.makeModel || v.vehicleType}</h3><p className="mt-1 font-mono text-lg font-bold tracking-wide text-slate-800">{v.plateNumber}</p><p className="mt-1 text-base text-slate-600">{v.color} · {v.vehicleType}</p>
                      {hasApproved && <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-800"><CheckCircle className="h-4 w-4" /> Active for {stickerRenewalPeriod}</div>}
                      {hasPendingRenewal && <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-900"><ClipboardList className="h-4 w-4" /> Request awaiting review</div>}
                    </div></div>
                    {!hasPendingRenewal && !hasApproved && <button type="button" onClick={() => handleRequest(v.id)} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-800"><Plus className="h-5 w-5" /> Request sticker</button>}
                    {hasApproved && <span className="text-base font-bold text-emerald-800">Renewed</span>}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {}
      {!isAdmin ? <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="ui-eyebrow">Request tracking</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">Renewal history</h2></div><span className="rounded-full border border-blue-100 bg-white px-4 py-2 text-base font-bold text-blue-800">{myRenewals.length} {myRenewals.length === 1 ? 'request' : 'requests'}</span></div>
        {myRenewals.length === 0 ? <div className="resident-feature-panel"><EmptyState icon={ClipboardList} title="No renewal requests yet" description="Requests you submit and their review decisions will appear here." /></div> : <ul className="resident-feature-panel divide-y divide-slate-200 overflow-hidden">
          {myRenewals.map((renewal) => {
            const vehicle = vehicles.find((item) => item.id === renewal.vehicleId);
            return <li key={renewal.id} className="grid gap-4 px-5 py-5 sm:px-6 md:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)_auto] md:items-center md:gap-8">
              <div className="flex min-w-0 items-center gap-4">
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${renewal.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : renewal.status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}><ClipboardList className="h-6 w-6" /></span>
                <div className="min-w-0"><h3 className="truncate text-lg font-extrabold text-slate-950">{vehicle?.makeModel || 'Registered vehicle'}</h3><p className="mt-0.5 font-mono text-base font-bold text-slate-700">{vehicle?.plateNumber || 'No plate number'}</p></div>
              </div>
              <div className="grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
                <p>Renewal period: <strong className="text-slate-900">{renewal.renewalPeriod}</strong></p>
                <p>Submitted: <span className="text-slate-700">{renewal.requestedAt}</span></p>
                {renewal.stickerNumber && <p className="sm:col-span-2">Sticker number: <span className="font-mono font-bold text-slate-900">{renewal.stickerNumber}</span></p>}
              </div>
              <div className="md:justify-self-end">{statusBadge(renewal.status)}</div>
            </li>;
          })}
        </ul>}
      </section> : <div className="resident-feature-panel overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h3 className="text-xl font-extrabold text-slate-900">All renewal requests</h3>
        </div>
        <table data-responsive-table="true" className="w-full min-w-[950px] text-xs">
          <thead>
            <tr className="text-left text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-700">
              {isAdmin && <th className="px-5 py-3">Homeowner</th>}
              <th className="px-5 py-3">Vehicle</th>
              <th className="px-5 py-3">Plate</th>
              <th className="px-5 py-3">Period</th>
              <th className="px-5 py-3">Sticker No.</th>
              <th className="px-5 py-3">Requested</th>
              <th className="px-5 py-3">Status</th>
              {isAdmin && <th className="px-5 py-3">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {myRenewals.map(r => {
              const vehicle = vehicles.find(v => v.id === r.vehicleId);
              const homeowner = isAdmin ? homeowners.find(h => h.id === r.homeownerId) : null;
              return (
                <tr key={r.id} className="hover:bg-slate-700/30 transition">
                  {isAdmin && <td data-label="Homeowner" className="px-5 py-3 text-slate-300 font-medium">{homeowner?.ownerName}</td>}
                  <td data-label="Vehicle" className="px-5 py-3 text-slate-300">{vehicle?.makeModel}</td>
                  <td data-label="Plate" className="px-5 py-3 text-slate-200 font-mono">{vehicle?.plateNumber}</td>
                  <td data-label="Period" className="px-5 py-3 text-slate-400">{r.renewalPeriod}</td>
                  <td data-label="Sticker number" className="px-5 py-3 text-slate-400 font-mono text-[10px]">{r.stickerNumber || '—'}</td>
                  <td data-label="Requested" className="px-5 py-3 text-slate-400">{r.requestedAt}</td>
                  <td data-label="Status" className="px-5 py-3">{statusBadge(r.status)}</td>
                  {isAdmin && (
                    <td data-label="Action" className="px-5 py-3">
                      {r.status === 'pending' && (
                        <div className="flex justify-end gap-2 md:justify-start">
                          <button type="button" onClick={() => setConfirmation({ renewal: r, vehicle, status: 'approved' })} className="ui-button min-h-9 bg-emerald-600 px-3 text-white hover:bg-emerald-500">
                            <CheckCircle className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button type="button" onClick={() => setConfirmation({ renewal: r, vehicle, status: 'rejected' })} className="ui-button min-h-9 bg-red-600 px-3 text-white hover:bg-red-500">
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {myRenewals.length === 0 && (
              <tr><td colSpan={isAdmin ? 8 : 6}><EmptyState icon={ClipboardList} title="No sticker renewal requests" description="New requests for the active renewal period will appear here." /></td></tr>
            )}
          </tbody>
        </table>
      </div>}
      <ConfirmDialog
        open={Boolean(confirmation)}
        light
        title={`${confirmation?.status === 'approved' ? 'Approve' : 'Reject'} this sticker request?`}
        description={confirmation ? `${confirmation.vehicle?.makeModel || 'Vehicle'} · ${confirmation.vehicle?.plateNumber || 'No plate'}` : ''}
        impact={confirmation?.status === 'approved' ? 'The renewal will be marked approved and become part of the resident record.' : 'The resident will need to submit another renewal request.'}
        confirmLabel={confirmation?.status === 'approved' ? 'Approve Renewal' : 'Reject Renewal'}
        tone={confirmation?.status === 'approved' ? 'warning' : 'danger'}
        busy={busy}
        onCancel={() => setConfirmation(null)}
        onConfirm={confirmReview}
      />
    </div>
  );
};
