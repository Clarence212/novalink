import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays, CheckCircle, ChevronLeft, ChevronRight, Edit2, List,
  Plus, QrCode, SlidersHorizontal, X, XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Button, EmptyState, FieldError, HelpText, PageHeader } from '../components/ui/Primitives';
import { apiFetchFacilityAvailability } from '../services/api';
import { TimeEntry } from '../components/TimeEntry';

const timeToMinutes = (value) => {
  if (!/^\d{2}:\d{2}$/.test(value || '')) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
};
const minutesToTime = (value) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
const nearestAvailableTime = (options, requested) => {
  if (!options.length) return '';
  const requestedMinutes = timeToMinutes(requested);
  if (requestedMinutes === null) return options[0];
  return options.find((value) => timeToMinutes(value) >= requestedMinutes) || options[options.length - 1];
};
const displayTime = (value) => {
  const minutes = timeToMinutes(value);
  return minutes === null ? value : new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
};
const conflictsWithBusyTime = (start, end, blocked, bufferMinutes = 60) => blocked.some((range) => (
  start - bufferMinutes < timeToMinutes(range.end) && end + bufferMinutes > timeToMinutes(range.start)
));
const timeChoices = Array.from({ length: 48 }, (_, index) => minutesToTime(index * 30));
const reservationUnavailableRange = (reservation, bufferMinutes = 60) => {
  const start = timeToMinutes(reservation.startTime);
  const end = timeToMinutes(reservation.endTime);
  if (start === null || end === null) return '';
  return `${displayTime(minutesToTime(Math.max(0, start - bufferMinutes)))} – ${displayTime(minutesToTime(Math.min(1440, end + bufferMinutes)))}`;
};
const CANCELLATION_REASONS = [
  'Facility unavailable or under maintenance',
  'Schedule conflict or facility already reserved',
  'Payment proof could not be verified',
  'Incomplete or incorrect reservation information',
  'Reservation does not meet facility policies',
  'Other administrative reason',
];
const STATUS_CLASS = {
  pending: 'border-amber-700/50 bg-amber-950/60 text-amber-300',
  approved: 'border-emerald-700/50 bg-emerald-950/60 text-emerald-300',
  rejected: 'border-red-700/50 bg-red-950/60 text-red-300',
  cancelled: 'border-slate-700 bg-slate-800 text-slate-400',
};
const statusBadge = (status) => <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${STATUS_CLASS[status] || STATUS_CLASS.cancelled}`}>{status}</span>;
const dateKey = (date) => date.toISOString().slice(0, 10);
const manilaDateKey = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
const manilaCurrentMinutes = (instant = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
  return values.hour * 60 + values.minute;
};
const monthTitle = (date) => new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
const formatDate = (value) => new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const reference = (id) => `RSV-${String(id || '').replace(/-/g, '').slice(0, 8).toUpperCase() || 'PENDING'}`;

const calendarDays = (month) => {
  const year = month.getUTCFullYear();
  const monthIndex = month.getUTCMonth();
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const leadingDays = first.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cellCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;
  return Array.from({ length: cellCount }, (_, index) => {
    const dayOfMonth = index - leadingDays + 1;
    if (dayOfMonth < 1 || dayOfMonth > daysInMonth) {
      return { date: null, key: `blank-${year}-${monthIndex}-${index}`, currentMonth: false };
    }
    const date = new Date(Date.UTC(year, monthIndex, dayOfMonth));
    return { date, key: dateKey(date), currentMonth: true };
  });
};

export const FacilityReservations = () => {
  const { currentUser, currentHomeowner, reservations, facilities, addReservation, updateReservationStatus, declineReservation, isRestricted, saveFacility, paymentQRCode, reservationDepositAmount, updatePaymentQr } = useApp();
  const isAdmin = currentUser?.role === 'admin';
  const today = manilaDateKey();
  const [display, setDisplay] = useState('calendar');
  const [month, setMonth] = useState(() => new Date(`${today.slice(0, 7)}-01T00:00:00Z`));
  const [facilityFilter, setFacilityFilter] = useState(isAdmin ? 'all' : String(facilities.find((facility) => facility.isActive)?.id || 'all'));
  const [selectedDate, setSelectedDate] = useState(today);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ facilityId: facilities.find((facility) => facility.isActive)?.id || '', date: '', startTime: '', endTime: '', purpose: '', paymentReference: '', proofFile: null });
  const [timeAdjustmentMessage, setTimeAdjustmentMessage] = useState('');
  const [facilityForm, setFacilityForm] = useState(null);
  const [showQrSettings, setShowQrSettings] = useState(false);
  const [qrForm, setQrForm] = useState({ provider: 'GCash', accountName: '', accountNumber: '', reservationDepositAmount: 500, image: null, imagePreview: '' });
  const [busyId, setBusyId] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelDetails, setCancelDetails] = useState('');
  const [declineTarget, setDeclineTarget] = useState(null);
  const [declineReason, setDeclineReason] = useState('');
  const [declineDetails, setDeclineDetails] = useState('');
  const [refundReference, setRefundReference] = useState('');
  const [refundProof, setRefundProof] = useState(null);
  const [refundConfirmed, setRefundConfirmed] = useState(false);
  const [availability, setAvailability] = useState({});
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const myReservations = isAdmin ? reservations : reservations.filter((reservation) => reservation.homeownerId === currentHomeowner?.id);
  const filteredReservations = useMemo(() => myReservations.filter((reservation) => facilityFilter === 'all' || String(reservation.facilityId) === facilityFilter), [facilityFilter, myReservations]);
  const selectedReservations = filteredReservations.filter((reservation) => reservation.date === selectedDate);
  const days = useMemo(() => calendarDays(month), [month]);
  const monthKey = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, '0')}`;
  const selectedBusyTimes = availability?.[String(form.facilityId)]?.[form.date] || [];
  const calendarFacilityId = facilityFilter === 'all' ? form.facilityId : facilityFilter;
  const calendarFacility = facilities.find((facility) => String(facility.id) === String(calendarFacilityId));
  const selectedDateBusyTimes = availability?.[String(calendarFacilityId)]?.[selectedDate] || [];
  const startMinutes = timeToMinutes(form.startTime);
  const endMinutes = timeToMinutes(form.endTime);
  const selectedFacility = facilities.find((facility) => String(facility.id) === String(form.facilityId));
  const selectedBufferMinutes = Number(selectedFacility?.reservationBufferMinutes ?? 60);
  const openingMinutes = timeToMinutes(selectedFacility?.openTime || '08:00');
  const closingMinutes = timeToMinutes(selectedFacility?.closeTime || '21:00');
  const earliestStartTime = (date, facilityOpeningMinutes = openingMinutes, bufferMinutes = selectedBufferMinutes) => {
    let minutes = facilityOpeningMinutes;
    if (date === today) {
      // Leave one extra minute so a request cannot reach the server after its setup window has begun.
      minutes = Math.max(minutes, Math.ceil((manilaCurrentMinutes(new Date(clockTick)) + bufferMinutes + 1) / 30) * 30);
    }
    return minutesToTime(minutes);
  };
  const availableStartTimes = timeChoices.filter((value) => {
    const minutes = timeToMinutes(value);
    return minutes + 30 <= closingMinutes && minutes >= timeToMinutes(form.date ? earliestStartTime(form.date, openingMinutes, selectedBufferMinutes) : minutesToTime(openingMinutes))
      && !conflictsWithBusyTime(minutes, minutes + 30, selectedBusyTimes, selectedBufferMinutes);
  });
  const endChoicesFor = (startTime) => timeChoices.filter((value) => {
    const end = timeToMinutes(value);
    const start = timeToMinutes(startTime);
    return start !== null && end > start && end <= closingMinutes && !conflictsWithBusyTime(start, end, selectedBusyTimes, selectedBufferMinutes);
  });
  const availableEndTimes = endChoicesFor(form.startTime);
  const availableStartTimesKey = availableStartTimes.join('|');
  const selectedBusyTimesKey = selectedBusyTimes.map((range) => `${range.start}-${range.end}`).join('|');
  const selectedTimeUnavailable = (() => {
    if (startMinutes !== null && (!form.date || !availableStartTimes.includes(form.startTime))) return true;
    if (startMinutes === null || endMinutes === null) return false;
    return endMinutes <= startMinutes
      || startMinutes < openingMinutes
      || endMinutes > closingMinutes
      || !availableEndTimes.includes(form.endTime)
      || (form.date === today && startMinutes < timeToMinutes(earliestStartTime(form.date, openingMinutes, selectedBufferMinutes)))
      || conflictsWithBusyTime(startMinutes, endMinutes, selectedBusyTimes, selectedBufferMinutes);
  })();

  useEffect(() => {
    if (!form.date || availabilityLoading || availabilityError) return;
    const startWasUnavailable = Boolean(form.startTime && !availableStartTimes.includes(form.startTime));
    const nextStart = availableStartTimes.includes(form.startTime)
      ? form.startTime
      : nearestAvailableTime(availableStartTimes, form.startTime);
    const nextEndOptions = endChoicesFor(nextStart);
    const endWasUnavailable = Boolean(form.endTime && !nextEndOptions.includes(form.endTime));
    const nextEnd = nextEndOptions.includes(form.endTime)
      ? form.endTime
      : nearestAvailableTime(nextEndOptions, form.endTime);
    if (startWasUnavailable || endWasUnavailable) {
      setTimeAdjustmentMessage(nextStart && nextEnd
        ? `The selected time overlapped an unavailable period, so it was adjusted to ${displayTime(nextStart)}–${displayTime(nextEnd)}.`
        : 'No available time remains for this selection. Choose another date or facility.');
    }
    if (nextStart !== form.startTime || nextEnd !== form.endTime) {
      setForm((previous) => previous.startTime === nextStart && previous.endTime === nextEnd
        ? previous
        : { ...previous, startTime: nextStart, endTime: nextEnd });
    }
  }, [form.date, form.facilityId, form.startTime, form.endTime, availabilityLoading, availabilityError, availableStartTimesKey, selectedBusyTimesKey, selectedBufferMinutes, closingMinutes]);
  useEffect(() => {
    const active = facilities.filter((facility) => facility.isActive);
    if (active.length && !active.some((facility) => String(facility.id) === String(form.facilityId))) {
      setForm((previous) => ({ ...previous, facilityId: active[0].id }));
    }
    if (!isAdmin && active.length && facilityFilter === 'all') setFacilityFilter(String(active[0].id));
  }, [facilities, form.facilityId, facilityFilter, isAdmin]);

  useEffect(() => {
    let active = true;
    setAvailabilityLoading(true);
    setAvailabilityError(false);
    apiFetchFacilityAvailability(monthKey)
      .then((next) => { if (active) setAvailability(next); })
      .catch(() => { if (active) setAvailabilityError(true); })
      .finally(() => { if (active) setAvailabilityLoading(false); });
    return () => { active = false; };
  }, [monthKey, facilities]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setQrForm({
      provider: paymentQRCode?.provider || 'GCash',
      accountName: paymentQRCode?.gcashName || '',
      accountNumber: paymentQRCode?.gcashNumber || '',
      reservationDepositAmount: reservationDepositAmount ?? 500,
      image: null,
      imagePreview: '',
    });
  }, [paymentQRCode?.provider, paymentQRCode?.gcashName, paymentQRCode?.gcashNumber, paymentQRCode?.imagePath, reservationDepositAmount]);

  const isDayAvailable = (date, facilityId = form.facilityId) => {
    if (date < today || availabilityLoading || availabilityError) return false;
    const facility = facilities.find((item) => String(item.id) === String(facilityId));
    const open = timeToMinutes(facility?.openTime || '08:00');
    const close = timeToMinutes(facility?.closeTime || '21:00');
    const blocked = availability?.[String(facilityId)]?.[date] || [];
    const bufferMinutes = Number(facility?.reservationBufferMinutes ?? 60);
    const earliest = timeToMinutes(earliestStartTime(date, open, bufferMinutes));
    for (let start = earliest; start + 30 <= close; start += 30) {
      if (!conflictsWithBusyTime(start, start + 30, blocked, bufferMinutes)) return true;
    }
    return false;
  };

  const submitRequirements = [];
  if (!form.facilityId) submitRequirements.push('Choose a facility.');
  if (!form.date) submitRequirements.push('Choose a reservation date.');
  else if (availabilityLoading) submitRequirements.push('Wait while availability is checked.');
  else if (availabilityError) submitRequirements.push('Availability could not be loaded. Close this form and try again.');
  else if (!isDayAvailable(form.date)) submitRequirements.push('No reservation time is available on this date.');
  if (!form.startTime) submitRequirements.push('Enter a start time.');
  if (!form.endTime) submitRequirements.push('Enter an end time.');
  if (selectedTimeUnavailable) submitRequirements.push('Choose a time within opening hours that is still available.');
  if (!form.purpose.trim()) submitRequirements.push('Enter the reservation purpose.');
  if (!form.paymentReference.trim()) submitRequirements.push('Enter the payment reference number.');
  if (!form.proofFile) submitRequirements.push('Attach the transaction screenshot.');
  if (form.proofFile && !['image/jpeg', 'image/png', 'image/webp'].includes(form.proofFile.type)) submitRequirements.push('The screenshot must be a JPG, PNG, or WebP image.');
  if (form.proofFile && form.proofFile.size > 5 * 1024 * 1024) submitRequirements.push('The screenshot must be 5 MB or smaller.');

  const refreshAvailability = async () => {
    setAvailabilityLoading(true);
    try {
      setAvailability(await apiFetchFacilityAvailability(monthKey));
      setAvailabilityError(false);
      return true;
    } catch {
      setAvailabilityError(true);
      return false;
    } finally {
      setAvailabilityLoading(false);
    }
  };

  const conflict = selectedTimeUnavailable;

  const openReservation = (date = '', facilityId = '') => {
    setTimeAdjustmentMessage('');
    setForm({ facilityId: facilityId || facilities.find((facility) => facility.isActive)?.id || '', date, startTime: '', endTime: '', purpose: '', paymentReference: '', proofFile: null });
    setShowForm(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitRequirements.length) return;
    const result = await addReservation({ ...form, depositAmount: reservationDepositAmount });
    if (result.success) {
      setShowForm(false);
      setSelectedDate(form.date);
      await refreshAvailability();
    } else if (/unavailable|no longer available|conflict/i.test(result.message || '')) {
      setTimeAdjustmentMessage('That time was just taken. Refreshing availability and adjusting your selection…');
      const refreshed = await refreshAvailability();
      if (!refreshed) {
        setTimeAdjustmentMessage('Availability could not be refreshed. Please close and reopen the reservation form.');
      }
    }
  };

  const setStatus = async (id, status) => {
    if (status === 'rejected') {
      setDeclineTarget(id);
      setDeclineReason('');
      setDeclineDetails('');
      setRefundReference('');
      setRefundProof(null);
      setRefundConfirmed(false);
      return;
    }
    if (status === 'cancelled') {
      setCancelTarget(id);
      setCancelReason('');
      setCancelDetails('');
      return;
    }
    setBusyId(`${status}-${id}`);
    await updateReservationStatus(id, status);
    setBusyId('');
    await refreshAvailability();
  };

  const confirmDecline = async (event) => {
    event.preventDefault();
    if (!declineTarget || !declineReason || !refundReference.trim() || !refundProof || !refundConfirmed
      || (declineReason === 'Other administrative reason' && !declineDetails.trim())) return;
    setBusyId(`rejected-${declineTarget}`);
    const result = await declineReservation(declineTarget, {
      reason: declineReason,
      reasonDetails: declineDetails.trim(),
      refundReference: refundReference.trim(),
      refundProof,
    });
    setBusyId('');
    if (result?.success) {
      setDeclineTarget(null);
      await refreshAvailability();
    }
  };

  const confirmCancellation = async (event) => {
    event.preventDefault();
    if (!cancelTarget || !cancelReason || (cancelReason === 'Other administrative reason' && !cancelDetails.trim())) return;
    setBusyId(`cancelled-${cancelTarget}`);
    const result = await updateReservationStatus(cancelTarget, 'cancelled', cancelReason, cancelDetails.trim());
    setBusyId('');
    if (result?.success) {
      setCancelTarget(null);
      await refreshAvailability();
    }
  };

  const editFacility = (facility = null) => setFacilityForm(facility ? {
    id: facility.id, name: facility.name, description: facility.description || '', capacity: String(facility.capacity),
    rate: facility.rate, openTime: facility.openTime || '08:00', closeTime: facility.closeTime || '21:00', reservationBufferMinutes: Number(facility.reservationBufferMinutes ?? 60), guestBookable: facility.guestBookable, isActive: facility.isActive,
    imageFile: null, imagePreview: facility.imageUrl || '', imagePositionY: facility.imagePositionY ?? 50,
  } : { name: '', description: '', capacity: '', rate: '', openTime: '08:00', closeTime: '21:00', reservationBufferMinutes: 60, guestBookable: true, isActive: true, imageFile: null, imagePreview: '', imagePositionY: 50 });

  const handleFacilitySave = async (event) => {
    event.preventDefault();
    const result = await saveFacility({ ...facilityForm, capacity: Number(facilityForm.capacity) });
    if (result.success) setFacilityForm(null);
  };

  const handleQrSave = async (event) => {
    event.preventDefault();
    setBusyId('save-qr');
    const result = await updatePaymentQr({
      provider: qrForm.provider.trim(),
      accountName: qrForm.accountName.trim(),
      accountNumber: qrForm.accountNumber.trim(),
      reservationDepositAmount: Number(qrForm.reservationDepositAmount),
      image: qrForm.image,
    });
    setBusyId('');
    if (result.success) setShowQrSettings(false);
  };

  const moveMonth = (amount) => setMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + amount, 1)));

  return (
    <div className="guest-portal facility-reservation-page mx-auto max-w-7xl space-y-6 p-5 sm:p-8">
      <PageHeader
        eyebrow="Community facilities"
        title="Facility Reservations"
        description={isAdmin ? 'Review availability, approve requests, and keep facility information current.' : 'Check live availability before requesting a community facility.'}
        actions={<>
          {isAdmin && <Button variant="secondary" onClick={() => { setQrForm({ provider: paymentQRCode?.provider || 'GCash', accountName: paymentQRCode?.gcashName || '', accountNumber: paymentQRCode?.gcashNumber || '', reservationDepositAmount: reservationDepositAmount ?? 500, image: null, imagePreview: '' }); setShowQrSettings(true); }}><QrCode className="h-4 w-4" /> Payment QR</Button>}
          {isAdmin && <Button variant="secondary" onClick={() => editFacility()}><Plus className="h-4 w-4" /> Add facility</Button>}
          {!isAdmin && !isRestricted && <Button onClick={() => openReservation(selectedDate >= today ? selectedDate : '', calendarFacilityId)}><Plus className="h-4 w-4" /> New reservation</Button>}
        </>}
      />

      {isRestricted && !isAdmin && <div className="rounded-2xl border border-amber-700/50 bg-amber-950/30 p-4 text-sm text-amber-200"><strong>Reservations are temporarily restricted.</strong><p className="mt-1 text-xs text-amber-300/80">Settle overdue dues to restore access to facility booking.</p></div>}

      <section>
        <div className="mb-3 flex items-end justify-between"><div><p className="ui-eyebrow">Facilities</p><h2 className="mt-1 text-base font-bold text-slate-100">Capacity and rates</h2></div></div>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))' }}>
          {facilities.filter((facility) => isAdmin || facility.isActive).map((facility) => <article key={facility.id} className={`ui-surface p-4 ${!facility.isActive ? 'opacity-60' : ''}`}>
            {facility.imageUrl && <img src={facility.imageUrl} alt={`${facility.name} facility`} style={{ objectPosition: `center ${facility.imagePositionY ?? 50}%` }} className="mb-3 h-36 w-full rounded-xl object-cover" />}
            <div className="flex items-start justify-between gap-3"><span className="ui-icon-tile ui-icon-blue"><CalendarDays className="h-5 w-5" /></span>{isAdmin && <button type="button" onClick={() => editFacility(facility)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-800 hover:text-blue-400" aria-label={`Edit ${facility.name}`}><Edit2 className="h-4 w-4" /></button>}</div>
            <h3 className="mt-3 text-sm font-bold text-slate-100">{facility.name}</h3><p className="mt-1 min-h-8 text-xs leading-4 text-slate-500">{facility.description}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[11px]"><span className="rounded-lg bg-slate-800 px-2 py-1 text-slate-300">{facility.capacity} people</span><span className="rounded-lg bg-blue-950 px-2 py-1 font-bold text-blue-300">{facility.rate}</span></div>
            <p className="mt-3 text-xs font-semibold text-slate-600">Open {displayTime(facility.openTime || '08:00')} – close {displayTime(facility.closeTime || '21:00')}</p>
            <p className="mt-1 text-xs text-slate-500">{Number(facility.reservationBufferMinutes ?? 60)} min setup and cleanup buffer</p>
            <p className="mt-2 text-[11px] font-semibold text-slate-500">{facility.guestBookable ? 'Guest booking allowed' : 'Residents only'}{!facility.isActive && ' · Inactive'}</p>
          </article>)}
        </div>
      </section>

      <section className="ui-surface overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-800 px-5 py-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2"><Button variant="ghost" className="px-2.5" onClick={() => moveMonth(-1)} aria-label="Previous month"><ChevronLeft className="h-5 w-5" /></Button><h2 className="min-w-40 text-center text-base font-bold text-slate-100">{monthTitle(month)}</h2><Button variant="ghost" className="px-2.5" onClick={() => moveMonth(1)} aria-label="Next month"><ChevronRight className="h-5 w-5" /></Button><button type="button" onClick={() => { setMonth(new Date(`${today.slice(0, 7)}-01T00:00:00Z`)); setSelectedDate(today); }} className="ml-1 text-xs font-bold text-blue-400 hover:text-blue-300">Today</button></div>
          <div className="flex flex-wrap gap-2"><label className="relative"><span className="sr-only">Filter by facility</span><SlidersHorizontal className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" /><select className="ui-input min-w-48 pl-9" value={facilityFilter} onChange={(event) => setFacilityFilter(event.target.value)}><option value="all">All facilities</option>{facilities.map((facility) => <option key={facility.id} value={facility.id}>{facility.name}</option>)}</select></label><div className="flex rounded-xl border border-slate-700 bg-slate-800 p-1"><button type="button" onClick={() => setDisplay('calendar')} className={`rounded-lg px-3 py-2 text-xs font-bold ${display === 'calendar' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}><CalendarDays className="inline h-4 w-4 sm:mr-1" /><span className="hidden sm:inline"> Calendar</span></button><button type="button" onClick={() => setDisplay('list')} className={`rounded-lg px-3 py-2 text-xs font-bold ${display === 'list' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}><List className="inline h-4 w-4 sm:mr-1" /><span className="hidden sm:inline"> List</span></button></div></div>
        </div>

        {display === 'calendar' ? <div className="grid min-w-0 gap-0 2xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 overflow-x-auto p-4 sm:p-6">
            <div className="min-w-[680px]">
              <div className="grid grid-cols-7">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div key={day} className="px-2 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-600">{day}</div>)}</div>
              <div className="grid grid-cols-7 overflow-hidden rounded-2xl border border-slate-800">{days.map((day) => {
                if (!day.date) return <div key={day.key} aria-hidden="true" className="min-h-28 border-b border-r border-transparent bg-transparent" />;
                const entries = filteredReservations.filter((reservation) => reservation.date === day.key && reservation.status !== 'cancelled');
                const blocked = availability?.[String(calendarFacilityId)]?.[day.key] || [];
                const available = isDayAvailable(day.key, calendarFacilityId);
                const selected = selectedDate === day.key;
                return <button type="button" key={day.key} disabled={!isAdmin && (!day.currentMonth || day.key < today || availabilityLoading || availabilityError)} onClick={() => { setSelectedDate(day.key); if (!isAdmin && available && !isRestricted) openReservation(day.key, calendarFacilityId); }} className={`min-h-28 border-b border-r border-slate-800 p-3 text-left transition ${!available ? 'bg-slate-100 dark:bg-slate-800/70' : 'bg-white hover:bg-slate-50 dark:bg-slate-900/60 dark:hover:bg-slate-800'} ${selected ? 'ring-2 ring-inset ring-blue-500' : ''}`} aria-label={`${formatDate(day.key)}${available ? ', available' : ', unavailable'}`}><span className={`relative flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${!available ? 'text-slate-700 dark:text-slate-200' : day.key === today ? 'bg-blue-600 text-white' : 'text-slate-700 dark:text-slate-300'}`}>{day.date.getUTCDate()}{!available && <span aria-hidden="true" className="pointer-events-none absolute left-0 top-1/2 h-[2px] w-8 -translate-y-1/2 rotate-45 rounded-full bg-red-600" />}</span><div className="mt-2 space-y-1">{blocked.slice(0, 2).map((range) => <span key={`${range.start}-${range.end}`} className="block truncate text-[10px] font-bold text-slate-600 dark:text-slate-300">{displayTime(range.start)}–{displayTime(range.end)}</span>)}{entries.length > 2 && <span className="block text-[10px] font-bold text-slate-500">+{entries.length - 2} more</span>}</div></button>;
              })}</div>
            </div>
            <p className="mobile-table-hint mt-3">Swipe horizontally to view the complete month.</p>
          </div>
          <aside className="min-w-0 border-t border-slate-200 p-5 2xl:border-l 2xl:border-t-0 dark:border-slate-800">
            <p className="ui-eyebrow">Selected date</p><h3 className="mt-1 text-base font-bold text-slate-100">{formatDate(selectedDate)}</h3>
            {calendarFacility && <div className="mt-4 border-b border-slate-200 pb-4"><p className="text-sm font-bold text-slate-900">{calendarFacility.name}</p><p className="mt-1 text-xs leading-5 text-slate-600">Capacity: {calendarFacility.capacity} people<br />Rate: {calendarFacility.rate}<br />Open {displayTime(calendarFacility.openTime || '08:00')} – close {displayTime(calendarFacility.closeTime || '21:00')}<br />Setup and cleanup: {Number(calendarFacility.reservationBufferMinutes ?? 60)} minutes before and after<br />{calendarFacility.guestBookable ? 'Guest and resident booking' : 'Resident booking'}</p></div>}
            {selectedDateBusyTimes.length > 0 && <div className="mt-3 border-b border-slate-200 pb-3 dark:border-slate-800"><p className="text-sm font-bold text-slate-700 dark:text-slate-300">Unavailable, including setup and cleanup</p><ul className="mt-2 space-y-1">{selectedDateBusyTimes.map((range) => <li key={`${range.start}-${range.end}`} className="text-base font-bold text-slate-600 dark:text-slate-300">{displayTime(range.start)} – {displayTime(range.end)}</li>)}</ul></div>}
            {availabilityLoading && <p className="mt-3 text-xs text-slate-500">Checking availability…</p>}
            {availabilityError && <p className="mt-3 text-xs font-semibold text-red-300">Availability could not be loaded.</p>}
            <div className="mt-4 space-y-3">{selectedReservations.map((reservation) => <ReservationCard key={reservation.id} reservation={reservation} facilities={facilities} isAdmin={isAdmin} busyId={busyId} setStatus={setStatus} />)}{selectedReservations.length === 0 && <div className="py-3"><p className="text-sm font-semibold text-slate-700">{selectedDateBusyTimes.length ? 'No reservation details for this date.' : 'No reservations for this facility and date.'}</p><p className="mt-1 text-xs leading-5 text-slate-500">{selectedDateBusyTimes.length ? 'Unavailable periods are listed above.' : 'Choose a date with an available time to request this facility.'}</p>{!isAdmin && !isRestricted && isDayAvailable(selectedDate) && <Button className="mt-3" onClick={() => openReservation(selectedDate, calendarFacilityId)}>Request this date</Button>}</div>}</div>
          </aside>
        </div> : <ReservationTable reservations={filteredReservations} facilities={facilities} isAdmin={isAdmin} busyId={busyId} setStatus={setStatus} />}
      </section>

      {showForm && <div className="ui-modal-backdrop"><form onSubmit={handleSubmit} className="ui-modal reservation-form-scrollbar max-h-[calc(100dvh-2rem)] max-w-[90rem] overflow-y-auto p-6 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="reservation-form-title">
        <div className="flex items-start justify-between gap-4"><div><p className="ui-eyebrow">Reservation request</p><h2 id="reservation-form-title" className="mt-1 text-2xl font-bold text-slate-100">Choose an available schedule</h2><p className="mt-1 text-base text-slate-500">Your request remains pending until an administrator approves it.</p></div><button type="button" onClick={() => setShowForm(false)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-800 hover:text-white" aria-label="Close reservation form"><X className="h-5 w-5" /></button></div>
        <div className="mt-7 grid gap-8 lg:grid-cols-2">
          <section className="space-y-5">
            <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
              <label><span className="ui-label text-base">Facility <span className="text-red-400">*</span></span><select required className="ui-input min-h-14 text-base" value={form.facilityId} onChange={(event) => { setTimeAdjustmentMessage(''); setForm({ ...form, facilityId: event.target.value, startTime: '', endTime: '' }); }}>{facilities.filter((facility) => facility.isActive).map((facility) => <option key={facility.id} value={facility.id}>{facility.name} · {facility.rate}</option>)}</select></label>
              <label><span className="ui-label text-base">Date <span className="text-red-400">*</span></span><input type="date" required min={today} className="ui-input min-h-14 text-base" value={form.date} onChange={(event) => { const date = event.target.value; setTimeAdjustmentMessage(''); if (date) { setMonth(new Date(`${date.slice(0, 7)}-01T00:00:00Z`)); setSelectedDate(date); } setForm({ ...form, date, startTime: '', endTime: '' }); }} /></label>
              <label><span className="ui-label text-base">Start time <span className="text-red-400">*</span></span><TimeEntry options={availableStartTimes} optionLabel={displayTime} ariaLabel="Available start times" placeholder="Choose a start time" disabled={!form.date || availabilityLoading || availabilityError || !availableStartTimes.length} value={form.startTime} onChange={(value) => { setTimeAdjustmentMessage(''); setForm({ ...form, startTime: value, endTime: '' }); }} /><span className="mt-2 block text-sm leading-6 text-slate-500">Choose an available 30-minute slot. Opens at {displayTime(selectedFacility?.openTime || '08:00')}.</span></label>
              <label><span className="ui-label text-base">End time <span className="text-red-400">*</span></span><TimeEntry options={availableEndTimes} optionLabel={displayTime} ariaLabel="Available end times" placeholder="Choose an end time" disabled={!form.startTime || availabilityLoading || availabilityError || !availableEndTimes.length} value={form.endTime} onChange={(value) => { setTimeAdjustmentMessage(''); setForm({ ...form, endTime: value }); }} /><span className="mt-2 block text-sm leading-6 text-slate-500">Booking must end by {displayTime(selectedFacility?.closeTime || '21:00')}.</span></label>
              <p className="text-sm leading-6 text-slate-600 sm:col-span-2">Allotted setup and cleanup time: <strong>{selectedBufferMinutes} minutes before and after</strong> each booking. The earliest valid start and end are selected automatically; you can change either time.</p>
              {timeAdjustmentMessage && <p className="text-sm font-semibold leading-6 text-amber-800 sm:col-span-2" role="status">{timeAdjustmentMessage}</p>}
              <label className="sm:col-span-2"><span className="ui-label text-base">Purpose <span className="text-red-400">*</span></span><input required maxLength="255" className="ui-input min-h-14 text-base" value={form.purpose} onChange={(event) => setForm({ ...form, purpose: event.target.value })} placeholder="Birthday, meeting, sports activity…" /></label>
            </div>
            {form.startTime && form.endTime && <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-base leading-7 text-blue-950"><p className="font-bold">Setup and cleanup time is added automatically</p><p className="mt-1">Your reservation stays {displayTime(form.startTime)}–{displayTime(form.endTime)}. The facility is unavailable from {displayTime(minutesToTime(Math.max(0, startMinutes - selectedBufferMinutes)))} to {displayTime(minutesToTime(Math.min(1440, endMinutes + selectedBufferMinutes)))} ({selectedBufferMinutes} minutes before and after).</p></div>}
            {form.date && selectedBusyTimes.length > 0 && <div className="rounded-2xl border border-red-200 bg-red-50 p-5"><p className="text-base font-bold text-red-900">Unavailable, including setup and cleanup</p><ul className="mt-2 space-y-1">{selectedBusyTimes.map((range) => <li key={`${range.start}-${range.end}`} className="text-base font-bold text-red-800">{displayTime(range.start)} – {displayTime(range.end)}</li>)}</ul></div>}
            {form.date === today && !availableStartTimes.length && !availabilityLoading && !availabilityError && <FieldError>No same-day times remain. Reservations need one hour for setup and must start before the facility closes. Choose another date or facility.</FieldError>}
            {form.date && form.date !== today && !availableStartTimes.length && !availabilityLoading && !availabilityError && <FieldError>No time choices are available within this facility’s open hours on this date.</FieldError>}
          </section>
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
            <h3 className="text-lg font-bold text-slate-900">Pay the reservation down payment</h3>
            <p className="mt-2 text-base leading-7 text-slate-600">Send <strong className="text-slate-900">₱{Number(reservationDepositAmount || 500).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</strong> using the QR code, then attach the transaction screenshot. Your request will be sent to the administrator with the proof.</p>
            <div className="mt-5 grid gap-5 xl:grid-cols-[16rem_minmax(0,1fr)] xl:items-start">
              {paymentQRCode?.imagePath ? <div className="qr-code-canvas flex aspect-square w-full max-w-64 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"><img src={paymentQRCode.imagePath} alt={`${paymentQRCode.provider} payment QR code`} className="h-full w-full object-contain" /></div> : <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 xl:col-span-2">The payment QR is not configured yet. Please contact the NHAI office.</p>}
              <div className="grid gap-4">
                <label><span className="ui-label text-base">Payment reference <span className="text-red-400">*</span></span><input required maxLength="120" className="ui-input min-h-14 text-base" value={form.paymentReference} onChange={(event) => setForm({ ...form, paymentReference: event.target.value })} /></label>
                <label><span className="ui-label text-base">Transaction screenshot <span className="text-red-400">*</span></span><input required type="file" accept="image/jpeg,image/png,image/webp" className="ui-input min-h-14 text-base" onChange={(event) => setForm({ ...form, proofFile: event.target.files?.[0] || null })} /></label>
                <p className="text-sm leading-6 text-slate-600">JPEG, PNG, or WebP · max 5 MB · Pay to {paymentQRCode?.gcashName || 'the configured account'} ({paymentQRCode?.gcashNumber || 'account details unavailable'})</p>
              </div>
            </div>
          </section>
        </div>
        {submitRequirements.length > 0 && <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="status"><p className="font-bold">Complete these items to submit:</p><ul className="mt-2 list-disc space-y-1 pl-5">{submitRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul></div>}
        {!paymentQRCode?.imagePath && <p className="mt-3 text-sm text-amber-800">A payment QR has not been set by the administrator. If you already paid and have your transaction screenshot, you can still submit it for review.</p>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Keep editing later</Button><Button type="submit" disabled={submitRequirements.length > 0}>Submit reservation</Button></div>
      </form></div>}

      {isAdmin && cancelTarget && <div className="ui-modal-backdrop"><form onSubmit={confirmCancellation} className="ui-modal max-w-lg" role="dialog" aria-modal="true" aria-labelledby="cancel-reservation-title">
        <p className="ui-eyebrow">Reservation review</p><h2 id="cancel-reservation-title" className="mt-1 text-xl font-bold text-slate-100">Cancel this reservation?</h2>
        <p className="mt-2 text-sm leading-5 text-slate-400">The selected reason will be included in the email sent to the requester.</p>
        <label className="mt-5 block"><span className="ui-label">Cancellation reason <span className="text-red-400">*</span></span><select required className="ui-input" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)}><option value="">Select a reason</option>{CANCELLATION_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select></label>
        {cancelReason === 'Other administrative reason' && <label className="mt-4 block"><span className="ui-label">Details <span className="text-red-400">*</span></span><input required maxLength="180" className="ui-input" value={cancelDetails} onChange={(event) => setCancelDetails(event.target.value)} /></label>}
        <div className="mt-6 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setCancelTarget(null)}>Keep reservation</Button><Button variant="danger" disabled={busyId === `cancelled-${cancelTarget}`}>Cancel and email requester</Button></div>
      </form></div>}

      {isAdmin && declineTarget && <div className="ui-modal-backdrop"><form onSubmit={confirmDecline} className="ui-modal max-h-[92vh] max-w-5xl overflow-y-auto p-6 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="decline-reservation-title">
        <div><p className="ui-eyebrow">Refund before declining</p><h2 id="decline-reservation-title" className="mt-1 text-2xl font-bold text-slate-100">Decline and refund this request?</h2>
        <p className="mt-2 max-w-4xl text-base leading-7 text-slate-500">Send the full down payment of <strong className="text-slate-900">₱{Number(reservations.find((item) => item.id === declineTarget)?.depositAmount || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</strong> to the guest using your payment service first. Enter the refund reference and upload its screenshot. NovaLink records the refund and emails the guest; it does not transfer money.</p></div>
        <div className="mt-7 grid gap-7 lg:grid-cols-2">
          <section className="space-y-5">
            <label className="block"><span className="ui-label text-base">Decline reason <span className="text-red-400">*</span></span><select required className="ui-input min-h-14 text-base" value={declineReason} onChange={(event) => setDeclineReason(event.target.value)}><option value="">Select a reason</option>{CANCELLATION_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select></label>
            {declineReason === 'Other administrative reason' && <label className="block"><span className="ui-label text-base">Details <span className="text-red-400">*</span></span><input required maxLength="180" className="ui-input min-h-14 text-base" value={declineDetails} onChange={(event) => setDeclineDetails(event.target.value)} /></label>}
            <label className="block"><span className="ui-label text-base">Refund transaction reference <span className="text-red-400">*</span></span><input required maxLength="120" className="ui-input min-h-14 text-base" value={refundReference} onChange={(event) => setRefundReference(event.target.value)} /></label>
          </section>
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
            <label className="block"><span className="ui-label text-base">Refund screenshot (JPEG, PNG, or WebP; max 5 MB) <span className="text-red-400">*</span></span><input required type="file" accept="image/jpeg,image/png,image/webp" className="ui-input min-h-14 text-base" onChange={(event) => setRefundProof(event.target.files?.[0] || null)} /></label>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-base leading-7 text-slate-700"><input required type="checkbox" checked={refundConfirmed} onChange={(event) => setRefundConfirmed(event.target.checked)} className="mt-1" /><span>I confirm I have sent the full down payment back to the guest.</span></label>
          </section>
        </div>
        <div className="mt-7 flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={() => setDeclineTarget(null)}>Keep request pending</Button><Button variant="danger" disabled={busyId === `rejected-${declineTarget}` || !refundConfirmed || !refundReference.trim() || !refundProof}>Record refund and decline</Button></div>
      </form></div>}

      {isAdmin && showQrSettings && <div className="ui-modal-backdrop"><form onSubmit={handleQrSave} className="ui-modal max-h-[92vh] max-w-5xl overflow-y-auto p-6 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="facility-qr-title">
        <div className="flex items-start justify-between gap-4"><div><p className="ui-eyebrow">Shared payment settings</p><h2 id="facility-qr-title" className="mt-1 text-2xl font-bold text-slate-100">Facility reservation QR code</h2><p className="mt-2 text-base leading-7 text-slate-500">Saving here updates the QR and deposit details for both guest and resident reservation forms.</p></div><button type="button" onClick={() => setShowQrSettings(false)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Close payment QR settings"><X className="h-5 w-5" /></button></div>
        <div className="mt-7 grid gap-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
          <div className="grid content-start gap-5 sm:grid-cols-2">
            <label><span className="ui-label text-base">Payment provider <span className="text-red-500">*</span></span><input required maxLength="80" className="ui-input min-h-14 text-base" value={qrForm.provider} onChange={(event) => setQrForm({ ...qrForm, provider: event.target.value })} /></label>
            <label><span className="ui-label text-base">Account name <span className="text-red-500">*</span></span><input required maxLength="120" className="ui-input min-h-14 text-base" value={qrForm.accountName} onChange={(event) => setQrForm({ ...qrForm, accountName: event.target.value })} /></label>
            <label><span className="ui-label text-base">Account number <span className="text-red-500">*</span></span><input required maxLength="80" className="ui-input min-h-14 text-base" value={qrForm.accountNumber} onChange={(event) => setQrForm({ ...qrForm, accountNumber: event.target.value })} /></label>
            <label><span className="ui-label text-base">Reservation down payment (PHP) <span className="text-red-500">*</span></span><input required type="number" min="0.01" max="1000000" step="0.01" className="ui-input min-h-14 text-base" value={qrForm.reservationDepositAmount} onChange={(event) => setQrForm({ ...qrForm, reservationDepositAmount: event.target.value })} /></label>
            <label className="sm:col-span-2"><span className="ui-label text-base">Upload a QR image (optional)</span><input type="file" accept="image/jpeg,image/png,image/webp" className="ui-input min-h-14 text-base" onChange={(event) => { const image = event.target.files?.[0] || null; setQrForm({ ...qrForm, image, imagePreview: image ? URL.createObjectURL(image) : '' }); }} /><span className="mt-2 block text-sm leading-6 text-slate-500">JPEG, PNG, or WebP. The QR will be fitted inside the fixed square without stretching.</span></label>
          </div>
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center"><div className="qr-code-canvas flex h-56 w-56 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">{qrForm.imagePreview || paymentQRCode?.imagePath ? <img src={qrForm.imagePreview || paymentQRCode.imagePath} alt="Payment QR preview" className="h-full w-full object-contain" /> : <span className="px-4 text-base text-slate-500">Add a QR image to preview it here</span>}</div><p className="mt-4 max-w-sm text-sm leading-6 text-slate-600">The QR area stays a fixed square on guest and resident booking screens. The image scales within it.</p></div>
        </div>
        <div className="mt-7 flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={() => setShowQrSettings(false)}>Cancel</Button><Button type="submit" disabled={busyId === 'save-qr'}>{busyId === 'save-qr' ? 'Saving…' : 'Save QR settings'}</Button></div>
      </form></div>}

      {isAdmin && facilityForm && <div className="ui-modal-backdrop"><form onSubmit={handleFacilitySave} className="ui-modal max-h-[92vh] max-w-6xl overflow-y-auto p-6 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="facility-form-title">
        <div className="flex items-start justify-between gap-4"><div><p className="ui-eyebrow">Facility settings</p><h2 id="facility-form-title" className="mt-1 text-2xl font-bold text-slate-100">{facilityForm.id ? 'Edit facility' : 'Add facility'}</h2><p className="mt-1 text-base text-slate-500">Manage booking hours, setup time, and the facility preview.</p></div><button type="button" onClick={() => setFacilityForm(null)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-800 hover:text-white" aria-label="Close facility form"><X className="h-5 w-5" /></button></div>
        <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
          <section className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2"><span className="ui-label text-base">Facility name <span className="text-red-400">*</span></span><input required className="ui-input min-h-14 text-base" value={facilityForm.name} onChange={(event) => setFacilityForm({ ...facilityForm, name: event.target.value })} /></label>
              <label><span className="ui-label text-base">Capacity <span className="text-red-400">*</span></span><input type="number" required min="1" className="ui-input min-h-14 text-base" value={facilityForm.capacity} onChange={(event) => setFacilityForm({ ...facilityForm, capacity: event.target.value })} /></label>
              <label><span className="ui-label text-base">Rate label <span className="text-red-400">*</span></span><input required className="ui-input min-h-14 text-base" value={facilityForm.rate} onChange={(event) => setFacilityForm({ ...facilityForm, rate: event.target.value })} /></label>
              <label><span className="ui-label text-base">Opening time</span><input type="time" required step="1800" className="ui-input min-h-14 text-base" value={facilityForm.openTime} onChange={(event) => setFacilityForm({ ...facilityForm, openTime: event.target.value })} /></label>
              <label><span className="ui-label text-base">Closing time</span><input type="time" required step="1800" className="ui-input min-h-14 text-base" value={facilityForm.closeTime} onChange={(event) => setFacilityForm({ ...facilityForm, closeTime: event.target.value })} /></label>
              <label className="sm:col-span-2"><span className="ui-label text-base">Setup and cleanup buffer (minutes)</span><input type="number" required min="0" max="240" step="15" className="ui-input min-h-14 text-base" value={facilityForm.reservationBufferMinutes} onChange={(event) => setFacilityForm({ ...facilityForm, reservationBufferMinutes: event.target.value })} /><span className="mt-2 block text-sm leading-6 text-slate-500">This time is blocked both before and after each reservation. Set 0 for no extra time; maximum 240 minutes each side.</span></label>
              <label className="sm:col-span-2"><span className="ui-label text-base">Description</span><textarea rows="4" className="ui-input resize-y text-base leading-7" value={facilityForm.description} onChange={(event) => setFacilityForm({ ...facilityForm, description: event.target.value })} /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2"><label className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-base font-semibold text-slate-700"><input type="checkbox" checked={facilityForm.guestBookable} onChange={(event) => setFacilityForm({ ...facilityForm, guestBookable: event.target.checked })} /> Guest bookable</label><label className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-base font-semibold text-slate-700"><input type="checkbox" checked={facilityForm.isActive} onChange={(event) => setFacilityForm({ ...facilityForm, isActive: event.target.checked })} /> Active</label></div>
            <HelpText>Deactivating a facility hides it from new requests but preserves its reservation history.</HelpText>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
            <label className="ui-label text-base" htmlFor="facility-image">Facility image</label><input id="facility-image" type="file" accept="image/jpeg,image/png,image/webp" className="ui-input min-h-14 text-base" onChange={(event) => { const file = event.target.files?.[0] || null; setFacilityForm({ ...facilityForm, imageFile: file, imagePreview: file ? URL.createObjectURL(file) : facilityForm.imagePreview }); }} /><p className="mt-2 text-sm text-slate-500">JPEG, PNG, or WebP · up to 5 MB.</p>
            {facilityForm.imagePreview ? <><img src={facilityForm.imagePreview} alt="Facility image preview" style={{ objectPosition: `center ${facilityForm.imagePositionY}%` }} className="mt-5 h-64 w-full rounded-2xl border border-slate-200 object-cover shadow-sm" /><label className="mt-5 block"><span className="ui-label text-base">Adjust image position</span><input aria-label="Adjust image position" type="range" min="0" max="100" value={facilityForm.imagePositionY} onChange={(event) => setFacilityForm({ ...facilityForm, imagePositionY: Number(event.target.value) })} className="w-full accent-blue-600" /><span className="mt-1 block text-sm leading-6 text-slate-500">Move the crop up or down to preview the facility card.</span></label></> : <div className="mt-5 flex h-64 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white px-6 text-center text-base text-slate-500">Choose a facility image to preview it here.</div>}
          </section>
        </div>
        <div className="mt-7 flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={() => setFacilityForm(null)}>Cancel</Button><Button type="submit">Save facility</Button></div>
      </form></div>}
    </div>
  );
};

const ReservationCard = ({ reservation, facilities, isAdmin, busyId, setStatus }) => {
  const facility = facilities.find((item) => item.id === reservation.facilityId);
  const unavailableRange = reservationUnavailableRange(reservation, Number(facility?.reservationBufferMinutes ?? 60));
  return <article className="border-b border-slate-800 py-3">
    <div className="flex items-start justify-between gap-2"><div><p className="text-xs font-bold text-slate-200">{facility?.name || 'Facility'}</p><p className="mt-1 font-mono text-[10px] text-slate-500">{reference(reservation.id)}</p></div>{statusBadge(reservation.status)}</div>
    <p className="mt-2 text-xs text-slate-400">Reservation: {reservation.timeSlot} · {reservation.requesterName}</p>{unavailableRange && <p className="mt-1 text-xs font-semibold text-slate-500">Unavailable with setup / cleanup: {unavailableRange}</p>}<p className="mt-1 text-xs text-slate-500">{reservation.purpose}</p>
    {isAdmin && reservation.proofImage && <a className="mt-2 inline-block text-xs font-semibold text-blue-400 underline" href={reservation.proofImage} target="_blank" rel="noreferrer">View deposit proof · ₱{Number(reservation.depositAmount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</a>}
    {isAdmin && reservation.status === 'rejected' && reservation.refundReference && <div className="mt-2 text-xs text-emerald-300">Refund sent · {reservation.refundReference}{reservation.refundProofImage && <> · <a className="underline" href={reservation.refundProofImage} target="_blank" rel="noreferrer">View proof</a></>}</div>}
    {isAdmin && reservation.status === 'pending' && <div className="mt-3 flex gap-2"><Button disabled={busyId === `approved-${reservation.id}`} onClick={() => setStatus(reservation.id, 'approved')} className="px-2"><CheckCircle className="h-4 w-4" /> Approve</Button><Button variant="danger" disabled={busyId === `rejected-${reservation.id}`} onClick={() => setStatus(reservation.id, 'rejected')} className="px-2"><XCircle className="h-4 w-4" /> Decline & refund</Button></div>}
    {isAdmin && reservation.status === 'approved' && <Button variant="danger" disabled={busyId === `cancelled-${reservation.id}`} onClick={() => setStatus(reservation.id, 'cancelled')} className="mt-3 px-2"><XCircle className="h-4 w-4" /> Cancel reservation</Button>}
  </article>;
};

const ReservationTable = ({ reservations, facilities, isAdmin, busyId, setStatus }) => <div className="overflow-x-auto"><table data-responsive-table="true" className="w-full min-w-[980px] text-xs"><thead><tr className="border-b border-slate-800 text-left text-[10px] uppercase tracking-wider text-slate-500"><th className="px-5 py-3">Reference / requester</th><th className="px-5 py-3">Facility</th><th className="px-5 py-3">Schedule</th><th className="px-5 py-3">Purpose</th><th className="px-5 py-3">Deposit proof</th><th className="px-5 py-3">Status</th>{isAdmin && <th className="px-5 py-3">Actions</th>}</tr></thead><tbody className="divide-y divide-slate-800">{reservations.map((reservation) => <tr key={reservation.id} className="hover:bg-slate-800/50"><td data-label="Requester" className="px-5 py-3"><div className="font-bold text-slate-200">{reservation.requesterName}</div><div className="mt-1 font-mono text-[10px] text-slate-500">{reference(reservation.id)}</div></td><td data-label="Facility" className="px-5 py-3 text-slate-400">{facilities.find((facility) => facility.id === reservation.facilityId)?.name}</td><td data-label="Schedule" className="px-5 py-3 text-slate-400">{formatDate(reservation.date)}<div className="mt-1 font-semibold text-slate-600">Reservation: {reservation.timeSlot}</div>{reservationUnavailableRange(reservation, Number(facilities.find((facility) => facility.id === reservation.facilityId)?.reservationBufferMinutes ?? 60)) && <div className="mt-1 text-[10px] text-slate-500">Unavailable with setup / cleanup: {reservationUnavailableRange(reservation, Number(facilities.find((facility) => facility.id === reservation.facilityId)?.reservationBufferMinutes ?? 60))}</div>}</td><td data-label="Purpose" className="px-5 py-3 text-slate-400">{reservation.purpose}</td><td data-label="Deposit proof" className="px-5 py-3 text-slate-400">{reservation.paymentReference && <p>{reservation.paymentReference}</p>}{reservation.depositAmount > 0 && <p>₱{Number(reservation.depositAmount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</p>}{reservation.proofImage && <a href={reservation.proofImage} target="_blank" rel="noreferrer" className="mt-1 inline-block font-semibold text-blue-400 underline">View screenshot</a>}</td><td data-label="Status" className="px-5 py-3">{statusBadge(reservation.status)}{reservation.cancellationReason && <p className="mt-1 max-w-48 text-[10px] text-red-300">{reservation.cancellationReason}</p>}{reservation.refundReference && <p className="mt-1 text-[10px] text-emerald-300">Refund sent · {reservation.refundReference}</p>}{isAdmin && reservation.refundProofImage && <a href={reservation.refundProofImage} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] font-semibold text-blue-400 underline">View refund proof</a>}</td>{isAdmin && <td data-label="Actions" className="px-5 py-3">{reservation.status === 'pending' && <div className="flex justify-end gap-2 md:justify-start"><Button disabled={busyId === `approved-${reservation.id}`} onClick={() => setStatus(reservation.id, 'approved')} className="px-3"><CheckCircle className="h-4 w-4" /> Approve</Button><Button variant="danger" disabled={busyId === `rejected-${reservation.id}`} onClick={() => setStatus(reservation.id, 'rejected')} className="px-3"><XCircle className="h-4 w-4" /> Decline & refund</Button></div>}{reservation.status === 'approved' && <Button variant="danger" disabled={busyId === `cancelled-${reservation.id}`} onClick={() => setStatus(reservation.id, 'cancelled')} className="px-3"><XCircle className="h-4 w-4" /> Cancel</Button>}</td>}</tr>)}{reservations.length === 0 && <tr><td colSpan={isAdmin ? 7 : 6}><EmptyState icon={CalendarDays} title="No reservations found" description="Change the facility filter or submit a new request." /></td></tr>}</tbody></table></div>;
