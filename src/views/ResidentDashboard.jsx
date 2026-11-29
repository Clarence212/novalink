import React from 'react';
import { useApp } from '../context/AppContext';
import {
  ArrowRight, Bell, CarFront, CircleAlert,
  CreditCard, MessageCircle, ReceiptText,
} from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';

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
  if (value === 'medium') return 'amber';
  return 'blue';
};

const Badge = ({ children, tone = 'slate' }) => {
  const tones = {
    blue: 'bg-blue-50 text-blue-800', green: 'bg-emerald-50 text-emerald-800',
    amber: 'bg-amber-50 text-amber-900', red: 'bg-rose-50 text-rose-800', slate: 'bg-slate-100 text-slate-700',
  };
  return <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${tones[tone] || tones.slate}`}>{children}</span>;
};

const Section = ({ title, icon: Icon, action, children, className = '', subtitle }) => (
  <section className={`min-w-0 ${className}`}>
    <div className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-slate-200 pb-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-900"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="text-left text-xl font-bold not-italic text-slate-900 sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>}
        </div>
      </div>
      <div className="mt-1 justify-self-end">{action}</div>
    </div>
    {children}
  </section>
);

const LinkButton = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="inline-flex min-h-11 w-40 shrink-0 items-center justify-between gap-2 rounded-lg px-3 text-left text-base font-semibold text-blue-800 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-700">
    <span className="truncate">{children}</span><ArrowRight className="h-4 w-4 shrink-0" />
  </button>
);

const EmptyMessage = ({ children }) => <p className="py-5 text-base leading-relaxed text-slate-600">{children}</p>;

export const ResidentDashboard = ({ setActiveView }) => {
  const {
    currentUser, currentHomeowner, dues, payments, vehicles, concerns,
    announcements, stickerRenewals, stickerRenewalPeriod, isRestricted,
  } = useApp();

  const homeownerId = currentHomeowner?.id;
  const myDues = dues.filter((item) => item.homeownerId === homeownerId);
  const myPayments = payments.filter((item) => item.homeownerId === homeownerId);
  const myVehicles = vehicles.filter((item) => item.homeownerId === homeownerId);
  const myConcerns = concerns.filter((item) => item.homeownerId === homeownerId);
  const myRenewals = stickerRenewals.filter((item) => item.homeownerId === homeownerId);
  const outstandingDues = myDues.filter((item) => Number(item.balanceDue ?? item.amountDue ?? 0) > 0);
  const outstandingTotal = outstandingDues.reduce((total, item) => total + Number(item.balanceDue ?? item.amountDue ?? 0), 0);
  const latestDues = [...myDues].sort((a, b) => String(b.billingMonthDate || '').localeCompare(String(a.billingMonthDate || ''))).slice(0, 4);
  const latestPayments = [...myPayments].sort((a, b) => String(b.createdAt || b.paymentDate || '').localeCompare(String(a.createdAt || a.paymentDate || ''))).slice(0, 3);
  const latestConcerns = myConcerns;
  const latestAnnouncements = announcements.slice(0, 4);
  const residentName = currentHomeowner?.ownerName || currentUser?.fullName || 'Resident';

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
    <main className="mx-auto max-w-[1440px] space-y-9 px-4 py-6 text-slate-800 sm:px-7 sm:py-9 lg:px-9">
      <header className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-7 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-sm font-bold uppercase tracking-[0.16em] text-blue-800">Resident dashboard</p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">Good day, {residentName}</h1>
          <p className="mt-2 text-lg text-slate-600">Your community updates, account, and requests at a glance.</p>
        </div>
        <div className="border-l-4 border-blue-700 py-1 pl-4 text-base text-slate-700">
          <span className="block text-sm font-bold uppercase tracking-wide text-slate-500">Home address</span>
          <span className="mt-1 block text-lg font-semibold text-slate-900">{currentHomeowner?.blockLot || 'Not provided'}</span>
        </div>
      </header>

      {isRestricted && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-amber-950" role="status">
          <div className="flex items-center gap-3"><CircleAlert className="h-6 w-6 shrink-0" /><p className="text-base font-semibold">Your account has a service restriction. Please review your dues or contact the administration.</p></div>
          <LinkButton onClick={() => go('dues')}>Review dues</LinkButton>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-x-9 gap-y-10 xl:grid-cols-2">
        <Section title="Announcements" subtitle="The latest news from your community" icon={Bell} action={<LinkButton onClick={() => go('announcements')}>All announcements</LinkButton>}>
          {latestAnnouncements.length ? <div className="divide-y divide-slate-100">
            {latestAnnouncements.map((announcement) => (
              <article key={announcement.id} className="border-l-2 border-blue-200 py-4 pl-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-lg font-bold text-slate-950">{announcement.title}</h3>
                  {announcement.priority && announcement.priority !== 'normal' && <Badge tone={priorityTone(announcement.priority)}>{stateLabel(announcement.priority)} priority</Badge>}
                </div>
                <p className="mt-2 line-clamp-3 whitespace-pre-line text-base leading-relaxed text-slate-700">{announcement.content}</p>
                <p className="mt-2 text-sm text-slate-500">Posted {dateLabel(announcement.datePosted)}</p>
              </article>
            ))}
          </div> : <EmptyMessage>There are no announcements yet. New community updates will appear here.</EmptyMessage>}
        </Section>

        <Section title="Registered vehicles" subtitle={`${myVehicles.length} on your household record`} icon={CarFront} action={<LinkButton onClick={() => go('vehicles')}>Manage vehicles</LinkButton>}>
          {myVehicles.length ? <div className="divide-y divide-slate-200">
            {myVehicles.map((vehicle) => {
              const vehicleRenewals = myRenewals.filter((renewal) => renewal.vehicleId === vehicle.id);
              const currentSticker = vehicleRenewals.find((renewal) => renewal.status === 'approved') || vehicleRenewals[0];
              const periodEnd = currentSticker?.renewalPeriod?.match(/\d{4}\s*[-–]\s*(\d{4})/)?.[1];
              const statusTone = vehicle.approvalStatus === 'approved' ? 'green' : vehicle.approvalStatus === 'rejected' ? 'red' : 'amber';
              return <article key={vehicle.id} className="grid grid-cols-1 gap-4 py-5 sm:grid-cols-[minmax(0,1fr)_190px] sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-3"><h3 className="text-lg font-bold text-slate-950">{vehicle.makeModel || vehicle.vehicleType || 'Vehicle'}</h3><Badge tone={statusTone}>{stateLabel(vehicle.approvalStatus || 'pending')}</Badge></div>
                  <p className="mt-2 text-base leading-relaxed text-slate-700">{vehicle.vehicleType || 'Vehicle'}{vehicle.color ? ` · ${vehicle.color}` : ''}</p>
                  <p className="mt-1 text-base font-semibold text-slate-800">Plate: {vehicle.plateNumber || 'Not provided'}</p>
                </div>
                <div className="border-l-0 pl-0 sm:border-l sm:border-slate-200 sm:pl-5">
                  <p className="text-sm font-bold uppercase tracking-wide text-slate-500">Sticker expiration</p>
                  {currentSticker?.status === 'approved' ? <><p className="mt-1 text-lg font-bold text-slate-950">Valid through {periodEnd || currentSticker.renewalPeriod}</p><p className="mt-1 text-sm text-slate-600">Sticker {currentSticker.stickerNumber || 'issued'} · {currentSticker.renewalPeriod}</p></> : <p className="mt-1 text-base text-slate-700">{currentSticker ? `${stateLabel(currentSticker.status)} · ${currentSticker.renewalPeriod}` : 'No approved sticker on record'}</p>}
                  {stickerRenewalPeriod && currentSticker?.renewalPeriod !== stickerRenewalPeriod && <p className="mt-1 text-sm font-semibold text-amber-800">Renewal due for {stickerRenewalPeriod}</p>}
                </div>
              </article>;
            })}
            <div className="pt-3"><LinkButton onClick={() => go('stickers')}>Sticker renewals</LinkButton></div>
          </div> : <div><EmptyMessage>No vehicles are registered yet.</EmptyMessage><LinkButton onClick={() => go('vehicles')}>Register a vehicle</LinkButton></div>}
        </Section>
      </div>

      <div className="grid grid-cols-1 items-start gap-x-9 gap-y-10 xl:grid-cols-2">
        <Section title="Dues & payment history" subtitle="Recent charges and submitted payments" icon={ReceiptText} className="xl:flex xl:h-[620px] xl:flex-col xl:overflow-hidden" action={<LinkButton onClick={() => go('dues')}>Open dues</LinkButton>}>
          <div className="min-h-0 xl:flex-1 xl:overflow-y-auto xl:overscroll-contain xl:pr-3 [scrollbar-color:#94a3b8_#f1f5f9] [scrollbar-width:thin]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <span className="text-base font-semibold text-slate-700">Balance due</span>
            <span className="text-xl font-extrabold text-slate-950">{peso(outstandingTotal)}</span>
          </div>
          {latestDues.length ? <div className="space-y-2">
            {latestDues.map((due) => {
              const totalCharge = Number(due.amountDue || 0) + Number(due.penaltyAmount || 0);
              const paidAmount = Number(due.amountApplied || 0);
              const paidPercent = totalCharge > 0 ? Math.min(100, Math.round((paidAmount / totalCharge) * 100)) : 0;
              const balance = Number(due.balanceDue ?? due.amountDue ?? 0);
              return <div key={due.id} className="border-b border-slate-100 py-3 last:border-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="text-base font-semibold text-slate-900">{due.billingMonth}</p><p className="mt-0.5 text-sm text-slate-600">Due {dateLabel(due.dueDate)}</p></div>
                  <div className="text-right"><p className="text-base font-bold text-slate-900">{peso(balance)}</p><Badge tone={balance > 0 ? (due.displayStatus === 'partial' ? 'blue' : (Number(due.daysOverdue) > 0 ? 'red' : 'amber')) : 'green'}>{balance > 0 ? (due.displayStatus === 'partial' ? 'Partially paid' : (Number(due.daysOverdue) > 0 ? 'Past due' : 'Unpaid')) : 'Paid'}</Badge></div>
                </div>
                <div className="mt-2 flex items-center gap-3" aria-label={`${paidPercent}% paid`}>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-700 transition-[width]" style={{ width: `${paidPercent}%` }} /></div>
                  <span className="min-w-12 text-right text-xs font-semibold text-slate-600">{paidPercent}% paid</span>
                </div>
              </div>;
            })}
          </div> : <EmptyMessage>No dues have been posted to your account.</EmptyMessage>}
          <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="mb-2 text-base font-bold text-slate-900">Recent payment history</h3>
            {latestPayments.length ? latestPayments.map((payment) => <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div><p className="text-base font-semibold text-slate-800">{peso(payment.amountPaid)}</p><p className="text-sm text-slate-600">{dateLabel(payment.paymentDate || payment.createdAt)}{payment.paymentReference ? ` · Ref. ${payment.paymentReference}` : ''}</p></div>
              <Badge tone={paymentTone(payment.validationStatus)}>{stateLabel(payment.validationStatus || 'pending')}</Badge>
            </div>) : <p className="py-2 text-base text-slate-600">No payments have been submitted yet.</p>}
          </div>
          </div>
        </Section>

        <Section title="My concerns" subtitle="Messages and responses from the administration" icon={MessageCircle} className="flex min-h-0 flex-col xl:h-[620px]" action={<LinkButton onClick={() => go('concerns')}>View concerns</LinkButton>}>
          {latestConcerns.length ? <div className="w-full min-w-0 max-h-[520px] divide-y divide-slate-100 overflow-y-auto overscroll-contain pr-3 text-left [scrollbar-color:#94a3b8_#f1f5f9] [scrollbar-width:thin]">
            {latestConcerns.map((concern) => <article key={concern.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-left text-lg font-bold not-italic text-slate-950">{concern.subject || stateLabel(concern.concernType) || 'Concern'}</h3>
                <Badge tone={concernTone(concern.status)}>{stateLabel(concern.status || 'submitted')}</Badge>
              </div>
              <p className="mt-2 line-clamp-2 text-base leading-relaxed text-slate-700">{concern.description}</p>
              {concern.adminResponse && <p className="mt-3 border-l-4 border-blue-300 pl-3 text-base leading-relaxed text-blue-950"><span className="font-bold">Administration response: </span>{concern.adminResponse}</p>}
              <p className="mt-2 text-sm text-slate-500">Submitted {dateLabel(concern.submittedAt)}</p>
            </article>)}
          </div> : <div className="w-full text-left"><EmptyMessage>You haven’t submitted a concern yet.</EmptyMessage><LinkButton onClick={() => go('concerns')}>Submit a concern</LinkButton></div>}
        </Section>
      </div>

    </main>
    <SiteFooter />
    </div>
  );
};
