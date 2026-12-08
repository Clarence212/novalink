import React, { useEffect, useState } from 'react';

const from24Hour = (value) => {
  if (!/^\d{2}:\d{2}$/.test(value || '')) return { clock: '', period: 'AM' };
  const [rawHour, minute] = value.split(':').map(Number);
  const period = rawHour >= 12 ? 'PM' : 'AM';
  const hour = rawHour % 12 || 12;
  return { clock: `${hour}:${String(minute).padStart(2, '0')}`, period };
};

const to24Hour = (clock, period) => {
  const match = /^(0?[1-9]|1[0-2]):(00|30)$/.exec(clock.trim());
  if (!match) return '';
  let hour = Number(match[1]) % 12;
  if (period === 'PM') hour += 12;
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
};

const formatTypedClock = (input) => {
  const digits = String(input || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  const twoDigitHour = Number(digits.slice(0, 2));
  const hourLength = twoDigitHour >= 1 && twoDigitHour <= 12 ? 2 : 1;
  return `${digits.slice(0, hourLength)}:${digits.slice(hourLength, hourLength + 2)}`;
};

export const TimeEntry = ({ value = '', onChange, disabled = false, className = '', options, optionLabel, placeholder = 'Choose an available time', ariaLabel = 'Available time' }) => {
  const [clock, setClock] = useState(() => from24Hour(value).clock);
  const [period, setPeriod] = useState(() => from24Hour(value).period);

  useEffect(() => {
    const parsed = from24Hour(value);
    setClock(parsed.clock);
    setPeriod(parsed.period);
  }, [value]);

  const updateClock = (nextClock) => {
    const formatted = formatTypedClock(nextClock);
    setClock(formatted);
    const parsed = to24Hour(formatted, period);
    if (parsed) onChange(parsed);
  };

  const updatePeriod = (nextPeriod) => {
    setPeriod(nextPeriod);
    const parsed = to24Hour(clock, nextPeriod);
    if (parsed) onChange(parsed);
  };

  if (Array.isArray(options)) {
    return (
      <select
        required
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className={`min-h-14 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => <option key={option} value={option}>{optionLabel ? optionLabel(option) : option}</option>)}
      </select>
    );
  }

  return (
    <div className={`flex min-w-0 gap-2 ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required
        pattern="(0?[1-9]|1[0-2]):(00|30)"
        title="Enter an hour and minutes of 00 or 30, such as 9:00 or 9:30."
        aria-label="Time, hour and minutes"
        placeholder="h:mm"
        value={clock}
        onChange={(event) => updateClock(event.target.value)}
        disabled={disabled}
        className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-3 text-base font-semibold text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
      />
      <select
        aria-label="AM or PM"
        value={period}
        onChange={(event) => updatePeriod(event.target.value)}
        disabled={disabled}
        className="min-h-12 w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-bold text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
};
