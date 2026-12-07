
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Mail,
  CheckCircle,
  UserRound,
  CalendarCheck,
  ArrowRight,
  ArrowLeft,
  Lock,
  Building2,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Clock3,
  MapPin,
  ArrowUpRight,
} from 'lucide-react';
import { apiFetchFacilityAvailability, apiSendOtp, apiVerifyOtp } from '../services/api';
import { SiteFooter } from '../components/SiteFooter';
import { TimeEntry } from '../components/TimeEntry';

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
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
  if (minutes === null) return value;
  const date = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60);
  return date.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
};
const conflictsWithBusyTime = (start, end, blocked, bufferMinutes = 60) => blocked.some((range) => (
  start - bufferMinutes < timeToMinutes(range.end) && end + bufferMinutes > timeToMinutes(range.start)
));
const timeChoices = Array.from({ length: 48 }, (_, index) => minutesToTime(index * 30));

const toDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const manilaDateKey = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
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

const formatDate = (dateString) => {
  if (!dateString) return 'Choose a date';
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
};

const getFacilityImage = (facility) =>
  facility?.imageUrl ||
  facility?.image_url ||
  facility?.image ||
  facility?.photoUrl ||
  facility?.photo ||
  '';

export const GuestModeView = () => {
  const { facilities, addReservation, showToast, setIsGuestMode, paymentQRCode, reservationDepositAmount } = useApp();

  const [step, setStep] = useState(1);
  const [guestInfo, setGuestInfo] = useState({
    fullName: '',
    email: '',
    contactNumber: '',
  });
  const [otp, setOtp] = useState('');
  const [form, setForm] = useState({
    facilityId: 'f1',
    date: '',
    startTime: '',
    endTime: '',
    purpose: '',
    paymentReference: '',
    proofFile: null,
  });
  const [submitted, setSubmitted] = useState(false);
  const [submittingReservation, setSubmittingReservation] = useState(false);
  const [reservationSubmitError, setReservationSubmitError] = useState('');
  const [timeAdjustmentMessage, setTimeAdjustmentMessage] = useState('');
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [availability, setAvailability] = useState({});
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const guestFacilities = useMemo(
    () => (facilities || []).filter(
      (facility) => facility.isActive && facility.guestBookable
    ),
    [facilities]
  );

  const selectedFacility = guestFacilities.find(
    (facility) => String(facility.id) === String(form.facilityId)
  );

  const todayKey = manilaDateKey();
  const availabilityMonth = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}`;
  const busyTimes = availability?.[String(form.facilityId)]?.[form.date] || [];
  const openingMinutes = timeToMinutes(selectedFacility?.openTime || '08:00');
  const closingMinutes = timeToMinutes(selectedFacility?.closeTime || '21:00');
  const bufferMinutes = Number(selectedFacility?.reservationBufferMinutes ?? 60);

  useEffect(() => {
    let active = true;
    setAvailabilityLoading(true);
    setAvailabilityError(false);
    apiFetchFacilityAvailability(availabilityMonth)
      .then((next) => { if (active) setAvailability(next); })
      .catch((error) => {
        if (active) {
          setAvailabilityError(true);
          showToast(error.message || 'Facility availability could not be loaded.', 'warning');
        }
      })
      .finally(() => { if (active) setAvailabilityLoading(false); });
    return () => { active = false; };
  }, [availabilityMonth, showToast]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const earliestStartTime = (dateKey) => {
    let minutes = openingMinutes;
    if (dateKey === todayKey) {
      // Leave one extra minute so a request cannot reach the server after its setup window has begun.
      const currentMinutes = manilaCurrentMinutes(new Date(clockTick)) + bufferMinutes + 1;
      minutes = Math.max(minutes, Math.ceil(currentMinutes / 30) * 30);
    }
    return minutesToTime(minutes);
  };

  const isDayAvailable = (dateKey) => {
    if (dateKey < todayKey || availabilityLoading || availabilityError) return false;
    const blocked = availability?.[String(form.facilityId)]?.[dateKey] || [];
    const earliest = timeToMinutes(earliestStartTime(dateKey));
    for (let start = earliest; start + 30 <= closingMinutes; start += 30) {
      if (!conflictsWithBusyTime(start, start + 30, blocked, bufferMinutes)) return true;
    }
    return false;
  };

  const availableStartTimes = timeChoices.filter((value) => {
    const minutes = timeToMinutes(value);
    return minutes + 30 <= closingMinutes && minutes >= timeToMinutes(form.date ? earliestStartTime(form.date) : minutesToTime(openingMinutes))
      && !conflictsWithBusyTime(minutes, minutes + 30, busyTimes, bufferMinutes);
  });
  const endChoicesFor = (startTime) => timeChoices.filter((value) => {
    const end = timeToMinutes(value);
    const start = timeToMinutes(startTime);
    return start !== null && end > start && end <= closingMinutes && !conflictsWithBusyTime(start, end, busyTimes, bufferMinutes);
  });
  const availableEndTimes = endChoicesFor(form.startTime);
  const availableStartTimesKey = availableStartTimes.join('|');
  const busyTimesKey = busyTimes.map((range) => `${range.start}-${range.end}`).join('|');
  const selectedTimeUnavailable = (() => {
    const start = timeToMinutes(form.startTime);
    const end = timeToMinutes(form.endTime);
    if (start !== null && (!form.date || !availableStartTimes.includes(form.startTime))) return true;
    if (start === null || end === null) return false;
    if (end <= start || start < openingMinutes || end > closingMinutes || !availableEndTimes.includes(form.endTime)) return true;
    if (form.date === todayKey && start < timeToMinutes(earliestStartTime(form.date))) return true;
    return conflictsWithBusyTime(start, end, busyTimes, bufferMinutes);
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
  }, [form.date, form.facilityId, form.startTime, form.endTime, availabilityLoading, availabilityError, availableStartTimesKey, busyTimesKey, bufferMinutes, closingMinutes]);
  const reservationRequirements = [];
  if (!form.facilityId) reservationRequirements.push('Choose a facility.');
  if (!form.date) reservationRequirements.push('Choose an available date.');
  else if (availabilityLoading) reservationRequirements.push('Wait while availability is checked.');
  else if (availabilityError) reservationRequirements.push('Availability could not be loaded. Refresh the page and try again.');
  else if (!isDayAvailable(form.date)) reservationRequirements.push('No booking time is available on that date. Choose another date.');
  if (form.date && availableStartTimes.length === 0 && !availabilityLoading && !availabilityError) {
    if (!reservationRequirements.includes('No booking time is available on that date. Choose another date.')) {
      reservationRequirements.push('No start times remain for that date. Choose another date.');
    }
  }
  if (!form.startTime) reservationRequirements.push('Select a start time.');
  if (!form.endTime) reservationRequirements.push('Select an end time.');
  if (selectedTimeUnavailable) reservationRequirements.push('That start time has passed or conflicts with an unavailable period. Choose another time.');
  if (!form.purpose.trim()) reservationRequirements.push('Enter the purpose of your reservation.');
  if (!form.paymentReference.trim()) reservationRequirements.push('Enter the payment reference.');
  if (!form.proofFile) reservationRequirements.push('Upload a screenshot of the down-payment transaction.');
  if (!paymentQRCode?.imagePath) reservationRequirements.push('The administrator has not configured the payment QR yet.');

  useEffect(() => {
    if (
      guestFacilities.length > 0 &&
      !guestFacilities.some(
        (facility) => String(facility.id) === String(form.facilityId)
      )
    ) {
      setForm((previous) => ({
        ...previous,
        facilityId: guestFacilities[0].id,
      }));
    }
  }, [guestFacilities, form.facilityId]);

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];

    for (let index = 0; index < firstDay; index += 1) {
      cells.push(null);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(new Date(year, month, day));
    }

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    return cells;
  }, [calendarMonth]);

  const changeMonth = (direction) => {
    setCalendarMonth((current) =>
      new Date(current.getFullYear(), current.getMonth() + direction, 1)
    );
  };

  const selectDate = (date) => {
    const dateKey = toDateKey(date);
    setTimeAdjustmentMessage('');
    setForm((previous) => ({
      ...previous,
      date: dateKey,
      startTime: '',
      endTime: '',
    }));
  };

  const handleSendOtp = async (event) => {
    event.preventDefault();

    try {
      await apiSendOtp(
        guestInfo.email,
        guestInfo.fullName || 'Guest',
        'guest',
        guestInfo.contactNumber
      );

      showToast(
        'Verification code sent to your email address.',
        'info'
      );
      setStep(2);
    } catch (error) {
      showToast(
        error.message || 'Verification code could not be sent.',
        'warning'
      );
    }
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();

    try {
      await apiVerifyOtp(guestInfo.email, otp, 'guest');
      setStep(3);
    } catch (error) {
      showToast(
        error.message || 'Invalid verification code.',
        'warning'
      );
    }
  };

  const handleSubmitReservation = async (event) => {
    event.preventDefault();
    setReservationSubmitError('');
    if (reservationRequirements.length > 0 || submittingReservation) return;
    setSubmittingReservation(true);
    try {
      const result = await addReservation({
        facilityId: form.facilityId,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        purpose: form.purpose,
        depositAmount: reservationDepositAmount,
        paymentReference: form.paymentReference,
        proofFile: form.proofFile,
      });

      if (result?.success) {
        setSubmitted(true);
      } else if (/unavailable|no longer available|conflict/i.test(result?.message || '')) {
        setReservationSubmitError('That time was taken before submission. Refreshing availability; review the adjusted time and submit again.');
        setTimeAdjustmentMessage('That slot was just taken. Finding the next available time…');
        setAvailabilityLoading(true);
        try {
          setAvailability(await apiFetchFacilityAvailability(availabilityMonth));
          setAvailabilityError(false);
        } catch {
          setAvailabilityError(true);
          setTimeAdjustmentMessage('Availability could not be refreshed. Please select another date or reload the page.');
        } finally {
          setAvailabilityLoading(false);
        }
      } else {
        setReservationSubmitError(result?.message || 'The request was not submitted. Check the information and try again.');
      }
    } finally {
      setSubmittingReservation(false);
    }
  };

  const handleReset = () => {
    setSubmitted(false);
    setStep(1);
    setOtp('');

    setGuestInfo({
      fullName: '',
      email: '',
      contactNumber: '',
    });

    setForm({
      facilityId: guestFacilities[0]?.id || 'f1',
      date: '',
      startTime: '',
      endTime: '',
      purpose: '',
      paymentReference: '',
      proofFile: null,
    });

    const today = new Date();
    setCalendarMonth(
      new Date(today.getFullYear(), today.getMonth(), 1)
    );
  };

  const inputClass =
  'w-full min-h-14 rounded-xl border border-slate-300 bg-white px-4 py-4 text-lg !text-slate-900 placeholder:!text-slate-500 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-600/15';
  const labelClass =
    'mb-2 block text-base font-semibold text-slate-800';

  const steps = [
    { number: 1, title: 'Your details', shortTitle: 'Details', description: 'Name and contact information', icon: UserRound },
    { number: 2, title: 'Verify email', shortTitle: 'Verify', description: 'Enter the code we send', icon: Mail },
    { number: 3, title: 'Explore & reserve', shortTitle: 'Reserve & pay', description: 'Choose a place and submit proof', icon: CalendarCheck },
  ];

  return (
    <div className="guest-portal flex min-h-screen w-full flex-col bg-slate-50 text-slate-900">
      <header className="guest-topbar sticky top-0 z-30 border-b border-blue-200 bg-white shadow-sm">
        <div className="mx-auto flex min-h-[76px] w-full max-w-7xl items-center gap-4 px-4 py-3 sm:px-8 lg:px-10">
          <img src="/NHAI_Insignia.png" alt="NHAI insignia" className="h-12 w-12 shrink-0 rounded-full bg-white object-contain p-0.5 sm:h-14 sm:w-14" />
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold leading-tight text-slate-900 sm:text-xl">NovaLink Portal</p>
            <p className="mt-1 text-base font-medium text-slate-600">Guest reservations</p>
          </div>
          <button type="button" onClick={() => setIsGuestMode(false)} className="ml-auto inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl border border-blue-300 bg-blue-50 px-4 py-3 text-base font-bold text-blue-900 transition hover:bg-blue-100 sm:px-5">
            <ArrowLeft size={18} />
            <span className="hidden sm:inline">Back to Login</span>
            <span className="sm:hidden">Login</span>
          </button>
        </div>
        <div className="h-1.5 bg-blue-700" />
      </header>

      <main id="guest-main" tabIndex="-1" className="w-full flex-1 bg-slate-50 px-4 py-7 focus:outline-none sm:px-8 sm:py-10 lg:px-10">
        <div className="mx-auto w-full max-w-5xl space-y-7">

          <header className="pb-3">
            <p className="text-base font-bold uppercase tracking-[0.14em] text-blue-800" aria-live="polite">
              {submitted ? 'Request sent' : `Step 0${step} of 03`}
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              {submitted ? 'Reservation submitted' : step === 1 ? 'Your details' : step === 2 ? 'Verify your email' : 'Choose your space'}
            </h2>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-slate-700 sm:text-lg">
              {submitted
                ? 'Your request is with the NHAI administrator for review.'
                : step === 1
                  ? 'Enter your contact information to begin. No account is needed.'
                  : step === 2
                    ? 'Enter the six-digit code sent to your email address.'
                    : 'Select a facility, date, and time, then pay the down payment and attach its screenshot.'}
            </p>
          </header>

          {!submitted && (
            <nav aria-label="Reservation steps">
              <ol className="grid grid-cols-3">
                {steps.map((item) => {
                  const active = step === item.number;
                  const complete = step > item.number;
                  const Icon = item.icon;
                  return (
                    <li key={item.number} aria-current={active ? 'step' : undefined} className="flex min-w-0 items-center justify-center gap-2 px-2 py-3 sm:gap-3 sm:px-4">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${active || complete ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        {complete ? <CheckCircle size={17} /> : <Icon size={17} />}
                      </span>
                      <span className={`truncate text-sm font-bold sm:text-base ${active ? 'text-blue-900' : 'text-slate-700'}`}>
                        {item.shortTitle}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}

          {!submitted && (
            <>
              {/* STEP 1 */}
              {step === 1 && (
                <div className="mx-auto w-full max-w-3xl">

                  <section className="p-2 sm:p-4">
                    <form onSubmit={handleSendOtp} className="space-y-5">

                      <div>
                        <label className={labelClass} htmlFor="guest-full-name">Full name</label>
                        <input
                          id="guest-full-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={guestInfo.fullName}
                          onChange={(event) =>
                            setGuestInfo({
                              ...guestInfo,
                              fullName: event.target.value,
                            })
                          }
                          placeholder="Enter your full name"
                          className={`${inputClass} !text-black`}
                        />
                      </div>

                      <div>
                        <label className={labelClass} htmlFor="guest-email">Email address</label>
                        <input
                          id="guest-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={guestInfo.email}
                          onChange={(event) =>
                            setGuestInfo({
                              ...guestInfo,
                              email: event.target.value,
                            })
                          }
                          placeholder="you@example.com"
                          className={`${inputClass} !text-black`}
                        />
                      </div>

                      <div>
                        <label className={labelClass} htmlFor="guest-contact-number">Contact number</label>
                        <input
                          id="guest-contact-number"
                          type="tel"
                          required
                          autoComplete="tel"
                          value={guestInfo.contactNumber}
                          onChange={(event) =>
                            setGuestInfo({
                              ...guestInfo,
                              contactNumber: event.target.value,
                            })
                          }
                          placeholder="09XXXXXXXXX"
                          className={`${inputClass} !text-black`}
                        />
                      </div>

                      <button
                        type="submit"
                        className="flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-blue-700 px-5 py-4 text-lg font-bold text-white shadow-md transition hover:bg-blue-800"
                      >
                        Continue to email verification
                        <ArrowRight size={16} />
                      </button>
                    </form>
                  </section>

                </div>
              )}

              {/* STEP 2: OTP */}
              {step === 2 && (
                <section className="mx-auto w-full max-w-2xl p-2 sm:p-4">

                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                    <Mail size={22} />
                  </div>

                  <div className="mt-4 text-center">
                    <h2 className="text-2xl font-bold text-slate-950">
                      Check your inbox
                    </h2>

                    <p className="mx-auto mt-3 max-w-lg text-base leading-relaxed text-slate-700">
                      We sent a six-digit verification code to
                      <span className="font-semibold text-slate-900">
                        {' '}{guestInfo.email}
                      </span>.
                      Enter it below to continue.
                    </p>
                  </div>

                  <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
                    <div>
                      <label className={labelClass} htmlFor="guest-verification-code">
                        Verification code
                      </label>

                      <input
                        id="guest-verification-code"
                        type="text"
                        required
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        minLength={6}
                        maxLength={6}
                        autoComplete="one-time-code"
                        value={otp}
                        onChange={(event) =>
                          setOtp(
                            event.target.value.replace(/\D/g, '').slice(0, 6)
                          )
                        }
                        placeholder="000000"
                        className={`${inputClass} !text-black py-4 text-center text-2xl font-bold tracking-[0.55em]`}
                      />
                    </div>

                    <button
                      type="submit"
                      className="flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-blue-700 px-5 py-4 text-lg font-bold text-white transition hover:bg-blue-800"
                    >
                      Verify and continue
                      <ArrowRight size={16} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOtp('');
                        setStep(1);
                      }}
                      className="flex min-h-12 w-full items-center justify-center gap-2 py-3 text-base font-semibold text-slate-700 transition hover:text-blue-800"
                    >
                      <ArrowLeft size={14} />
                      Back to your details
                    </button>
                  </form>

                  <div className="mt-5 flex items-center justify-center gap-2 border-t border-slate-200 pt-4 text-base text-slate-500">
                    <Lock size={12} />
                    Your email verification is handled securely.
                  </div>
                </section>
              )}

              {/* STEP 3: EXPLORE AND RESERVE */}
              {step === 3 && (
                <form onSubmit={handleSubmitReservation} className="space-y-4">

                  {guestFacilities.length === 0 ? (
                    <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-base text-blue-900">
                      <Building2 size={22} className="mb-2" />
                      No facilities are currently available for guest reservations.
                    </div>
                  ) : (
                    <>
                      {/* Facility Cards */}
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {guestFacilities.map((facility) => {
                          const active =
                            String(form.facilityId) === String(facility.id);

                          const image = getFacilityImage(facility);

                          return (
                            <button
                              type="button"
                              key={facility.id}
                              aria-pressed={active}
                              onClick={() => {
                                setTimeAdjustmentMessage('');
                                setForm((previous) => ({
                                  ...previous,
                                  facilityId: facility.id,
                                  startTime: '',
                                  endTime: '',
                                }));
                              }}
                              className={`group overflow-hidden rounded-2xl border text-left shadow-sm transition ${
                                active
                                  ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-400/30'
                                  : 'border-slate-200 bg-white hover:border-blue-300'
                              }`}
                            >
                              <div className="relative h-40 overflow-hidden bg-gradient-to-br from-sky-100 via-blue-100 to-indigo-100">

                                {image ? (
                                  <img
                                    src={image}
                                    alt={facility.name}
                                    style={{ objectPosition: `center ${facility.imagePositionY ?? 50}%` }}
                                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                                    onError={(event) => {
                                      event.currentTarget.style.display = 'none';
                                    }}
                                  />
                                ) : (
                                  <div className="flex h-full items-center justify-center">
                                    <Building2 size={38} className="text-blue-300/50" />
                                  </div>
                                )}

                                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 to-transparent" />

                                <span
                                  className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-base font-bold uppercase tracking-wider ${
                                    active
                                      ? 'bg-blue-500 text-white'
                                      : 'border border-white/15 bg-slate-950/60 text-white'
                                  }`}
                                >
                                  {active ? 'Selected' : 'Guest booking'}
                                </span>

                                <span className="absolute bottom-3 left-3 flex items-center gap-1 text-base font-medium text-white">
                                  <MapPin size={11} />
                                  Community facility
                                </span>
                              </div>

                              <div className="p-3.5">
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="text-base font-bold text-slate-900">
                                    {facility.name}
                                  </h3>

                                  <ArrowUpRight
                                    size={15}
                                    className={active ? 'text-blue-600' : 'text-slate-400'}
                                  />
                                </div>

                                <p className="mt-1 text-base text-slate-500">
                                  {facility.description ||
                                    'Community space available for guest reservation.'}
                                </p>

                                <p className="mt-3 text-base font-semibold text-blue-600">
                                  {facility.rate !== undefined &&
                                  facility.rate !== null
                                    ? `Rate: ${facility.rate}`
                                    : 'Rate shown during approval'}
                                </p>
                                <p className="mt-2 text-sm font-semibold text-slate-600">
                                  Open {displayTime(facility.openTime || '08:00')} – close {displayTime(facility.closeTime || '21:00')} · {Number(facility.reservationBufferMinutes ?? 60)} min setup/cleanup
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Calendar and Booking Summary */}
                      <div className="grid items-start gap-4 xl:grid-cols-[1.2fr_0.8fr]">

                        {/* CALENDAR */}
                        <section className="p-1 sm:p-2">

                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                                <CalendarDays size={17} />
                              </span>

                              <div>
                                <h3 className="text-base font-bold text-slate-900">
                                  Select a date
                                </h3>
                                <p className="text-base text-slate-500">
                                  Choose a future date
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => changeMonth(-1)}
                                disabled={
                                  calendarMonth.getFullYear() === new Date().getFullYear() &&
                                  calendarMonth.getMonth() === new Date().getMonth()
                                }
                                className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
                                aria-label="Previous month"
                              >
                                <ChevronLeft size={16} />
                              </button>

                              <span className="min-w-[112px] text-center text-base font-bold text-slate-900">
                                {monthNames[calendarMonth.getMonth()]} {calendarMonth.getFullYear()}
                              </span>

                              <button
                                type="button"
                                onClick={() => changeMonth(1)}
                                className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-blue-50"
                                aria-label="Next month"
                              >
                                <ChevronRight size={16} />
                              </button>
                            </div>
                          </div>

                          <div className="mt-5 grid grid-cols-7 gap-1 text-center">
                            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                              <span
                                key={day}
                                className="py-2 text-base font-bold uppercase text-slate-400"
                              >
                                {day}
                              </span>
                            ))}

                            {calendarCells.map((date, index) => {
                              if (!date) {
                                return (
                                  <span
                                    key={`empty-${index}`}
                                    className="aspect-square"
                                  />
                                );
                              }

                              const dateKey = toDateKey(date);
                              const isPast = dateKey < todayKey;
                              const dayAvailable = isDayAvailable(dateKey);
                              const hasBusyTimes = (availability?.[String(form.facilityId)]?.[dateKey] || []).length > 0;
                              const selected = form.date === dateKey;
                              const isToday = dateKey === todayKey;

                              return (
                                <button
                                  type="button"
                                  key={dateKey}
                                  disabled={isPast || availabilityLoading || availabilityError}
                                  onClick={() => selectDate(date)}
                                  className={`relative aspect-square rounded-xl text-base font-semibold transition ${
                                    selected
                                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-950/20'
                                      : isPast
                                        ? 'cursor-not-allowed text-slate-300'
                                        : !dayAvailable
                                          ? 'cursor-not-allowed bg-red-50 text-red-800'
                                          : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                                  }`}
                                  aria-label={`Select ${formatDate(dateKey)}`}
                                  aria-pressed={selected}
                                  aria-current={isToday ? 'date' : undefined}
                                >
                                  {date.getDate()}

                                  {hasBusyTimes && dayAvailable && !selected && (
                                    <span className="absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-red-600" />
                                  )}

                                  {isToday && !selected && (
                                    <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-blue-500" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-base text-slate-500">
                            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-red-600" /> Unavailable times</span>
                            <span>{availabilityLoading ? 'Checking dates…' : 'Choose an available day'}</span>
                          </div>
                          {availabilityError && <p className="mt-2 text-sm font-semibold text-red-700">Availability could not be loaded. Refresh and try again.</p>}

                          {/* RESERVATION TIME */}
                          <div className="mt-5 border-t border-slate-100 pt-4">

                            <div className="flex items-center gap-2">
                              <Clock3 size={16} className="text-blue-600" />
                              <h3 className="text-base font-bold text-slate-900">
                                Choose a start and end time
                              </h3>
                            </div>

                            <p className="mt-1 text-base text-slate-500">
                              {form.date
                                ? formatDate(form.date)
                                : `Select a date. ${selectedFacility?.name || 'This facility'} is open ${displayTime(selectedFacility?.openTime || '08:00')} to ${displayTime(selectedFacility?.closeTime || '21:00')}.`}
                            </p>
                            {form.date && !isDayAvailable(form.date) && <p className="mt-2 text-base font-bold text-red-700">{form.date === todayKey ? `No same-day times remain. Reservations need ${bufferMinutes} minutes for setup and must start before the facility closes. Choose another date or facility.` : 'No booking time is available on this date.'}</p>}

                            {!form.date ? (
                              <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-base text-slate-400">
                                Select a date to choose your reservation time.
                              </div>
                            ) : (
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <label className="text-base font-semibold text-slate-800">Start time
                                  <TimeEntry options={availableStartTimes} optionLabel={displayTime} ariaLabel="Available start times" placeholder="Choose a start time" className="mt-2" disabled={availabilityLoading || availabilityError || !availableStartTimes.length} value={form.startTime} onChange={(value) => { setTimeAdjustmentMessage(''); setForm((previous) => ({ ...previous, startTime: value, endTime: '' })); }} />
                                </label>
                                <label className="text-base font-semibold text-slate-800">End time
                                  <TimeEntry options={availableEndTimes} optionLabel={displayTime} ariaLabel="Available end times" placeholder="Choose an end time" className="mt-2" disabled={!form.startTime || availabilityLoading || availabilityError || !availableEndTimes.length} value={form.endTime} onChange={(value) => { setTimeAdjustmentMessage(''); setForm((previous) => ({ ...previous, endTime: value })); }} />
                                </label>
                                {!availableStartTimes.length && !availabilityLoading && form.date && <p className="text-base font-semibold text-red-700 sm:col-span-2">No time choices are available for this date.</p>}
                                <p className="text-sm leading-6 text-slate-600 sm:col-span-2">Choose from available 30-minute slots. <strong>{bufferMinutes} minutes</strong> are automatically allotted before and after each booking.</p>
                                {timeAdjustmentMessage && <p className="text-sm font-semibold leading-6 text-amber-800 sm:col-span-2" role="status">{timeAdjustmentMessage}</p>}
                              </div>
                            )}

                            {form.startTime && form.endTime && <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-base leading-7 text-blue-950"><p className="font-bold">Setup and cleanup time is added automatically</p><p className="mt-1">Your reservation stays {displayTime(form.startTime)}–{displayTime(form.endTime)}. The facility is unavailable from {displayTime(minutesToTime(Math.max(0, timeToMinutes(form.startTime) - bufferMinutes)))} to {displayTime(minutesToTime(Math.min(1440, timeToMinutes(form.endTime) + bufferMinutes)))} ({bufferMinutes} minutes before and after).</p></div>}
                            {form.date && busyTimes.length > 0 && <div className="mt-4 border-t border-slate-100 pt-3"><p className="text-sm font-semibold text-slate-700">Unavailable, including setup and cleanup</p><ul className="mt-2 space-y-1">{busyTimes.map((range) => <li key={`${range.start}-${range.end}`} className="text-base font-bold text-red-700">{displayTime(range.start)} – {displayTime(range.end)}</li>)}</ul></div>}
                            {selectedTimeUnavailable && <p className="mt-3 text-base font-bold text-red-700">That start time has passed or overlaps an unavailable period. Choose another time.</p>}

                            <p className="mt-3 text-base leading-relaxed text-slate-500">
                              Choose a start and end time from the available times.
                            </p>
                          </div>
                        </section>

                        {/* BOOKING SUMMARY */}
                        <aside className="space-y-3">

                          <section className="p-1 sm:p-2">

                            <div className="flex items-center gap-2">
                              <CalendarCheck size={17} className="text-blue-600" />
                              <h3 className="text-base font-bold text-slate-900">
                                Your request
                              </h3>
                            </div>

                            <div className="mt-4 space-y-3">
                              <div>
                                <p className="text-base font-bold uppercase tracking-wider text-slate-400">
                                  Facility
                                </p>
                                <p className="mt-1 text-base font-semibold text-slate-900">
                                  {selectedFacility?.name || 'Select a facility'}
                                </p>
                              </div>

                              <div className="border-t border-slate-100 pt-3">
                                <p className="text-base font-bold uppercase tracking-wider text-slate-400">
                                  Date
                                </p>
                                <p className="mt-1 text-base font-medium text-slate-700">
                                  {form.date
                                    ? formatDate(form.date)
                                    : 'Not selected'}
                                </p>
                              </div>

                              <div className="border-t border-slate-100 pt-3">
                                <p className="text-base font-bold uppercase tracking-wider text-slate-400">
                                  Time
                                </p>
                                <p className="mt-1 text-base font-medium text-slate-700">
                                  {form.startTime && form.endTime ? `${displayTime(form.startTime)} – ${displayTime(form.endTime)}` : 'Not selected'}
                                </p>
                              </div>

                              <div className="border-t border-slate-100 pt-3">
                                <p className="text-base font-bold uppercase tracking-wider text-slate-400">
                                  Guest
                                </p>
                                <p className="mt-1 text-base font-medium text-slate-900">
                                  {guestInfo.fullName}
                                </p>
                                <p className="mt-0.5 break-all text-base text-slate-500">
                                  {guestInfo.email}
                                </p>
                              </div>
                            </div>
                          </section>

                          <section className="py-4">
                            <h3 className="text-lg font-bold text-slate-900">Pay the down payment</h3>
                            <p className="mt-1 text-base leading-relaxed text-slate-700">Pay <strong>₱{Number(reservationDepositAmount || 500).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</strong> using {paymentQRCode?.provider || 'the payment QR'}, then enter the payment reference and upload a screenshot.</p>
                            {paymentQRCode?.imagePath ? (
                              <div className="my-3 flex aspect-square w-full max-w-64 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                                <img src={paymentQRCode.imagePath} alt={`${paymentQRCode.provider} payment QR code`} className="h-full w-full object-contain" />
                              </div>
                            ) : (
                              <p className="my-3 text-base font-semibold text-red-700">Payment details are not available yet. Please contact the NHAI office.</p>
                            )}
                            <p className="mb-3 text-base text-slate-700">Account: {paymentQRCode?.gcashName || 'Not configured'} · {paymentQRCode?.gcashNumber || 'No account number'}</p>
                            <label className="mb-4 block" htmlFor="reservation-payment-reference">
                              <span className={labelClass}>Payment reference</span>
                              <input id="reservation-payment-reference" type="text" required maxLength={120} value={form.paymentReference} onChange={(event) => setForm((previous) => ({ ...previous, paymentReference: event.target.value }))} className={`${inputClass} !text-black`} />
                            </label>
                            <label className="block" htmlFor="reservation-payment-proof">
                              <span className={labelClass}>Transaction screenshot (JPEG, PNG, or WebP; max 5 MB)</span>
                              <input id="reservation-payment-proof" type="file" required accept="image/jpeg,image/png,image/webp" onChange={(event) => setForm((previous) => ({ ...previous, proofFile: event.target.files?.[0] || null }))} className={`${inputClass} !text-black`} />
                            </label>
                          </section>

                          {/* PURPOSE */}
                          <section className="py-2">
                            <label className={labelClass} htmlFor="reservation-purpose">
                              Purpose of reservation
                            </label>

                            <textarea
                              id="reservation-purpose"
                              required
                              rows={3}
                              value={form.purpose}
                              onChange={(event) =>
                                setForm((previous) => ({
                                  ...previous,
                                  purpose: event.target.value,
                                }))
                              }
                              placeholder="Tell us briefly about your event..."
                              className={`${inputClass} !text-black`}
                            />

                            <div className="mt-3 border-l-4 border-blue-600 bg-blue-50 px-4 py-3 text-base leading-relaxed text-blue-900">
                              The reservation and payment screenshot will be sent to the administrator for validation. Your reservation is not confirmed until it is approved.
                            </div>
                          </section>

                          <div className="pt-2" aria-live="polite">
                            {reservationRequirements.length > 0 ? (
                              <div className="text-sm text-amber-900">
                                <p className="font-bold">Before you can submit, please:</p>
                                <ul className="mt-1 list-disc space-y-1 pl-5">
                                  {reservationRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}
                                </ul>
                              </div>
                            ) : (
                              <p className="text-sm font-semibold text-emerald-800">Everything is ready. Your request will be sent to the administrator for review.</p>
                            )}
                            {reservationSubmitError && <p role="alert" className="mt-3 text-sm font-bold text-red-700">Could not submit: {reservationSubmitError}</p>}
                          </div>

                          <button
                            type="submit"
                            disabled={reservationRequirements.length > 0 || submittingReservation}
                            className="flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-blue-700 px-5 py-4 text-lg font-bold text-white shadow-md transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {submittingReservation ? 'Submitting request…' : 'Submit reservation request'}
                            {!submittingReservation && <ArrowRight size={16} />}
                          </button>

                          <button
                            type="button"
                            onClick={() => setStep(2)}
                            className="flex min-h-12 w-full items-center justify-center gap-2 py-3 text-base font-semibold text-slate-700 transition hover:text-blue-800"
                          >
                            <ArrowLeft size={14} />
                            Back to verification
                          </button>
                        </aside>
                      </div>
                    </>
                  )}
                </form>
              )}

            </>
          )}

          {/* RESERVATION SUCCESS */}
          {submitted && (
            <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">

              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <CheckCircle size={34} />
              </div>

              <h2 className="mt-5 text-2xl font-bold text-slate-900">
                What happens next?
              </h2>

              <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-slate-500">
                Your request and down-payment screenshot for{' '}
                <span className="font-semibold text-slate-900">
                  {selectedFacility?.name || 'the selected facility'}
                </span>{' '}
                were sent to the NHAI administrator for validation. We’ll send updates to{' '}
                <span className="font-semibold text-slate-900">
                  {guestInfo.email}
                </span>.
              </p>

              <button
                type="button"
                onClick={handleReset}
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-base font-bold text-white transition hover:bg-blue-500"
              >
                Make another request
                <ArrowRight size={16} />
              </button>
            </section>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
};
