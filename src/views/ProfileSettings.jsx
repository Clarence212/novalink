import React, { useEffect, useRef, useState } from 'react';
import {
  Check, Eye, EyeOff, ImagePlus, KeyRound, Mail,
  Trash2, Upload, UserRound, X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PageHeader } from '../components/ui/Primitives';

const cardClass = 'profile-settings-section rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-sm sm:p-7';
const labelClass = 'mb-2 block text-base font-bold text-slate-200';
const inputClass = 'ui-input min-h-12 text-base';

const splitResidentName = (value = '') => {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] || '', middleInitial: '', lastName: '' };
  if (parts.length === 2) return { firstName: parts[0], middleInitial: '', lastName: parts[1] };
  return {
    firstName: parts[0],
    middleInitial: `${parts[1].replace(/\./g, '').slice(0, 1)}`,
    lastName: parts.slice(2).join(' '),
  };
};

export const ProfileSettings = () => {
  const {
    currentUser, currentHomeowner, prepareProfileSettings, requestEmailChange, verifyCurrentEmail,
    requestNewEmailChange, verifyEmailChange,
    uploadProfilePicture, removeProfilePicture, changePassword, updateProfileName,
    updateResidentHousehold, showToast,
  } = useApp();
  const fileRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [nameFields, setNameFields] = useState(() => splitResidentName(currentUser?.fullName));
  const [householdForm, setHouseholdForm] = useState({ blockLot: '', street: '', contactNumber: '' });
  const [emailForm, setEmailForm] = useState({ email: '', password: '', code: '' });
  const [emailStage, setEmailStage] = useState('start');
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' });
  const [showPasswords, setShowPasswords] = useState(false);

  useEffect(() => {
    let mounted = true;
    prepareProfileSettings().finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [prepareProfileSettings]);

  useEffect(() => {
    setNameFields(splitResidentName(currentUser?.fullName));
  }, [currentUser?.fullName]);

  useEffect(() => {
    setHouseholdForm({
      blockLot: currentHomeowner?.blockLot || '',
      street: currentHomeowner?.street || '',
      contactNumber: currentHomeowner?.contactNumber || '',
    });
  }, [currentHomeowner?.id, currentHomeowner?.blockLot, currentHomeowner?.street, currentHomeowner?.contactNumber]);

  useEffect(() => {
    if (!selectedImage) { setPreviewUrl(''); return undefined; }
    const url = URL.createObjectURL(selectedImage);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedImage]);

  const chooseImage = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Choose a JPG, PNG, or WebP image.', 'warning');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Choose an image smaller than 5 MB.', 'warning');
      return;
    }
    setSelectedImage(file);
  };

  const savePhoto = async () => {
    if (!selectedImage) return;
    setBusy('photo');
    const result = await uploadProfilePicture(selectedImage);
    if (result.success) setSelectedImage(null);
    setBusy('');
  };

  const deletePhoto = async () => {
    setBusy('photo');
    await removeProfilePicture();
    setSelectedImage(null);
    setBusy('');
  };

  const saveProfileName = async (event) => {
    event.preventDefault();
    const firstName = nameFields.firstName.trim().replace(/\s+/g, ' ');
    const middleInitial = nameFields.middleInitial.trim().replace(/\./g, '');
    const lastName = nameFields.lastName.trim().replace(/\s+/g, ' ');
    if (!firstName || !lastName) {
      showToast('Enter your first and last name before saving.', 'warning');
      return;
    }
    if (middleInitial && [...middleInitial].length !== 1) {
      showToast('Enter one letter for your middle initial.', 'warning');
      return;
    }
    const normalizedName = [firstName, middleInitial ? `${middleInitial.toLocaleUpperCase()}.` : '', lastName].filter(Boolean).join(' ');
    if (normalizedName.length > 120) {
      showToast('Your full name must be 120 characters or fewer.', 'warning');
      return;
    }
    setBusy('name');
    const result = await updateProfileName(normalizedName);
    if (result.success) setNameFields({ firstName, middleInitial: middleInitial.toLocaleUpperCase(), lastName });
    setBusy('');
  };

  const saveHouseholdDetails = async (event) => {
    event.preventDefault();
    if (!currentHomeowner) {
      showToast('Your account is not linked to a household record yet.', 'warning');
      return;
    }
    const contactNumber = householdForm.contactNumber.trim();
    if (!contactNumber) {
      showToast('Enter a household contact number.', 'warning');
      return;
    }
    const payload = { contactNumber };
    if (currentUser?.residencyType !== 'renter') {
      payload.blockLot = householdForm.blockLot.trim();
      payload.street = householdForm.street.trim();
      if (!payload.blockLot || !payload.street) {
        showToast('Enter both the block and lot and the street.', 'warning');
        return;
      }
    }
    setBusy('household');
    await updateResidentHousehold(payload);
    setBusy('');
  };

  const sendCurrentEmailCode = async (event) => {
    event.preventDefault();
    setBusy('email');
    const result = await requestEmailChange(emailForm.password);
    if (result.success) setEmailStage('current-code');
    setBusy('');
  };

  const confirmCurrentEmail = async (event) => {
    event.preventDefault();
    setBusy('verify-current');
    const result = await verifyCurrentEmail(emailForm.code);
    if (result.success) {
      setEmailForm((form) => ({ ...form, password: '', code: '' }));
      setEmailStage('new-email');
    }
    setBusy('');
  };

  const sendNewEmailCode = async (event) => {
    event.preventDefault();
    setBusy('new-email');
    const result = await requestNewEmailChange(emailForm.email);
    if (result.success) setEmailStage('new-code');
    setBusy('');
  };

  const confirmNewEmail = async (event) => {
    event.preventDefault();
    setBusy('verify-new-email');
    const result = await verifyEmailChange(emailForm.email, emailForm.code);
    if (result.success) {
      setEmailForm({ email: '', password: '', code: '' });
      setEmailStage('start');
    }
    setBusy('');
  };

  const cancelEmailChange = () => {
    setEmailForm({ email: '', password: '', code: '' });
    setEmailStage('start');
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    if (passwordForm.next !== passwordForm.confirm) return;
    setBusy('password');
    const result = await changePassword(passwordForm.current, passwordForm.next);
    if (result.success) setPasswordForm({ current: '', next: '', confirm: '' });
    setBusy('');
  };

  const avatar = previewUrl || currentUser?.profileImagePath;
  const displayName = currentUser?.fullName || 'Resident';

  return (
    <div className="profile-settings-page mx-auto max-w-6xl space-y-6 p-4 sm:p-7 lg:p-9">
      <PageHeader
        eyebrow="Resident account"
        title="Settings"
        description="Update your sign-in details, profile picture, and display preferences."
      />

      {loading && <div className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-4 text-base text-slate-300" role="status">Loading your account settings…</div>}

      <section className={cardClass} aria-labelledby="profile-photo-heading">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 items-center gap-5">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-blue-200 bg-blue-50 text-3xl font-extrabold text-blue-800">
              {avatar ? <img src={avatar} alt={`${displayName} profile`} className="h-full w-full object-cover" /> : <span>{displayName.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || <UserRound className="h-10 w-10" />}</span>}
            </div>
            <div className="min-w-0">
              <h2 id="profile-photo-heading" className="text-xl font-extrabold text-slate-100">Profile picture</h2>
              <p className="mt-1 break-all text-base text-slate-400">{currentUser?.email}</p>
              <p className="mt-1 text-sm leading-6 text-slate-500">Use a JPG, PNG, or WebP image up to 5 MB.</p>
            </div>
          </div>
          <input ref={fileRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => chooseImage(event.target.files?.[0])} aria-label="Choose profile picture" />
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => fileRef.current?.click()} className="ui-button border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700">
              <ImagePlus className="h-5 w-5" /> Choose photo
            </button>
            {selectedImage && <button type="button" onClick={savePhoto} disabled={busy === 'photo'} className="ui-button bg-blue-600 text-white hover:bg-blue-700"><Upload className="h-5 w-5" />{busy === 'photo' ? 'Saving…' : 'Save photo'}</button>}
            {currentUser?.profileImagePath && !selectedImage && <button type="button" onClick={deletePhoto} disabled={busy === 'photo'} className="ui-button border border-red-200 bg-red-50 text-red-800 hover:bg-red-100"><Trash2 className="h-5 w-5" /> Remove photo</button>}
          </div>
        </div>
        {selectedImage && <p className="mt-4 text-sm font-semibold text-blue-800" role="status">Previewing {selectedImage.name}. Save the photo to apply it.</p>}
      </section>

      <section className={cardClass} aria-labelledby="profile-name-heading">
        <div className="mb-5 flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-950 text-blue-300"><UserRound className="h-6 w-6" /></span>
          <div><h2 id="profile-name-heading" className="text-xl font-extrabold text-slate-100">Your name</h2><p className="mt-1 text-base leading-6 text-slate-400">Update the name shown on your resident account. Your sign-in email stays the same.</p></div>
        </div>
        <form onSubmit={saveProfileName} className="grid gap-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(8rem,.55fr)_minmax(0,1.2fr)_auto] sm:items-end">
          <label className="block"><span className={labelClass}>First name</span><input className={inputClass} type="text" autoComplete="given-name" maxLength={120} required value={nameFields.firstName} onChange={(event) => setNameFields((fields) => ({ ...fields, firstName: event.target.value }))} /></label>
          <label className="block"><span className={labelClass}>Middle initial (optional)</span><input className={inputClass} type="text" autoComplete="additional-name" maxLength={2} value={nameFields.middleInitial} onChange={(event) => setNameFields((fields) => ({ ...fields, middleInitial: event.target.value }))} /></label>
          <label className="block"><span className={labelClass}>Last name</span><input className={inputClass} type="text" autoComplete="family-name" maxLength={120} required value={nameFields.lastName} onChange={(event) => setNameFields((fields) => ({ ...fields, lastName: event.target.value }))} /></label>
          <button type="submit" disabled={busy === 'name' || [nameFields.firstName.trim(), nameFields.middleInitial.trim() ? `${nameFields.middleInitial.trim().replace(/\./g, '').slice(0, 1).toLocaleUpperCase()}.` : '', nameFields.lastName.trim()].filter(Boolean).join(' ') === (currentUser?.fullName || '')} className="ui-button bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">{busy === 'name' ? 'Saving…' : 'Save name'}</button>
        </form>
      </section>

      <section className={cardClass} aria-labelledby="household-details-heading">
        <div className="mb-5 flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-950 text-blue-300"><UserRound className="h-6 w-6" /></span>
          <div><h2 id="household-details-heading" className="text-xl font-extrabold text-slate-100">Household details</h2><p className="mt-1 text-base leading-6 text-slate-400">Keep the household contact number up to date. The number is shared by linked household members. Homeowners can also update the shared address.</p></div>
        </div>
        {!currentHomeowner ? (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-base leading-6 text-amber-900">Your account is not linked to a household record yet. The NHAI office must link it before these details can be edited.</p>
        ) : (
          <form onSubmit={saveHouseholdDetails} className="grid gap-4 sm:grid-cols-2">
            {currentUser?.residencyType !== 'renter' && <>
              <label className="block"><span className={labelClass}>Block &amp; lot</span><input className={inputClass} type="text" autoComplete="address-line1" maxLength={100} required value={householdForm.blockLot} onChange={(event) => setHouseholdForm((form) => ({ ...form, blockLot: event.target.value }))} /></label>
              <label className="block"><span className={labelClass}>Street</span><input className={inputClass} type="text" autoComplete="address-line2" maxLength={120} required value={householdForm.street} onChange={(event) => setHouseholdForm((form) => ({ ...form, street: event.target.value }))} /></label>
            </>}
            {currentUser?.residencyType === 'renter' && <div className="sm:col-span-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-base leading-6 text-blue-950">Household address: <strong>{[currentHomeowner.blockLot, currentHomeowner.street].filter(Boolean).join(', ')}</strong>. Contact the NHAI office if this shared address needs correction.</div>}
            <label className="block sm:col-span-2"><span className={labelClass}>Household contact number</span><input className={inputClass} type="tel" autoComplete="tel" maxLength={30} required value={householdForm.contactNumber} onChange={(event) => setHouseholdForm((form) => ({ ...form, contactNumber: event.target.value }))} /></label>
            <div className="sm:col-span-2"><button type="submit" disabled={busy === 'household'} className="ui-button bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">{busy === 'household' ? 'Saving…' : 'Save household details'}</button></div>
          </form>
        )}
      </section>

      <section className={cardClass} aria-labelledby="email-heading">
        <div className="mb-5 flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-950 text-blue-300"><Mail className="h-6 w-6" /></span>
          <div><h2 id="email-heading" className="text-xl font-extrabold text-slate-100">Email address</h2><p className="mt-1 text-base leading-6 text-slate-400">Confirm your current email first. Then verify a second code sent to your new address before the account is updated.</p></div>
        </div>
        <form onSubmit={emailStage === 'start' ? sendCurrentEmailCode : emailStage === 'current-code' ? confirmCurrentEmail : emailStage === 'new-email' ? sendNewEmailCode : confirmNewEmail} className="grid gap-4 md:grid-cols-2">
          {emailStage === 'start' && <>
            <div className="md:col-span-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-base text-blue-950">Current email: <strong>{currentUser?.email}</strong></div>
            <label className="block md:col-span-2"><span className={labelClass}>Current password</span><input className={inputClass} type="password" autoComplete="current-password" required value={emailForm.password} onChange={(event) => setEmailForm((form) => ({ ...form, password: event.target.value }))} /></label>
          </>}
          {emailStage === 'current-code' && <>
            <div className="md:col-span-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-base text-blue-950">Enter the six-digit code sent to your current email: <strong>{currentUser?.email}</strong></div>
            <label className="block md:col-span-2"><span className={labelClass}>Current email confirmation code</span><input className={inputClass} type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={emailForm.code} onChange={(event) => setEmailForm((form) => ({ ...form, code: event.target.value.replace(/\D/g, '').slice(0, 6) }))} /></label>
          </>}
          {emailStage === 'new-email' && <>
            <div className="md:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-base text-emerald-950">Current email confirmed. Enter the new address; we’ll send it a separate verification code.</div>
            <label className="block md:col-span-2"><span className={labelClass}>New email address</span><input className={inputClass} type="email" autoComplete="email" required value={emailForm.email} onChange={(event) => setEmailForm((form) => ({ ...form, email: event.target.value }))} /></label>
          </>}
          {emailStage === 'new-code' && <>
            <div className="md:col-span-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-base text-blue-950">Enter the second code sent to <strong>{emailForm.email}</strong>. Your email will change only after this code is confirmed.</div>
            <label className="block"><span className={labelClass}>New email address</span><input className={inputClass} type="email" value={emailForm.email} disabled readOnly /></label>
            <label className="block"><span className={labelClass}>New email verification code</span><input className={inputClass} type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={emailForm.code} onChange={(event) => setEmailForm((form) => ({ ...form, code: event.target.value.replace(/\D/g, '').slice(0, 6) }))} /></label>
          </>}
          <div className="flex flex-wrap items-end gap-3 md:col-span-2">
            <button type="submit" disabled={Boolean(busy)} className="ui-button bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">{emailStage === 'start' ? <><Mail className="h-5 w-5" />{busy === 'email' ? 'Sending code…' : 'Send code to current email'}</> : emailStage === 'current-code' ? <><Check className="h-5 w-5" />{busy === 'verify-current' ? 'Verifying…' : 'Confirm current email'}</> : emailStage === 'new-email' ? <><Mail className="h-5 w-5" />{busy === 'new-email' ? 'Sending code…' : 'Send code to new email'}</> : <><Check className="h-5 w-5" />{busy === 'verify-new-email' ? 'Verifying…' : 'Verify new email and save'}</>}</button>
            {emailStage !== 'start' && <button type="button" onClick={cancelEmailChange} className="ui-button border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700"><X className="h-5 w-5" /> Cancel</button>}
          </div>
        </form>
      </section>

      <section className={cardClass} aria-labelledby="password-heading">
        <div className="mb-5 flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-950 text-blue-300"><KeyRound className="h-6 w-6" /></span>
          <div><h2 id="password-heading" className="text-xl font-extrabold text-slate-100">Change password</h2><p className="mt-1 text-base leading-6 text-slate-400">Choose a password with at least 12 characters, including a letter and a number.</p></div>
        </div>
        <form onSubmit={submitPassword} className="grid gap-4 md:grid-cols-2">
          <label className="block"><span className={labelClass}>Current password</span><input className={inputClass} type="password" autoComplete="current-password" required value={passwordForm.current} onChange={(event) => setPasswordForm((form) => ({ ...form, current: event.target.value }))} /></label>
          <div className="hidden md:block" />
          <label className="block"><span className={labelClass}>New password</span><span className="relative block"><input className={`${inputClass} pr-12`} type={showPasswords ? 'text' : 'password'} autoComplete="new-password" minLength={12} required value={passwordForm.next} onChange={(event) => setPasswordForm((form) => ({ ...form, next: event.target.value }))} /><button type="button" onClick={() => setShowPasswords((show) => !show)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 hover:bg-slate-700" aria-label={showPasswords ? 'Hide new password' : 'Show new password'}>{showPasswords ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button></span></label>
          <label className="block"><span className={labelClass}>Confirm new password</span><input className={inputClass} type={showPasswords ? 'text' : 'password'} autoComplete="new-password" minLength={12} required value={passwordForm.confirm} onChange={(event) => setPasswordForm((form) => ({ ...form, confirm: event.target.value }))} aria-invalid={Boolean(passwordForm.confirm && passwordForm.confirm !== passwordForm.next)} /></label>
          {passwordForm.confirm && passwordForm.confirm !== passwordForm.next && <p className="text-base font-semibold text-red-700 md:col-span-2" role="alert">The passwords do not match.</p>}
          <div className="md:col-span-2"><button type="submit" disabled={busy === 'password' || passwordForm.next !== passwordForm.confirm} className="ui-button bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"><KeyRound className="h-5 w-5" />{busy === 'password' ? 'Saving password…' : 'Save new password'}</button></div>
        </form>
      </section>

    </div>
  );
};
