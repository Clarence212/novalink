import React from 'react';
import { useApp } from '../context/AppContext';
import {
  ArrowRight, Bell, CarFront, CircleAlert,
  CreditCard, MessageCircle, ReceiptText,
} from 'lucide-react';

const peso = (value) => new Intl.NumberFormat('en-PH', {
  style: 'currency', currency: 'PHP', maximumFractionDigits: 2,
}).format(Number(value) || 0);

const dateLabel = (value) => {
  if (!value) return 'Date not available';
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('en-PH', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
};

const stateLabel = (value = '') => String(value).replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const priorityTone = (priority) => {
  const value = String(priority || '').toLowerCase();
  if (['urgent', 'high'].includes(value)) return 'red';
  if (['important', 'medium'].includes(value)) return 'amber';
  return 'blue';
};

const Badge = ({ children, tone = 'slate' }) => {
  const tones = {
    blue: 'bg-blue-50 text-blue-800', green: 'bg-emerald-50 text-emerald-800',
    amber: 'bg-amber-50 text-amber-900', red: 'bg-rose-50 text-rose-800', slate: 'bg-slate-100 text-slate-700',
  };
  return <span className={`inline-flex items-center rounded-full border border-white/80 px-3 py-1 text-sm font-semibold shadow-sm ${tones[tone] || tones.slate}`}>{children}</span>;
};

const Section = ({ title, icon: Icon, action, children, className = '', subtitle }) => (
  <section className={`resident-dashboard-section min-w-0 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_12px_30px_-26px_rgba(15,23,42,.45)] sm:p-8 ${className}`}>
    <div className="dashboard-section-header mb-7 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-5 border-b border-slate-200 pb-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-900 shadow-sm"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="text-left text-xl font-bold not-italic text-slate-900 sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-1 text-base text-slate-600">{subtitle}</p>}
        </div>
      </div>
      <div className="mt-1 justify-self-end">{action}</div>
    </div>
    {children}
  </section>
);

const LinkButton = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="inline-flex min-h-11 w-fit max-w-full shrink-0 items-center justify-between gap-2 rounded-xl px-3 text-left text-base font-semibold text-blue-800 transition hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-700">
    <span>{children}</span><ArrowRight className="h-4 w-4 shrink-0" />
  </button>
);

const EmptyMessage = ({ children }) => <p className="py-5 text-base leading-relaxed text-slate-600">{children}</p>;

export const ResidentDashboard = ({ setActiveView }) => {
  const {
    currentHomeowner, dues, payments, vehicles, concerns,
    announcements, stickerRenewals, stickerRenewalPeriod, isRestricted,
  } = useApp();

  const homeownerId = currentHomeowner?.id;
  const myDues = dues.filter((item) => item.homeownerId === homeownerId);
  const myPayments = payments.filter((item) => item.homeownerId === homeownerId);
  const myVehicles = vehicles.filter((item) => item.homeownerId === homeownerId);
  const myConcerns = concerns.filter((item) => item.homeownerId === homeownerId);
  const myRenewals = stickerRenewals.filter((item) => item.homeownerId === homeownerId);
  const outstandingDues = myDues.filter((item) => item.status !== 'paid' && Number(item.balanceDue ?? item.amountDue ?? 0) > 0);
  const outstandingTotal = outstandingDues.reduce((total, item) => total + Number(item.balanceDue ?? item.amountDue ?? 0), 0);
  const latestDues = [...outstandingDues]
    .sort((a, b) => String(b.billingMonthDate || '').localeCompare(String(a.billingMonthDate || '')))
    .slice(0, 3);
  const latestPayments = [...myPayments].sort((a, b) => String(b.createdAt || b.paymentDate || '').localeCompare(String(a.createdAt || a.paymentDate || ''))).slice(0, 2);
  const latestConcerns = [...myConcerns]
    .sort((left, right) => String(right.submittedAt || '').localeCompare(String(left.submittedAt || '')))
    .slice(0, 3);
  const latestAnnouncements = [...announcements]
    .sort((left, right) => String(right.datePosted || '').localeCompare(String(left.datePosted || '')))
    .slice(0, 1);
  const go = (view) => setActiveView?.(view);
  const concernTone = (status) => {
    const value = String(status || '').toLowerCase();
    if (['resolved', 'closed', 'settled'].includes(value)) return 'green';
    if (['in_progress', 'in progress', 'responded'].includes(value)) return 'blue';
    return 'amber';
  };
  const paymentTone = (status) => {
    const value = String(status || '').toLowerCase();
    if (value === 'validated' || value === 'approved') return 'green';
    if (value === 'rejected') return 'red';
    return 'amber';
  };

  return (
    <div className="bg-slate-50">
    <main className="resident-dashboard mx-auto w-full max-w-none space-y-12 px-5 py-7 text-slate-800 sm:px-7 sm:py-8 lg:px-9 lg:py-10 2xl:px-12">
      <div className="resident-dashboard-heading">
        <span aria-hidden="true" className="resident-heading-mark"><Bell className="h-5 w-5" /></span>
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.14em] text-blue-800">Resident dashboard</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">Your community at a glance</h1>
          <p className="mt-1 text-base text-slate-600">Updates, your requests, and the shared household bill.</p>
        </div>
        {currentHomeowner?.blockLot && <div className="resident-address"><span className="text-sm font-semibold uppercase tracking-wide text-slate-500">Home address</span><span className="text-base font-bold text-slate-900">{currentHomeowner.blockLot}</span></div>}
      </div>

      {isRestricted && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-amber-950" role="status">
          <div className="flex items-center gap-3"><CircleAlert className="h-6 w-6 shrink-0" /><p className="text-base font-semibold">Your account has a service restriction. Please review your dues or contact the administration.</p></div>
          <LinkButton onClick={() => go('dues')}>Review dues</LinkButton>
        </div>
      )}

      <div className="resident-dashboard-grid resident-dashboard-top-grid grid grid-cols-1 items-start gap-7 xl:grid-cols-2 2xl:gap-9">
        <Section title="Announcements" subtitle="The latest news from your community" icon={Bell} action={<LinkButton onClick={() => go('announcements')}>All announcements</LinkButton>}>
          {latestAnnouncements.length ? <div className="divide-y divide-slate-100">
            {latestAnnouncements.map((announcement) => (
              <article key={announcement.id} data-priority={announcement.priority || 'normal'} className="resident-announcement border-l-2 border-blue-200 py-5 pl-5">
                <div className="flex flex-wrap items-center gap-4">
                  <h3 className="text-lg font-bold text-slate-950">{announcement.title}</h3>
                  <Badge tone={priorityTone(announcement.priority)}>{stateLabel(announcement.priority || 'normal')} priority</Badge>
                </div>
                <p className="mt-4 line-clamp-3 whitespace-pre-line text-base leading-7 text-slate-700">{announcement.content}</p>
                <p className="mt-4 text-sm text-slate-500">Posted {dateLabel(announcement.datePosted)}</p>
              </article>
            ))}
          </div> : <EmptyMessage>There are no announcements yet. New community updates will appear here.</EmptyMessage>}
        </Section>

        <Section title="Registered vehicles" subtitle={`${myVehicles.length} registered by your account`} icon={CarFront} action={<LinkButton onClick={() => go('vehicles')}>Manage vehicles</LinkButton>}>
          {myVehicles.length ? <div className="space-y-3">
            {myVehicles.map((vehicle) => {
              const vehicleRenewals = myRenewals.filter((renewal) => renewal.vehicleId === vehicle.id);
              const currentSticker = vehicleRenewals.find((renewal) => renewal.status === 'approved') || vehicleRenewals[0];
              const periodEnd = currentSticker?.renewalPeriod?.match(/\d{4}\s*[-–]\s*(\d{4})/)?.[1];
              const statusTone = vehicle.approvalStatus === 'approved' ? 'green' : vehicle.approvalStatus === 'rejected' ? 'red' : 'amber';
              return <article key={vehicle.id} className="resident-vehicle-row grid grid-cols-1 gap-5 rounded-2xl px-3 py-4 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] sm:items-center sm:gap-8 sm:px-4">
                <div className="resident-sticker-detail min-w-0">
                  <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Sticker expiration</p>
                  {currentSticker?.status === 'approved' ? <><p className="mt-2 text-xl font-bold text-slate-950">Valid through {periodEnd || currentSticker.renewalPeriod}</p><p className="mt-1 text-sm leading-6 text-slate-600">Sticker {currentSticker.stickerNumber || 'issued'} · {currentSticker.renewalPeriod}</p></> : <p className="mt-2 text-base leading-6 text-slate-700">{currentSticker ? `${stateLabel(currentSticker.status)} · ${currentSticker.renewalPeriod}` : 'No approved sticker on record'}</p>}
                  {stickerRenewalPeriod && currentSticker?.renewalPeriod !== stickerRenewalPeriod && <p className="mt-2 text-sm font-semibold text-amber-800">Renewal due for {stickerRenewalPeriod}</p>}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3"><h3 className="text-lg font-bold text-slate-950">{vehicle.makeModel || vehicle.vehicleType || 'Vehicle'}</h3><Badge tone={statusTone}>{stateLabel(vehicle.approvalStatus || 'pending')}</Badge></div>
                  <p className="mt-2 text-base leading-relaxed text-slate-700">{vehicle.vehicleType || 'Vehicle'}{vehicle.color ? ` · ${vehicle.color}` : ''}</p>
                  <p className="mt-1 text-base font-semibold text-slate-800">Plate: {vehicle.plateNumber || 'Not provided'}</p>
                </div>
              </article>;
            })}
            <div className="pt-3"><LinkButton onClick={() => go('stickers')}>Sticker renewals</LinkButton></div>
          </div> : <div><EmptyMessage>No vehicles are registered yet.</EmptyMessage><LinkButton onClick={() => go('vehicles')}>Register a vehicle</LinkButton></div>}
        </Section>
      </div>

      <div className="resident-dashboard-grid resident-dashboard-bottom-grid grid grid-cols-1 items-start gap-7 xl:grid-cols-2 2xl:gap-9">
        <Section title="Dues & payment history" subtitle="Shared household bill and recent payment decisions" icon={ReceiptText} className="xl:flex xl:h-[620px] xl:flex-col xl:overflow-hidden" action={<LinkButton onClick={() => go('dues')}>Open dues</LinkButton>}>
          <div className="min-h-0 xl:flex-1 xl:overflow-y-auto xl:overscroll-contain xl:pr-3 [scrollbar-color:#94a3b8_#f1f5f9] [scrollbar-width:thin]">
          <div className="resident-balance-summary mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 px-5 py-4">
            <span><span className="block text-sm font-semibold uppercase tracking-wide text-slate-600">Balance still due</span><span className="mt-1 block text-xs text-slate-500">{outstandingDues.length ? `${outstandingDues.length} unpaid item${outstandingDues.length === 1 ? '' : 's'}` : 'No unpaid items'}</span></span>
            <span className="text-2xl font-extrabold tracking-tight text-slate-950">{peso(outstandingTotal)}</span>
          </div>
          {latestDues.length ? <div className="space-y-4">
            {latestDues.map((due) => {
              const totalCharge = Number(due.amountDue || 0) + Number(due.penaltyAmount || 0);
              const paidAmount = Number(due.amountApplied || 0);
              const paidPercent = totalCharge > 0 ? Math.min(100, Math.round((paidAmount / totalCharge) * 100)) : 0;
              const balance = Number(due.balanceDue ?? due.amountDue ?? 0);
              return <div key={due.id} className="resident-due-row border-b border-slate-100 py-4 last:border-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="text-base font-semibold text-slate-900">{due.billingMonth}</p><p className="mt-0.5 text-sm text-slate-600">Due {dateLabel(due.dueDate)}</p>{Number(due.penaltyAmount) > 0 ? <p className="mt-1 text-xs font-medium text-amber-700">Includes {peso(due.penaltyAmount)} in monthly penalties</p> : due.gracePeriodActive && <p className="mt-1 text-xs text-slate-500">One-month grace period</p>}</div>
                  <div className="text-right"><p className="text-base font-bold text-slate-900">{peso(balance)}</p><Badge tone={due.displayStatus === 'partial' ? 'blue' : (due.gracePeriodActive ? 'amber' : (Number(due.daysOverdue) > 0 ? 'red' : 'amber'))}>{due.displayStatus === 'partial' ? 'Partially paid' : (due.gracePeriodActive ? 'Grace period' : (Number(due.daysOverdue) > 0 ? 'Past due' : 'Unpaid'))}</Badge></div>
                </div>
                <div className="resident-payment-progress mt-4 flex items-center gap-3" role="progressbar" aria-label={`${due.billingMonth} payment progress`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={paidPercent}>
                  <div className="resident-progress-track"><div className="resident-progress-fill" style={{ width: `${paidPercent}%` }} /></div>
                  <span className="resident-progress-label">{paidPercent}% paid</span>
                </div>
              </div>;
            })}
          </div> : <div className="resident-paid-empty"><p className="text-base font-semibold text-emerald-900">You’re all caught up.</p><p className="mt-1 text-sm text-emerald-800">There are no unpaid dues to show.</p></div>}
          <div className="resident-payment-history mt-6 border-t border-slate-200 pt-5">
            <h3 className="mb-2 text-lg font-bold text-slate-900">Payment history</h3>
            {latestPayments.length ? latestPayments.map((payment) => <div key={payment.id} className="resident-payment-row flex flex-wrap items-center justify-between gap-4 py-4">
              <div><p className="text-base font-bold text-slate-900">{peso(payment.amountPaid)}</p><p className="text-sm text-slate-600">{dateLabel(payment.paymentDate || payment.createdAt)}{payment.paymentReference ? ` · Ref. ${payment.paymentReference}` : ''}</p><p className="mt-1 text-xs text-slate-500">Submitted by {payment.submitterName || 'Household account'}</p></div>
              <Badge tone={paymentTone(payment.validationStatus)}>{stateLabel(payment.validationStatus || 'pending')}</Badge>
            </div>) : <p className="py-3 text-base text-slate-600">No payment history yet.</p>}
          </div>
          </div>
        </Section>

        <Section title="My concerns" subtitle="Your latest 3 concerns" icon={MessageCircle} className="flex min-h-0 flex-col xl:h-[620px]" action={<LinkButton onClick={() => go('concerns')}>View all</LinkButton>}>
          {latestConcerns.length ? <div className="w-full min-w-0 max-h-[520px] space-y-4 overflow-y-auto overscroll-contain pr-3 text-left [scrollbar-color:#94a3b8_#f1f5f9] [scrollbar-width:thin]">
            {latestConcerns.map((concern) => <article key={concern.id} className="resident-concern-row rounded-2xl border border-slate-100 bg-slate-50/70 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h3 className="text-left text-lg font-bold not-italic text-slate-950">{concern.subject || stateLabel(concern.concernType) || 'Concern'}</h3>
                <Badge tone={concernTone(concern.status)}>{stateLabel(concern.status || 'submitted')}</Badge>
              </div>
              <p className="mt-4 line-clamp-2 text-base leading-7 text-slate-700">{concern.description}</p>
              {concern.adminResponse && <p className="mt-4 border-l-4 border-blue-300 pl-4 text-base leading-7 text-blue-950"><span className="font-bold">Administration response: </span>{concern.adminResponse}</p>}
              <p className="mt-4 text-sm text-slate-500">Submitted {dateLabel(concern.submittedAt)}</p>
            </article>)}
          </div> : <div className="w-full text-left"><EmptyMessage>You haven’t submitted a concern yet.</EmptyMessage><LinkButton onClick={() => go('concerns')}>Submit a concern</LinkButton></div>}
        </Section>
      </div>

    </main>
    </div>
  );
};
