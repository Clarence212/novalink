const API_BASE_URL = '/backend/api';

let csrfToken = '';

export class ApiError extends Error {
  constructor(message, status, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : {};
  if (!response.ok) {
    throw new ApiError(payload.error || `Request failed with HTTP ${response.status}.`, response.status, payload);
  }
  return payload;
}

async function request(path, { method = 'GET', body, formData } = {}) {
  const headers = { Accept: 'application/json' };
  if (csrfToken && method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
  if (!formData && body !== undefined) headers['Content-Type'] = 'application/json';

  try {
    const response = await fetch(`${API_BASE_URL}/${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: formData || (body === undefined ? undefined : JSON.stringify(body)),
    });
    return await parseResponse(response);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      'NovaLink could not reach the server. Check your connection and try again.',
      0,
      { code: 'CONNECTION_ERROR' },
    );
  }
}

export function setCsrfToken(value) {
  csrfToken = value || '';
}

export async function apiSession() {
  const result = await request('auth.php?action=session');
  setCsrfToken(result.csrfToken);
  return result;
}

export async function apiLogin(email, password, rememberMe = false) {
  const result = await request('auth.php', {
    method: 'POST',
    body: { action: 'login', email, password, rememberMe },
  });
  setCsrfToken(result.csrfToken);
  return result;
}

export async function apiLogout() {
  const result = await request('auth.php', { method: 'POST', body: { action: 'logout' } });
  setCsrfToken(result.csrfToken);
  return result;
}

export async function apiRegister(userData, verificationToken) {
  return request('auth.php', {
    method: 'POST',
    body: { action: 'register', ...userData, verificationToken },
  });
}

export async function apiResetPassword(email, password, verificationToken) {
  return request('auth.php', {
    method: 'POST',
    body: { action: 'reset-password', email, password, verificationToken },
  });
}

export async function apiChangePassword(currentPassword, newPassword) {
  const result = await request('auth.php', {
    method: 'POST',
    body: { action: 'change-password', currentPassword, newPassword },
  });
  setCsrfToken(result.csrfToken);
  return result;
}

export async function apiPrepareProfileSettings() {
  return request('profile.php', { method: 'POST', body: { action: 'prepare' } });
}

export async function apiUpdateProfileName(fullName) {
  return request('profile.php', { method: 'POST', body: { action: 'update-name', fullName } });
}

export async function apiUpdateResidentHousehold(payload) {
  return request('profile.php', { method: 'POST', body: { action: 'update-household-details', ...payload } });
}

export async function apiRequestEmailChange(currentPassword) {
  return request('profile.php', { method: 'POST', body: { action: 'request-email-change', currentPassword } });
}

export async function apiVerifyCurrentEmail(code) {
  return request('profile.php', { method: 'POST', body: { action: 'verify-current-email', code } });
}

export async function apiRequestNewEmailChange(email) {
  return request('profile.php', { method: 'POST', body: { action: 'request-new-email-change', email } });
}

export async function apiVerifyEmailChange(email, code) {
  const result = await request('profile.php', { method: 'POST', body: { action: 'verify-email-change', email, code } });
  if (result.csrfToken) setCsrfToken(result.csrfToken);
  return result;
}

export async function apiUploadProfilePicture(image) {
  const data = new FormData();
  data.append('action', 'upload-photo');
  data.append('image', image);
  return request('profile.php', { method: 'POST', formData: data });
}

export async function apiRemoveProfilePicture() {
  return request('profile.php', { method: 'POST', body: { action: 'remove-photo' } });
}

export async function apiSendOtp(email, name = 'User', type = 'registration', contactNumber = '') {
  return request('send_otp.php', {
    method: 'POST',
    body: { email, name, type, contactNumber },
  });
}

export async function apiVerifyOtp(email, otp, type = 'registration') {
  const result = await request('verify_email.php', {
    method: 'POST',
    body: { email, otp, type },
  });
  if (result.csrfToken) setCsrfToken(result.csrfToken);
  return result;
}

export async function apiFetchState() {
  const result = await request('state.php');
  return result.state;
}

export async function apiFetchPublicState() {
  const result = await request('state.php?scope=public');
  return result;
}

export async function apiFetchFacilityAvailability(month) {
  const result = await request(`state.php?scope=availability&month=${encodeURIComponent(month)}`);
  return result.availability || {};
}

export async function apiUploadReservation(payload) {
  const data = new FormData();
  data.append('resource', 'reservations');
  data.append('action', 'create');
  Object.entries(payload).forEach(([key, value]) => {
    if (key === 'proofFile') data.append('proof', value);
    else if (value !== undefined && value !== null) data.append(key, String(value));
  });
  return request('records.php', { method: 'POST', formData: data });
}

export async function apiUploadReservationRefund(payload) {
  const data = new FormData();
  data.append('resource', 'reservations');
  data.append('action', 'status');
  data.append('id', payload.id);
  data.append('status', 'rejected');
  data.append('reason', payload.reason);
  data.append('reasonDetails', payload.reasonDetails || '');
  data.append('refundReference', payload.refundReference);
  data.append('refundConfirmed', 'true');
  data.append('refundProof', payload.refundProof);
  return request('records.php', { method: 'POST', formData: data });
}

export async function apiUploadFacility(payload) {
  const data = new FormData();
  data.append('resource', 'facilities');
  data.append('action', 'save');
  Object.entries(payload).forEach(([key, value]) => {
    if (key === 'imageFile') {
      if (value) data.append('image', value);
    } else if (key !== 'imagePreview' && value !== undefined && value !== null) {
      data.append(key, String(value));
    }
  });
  return request('records.php', { method: 'POST', formData: data });
}

export async function apiUploadLoginSlide(image) {
  const data = new FormData();
  data.append('resource', 'login-slides');
  data.append('action', 'add');
  data.append('image', image);
  return request('records.php', { method: 'POST', formData: data });
}

export async function apiAction(resource, action, payload = {}) {
  return request('records.php', {
    method: 'POST',
    body: { resource, action, ...payload },
  });
}

export async function apiUploadVehicle(payload, photo) {
  const data = new FormData();
  data.append('resource', 'vehicles');
  data.append('action', 'create');
  Object.entries(payload).forEach(([key, value]) => data.append(key, String(value)));
  data.append('photo', photo);
  return request('records.php', { method: 'POST', formData: data });
}

export async function apiUploadPayment({ amount, reference, proof, paymentId = null }) {
  const data = new FormData();
  data.append('resource', 'payments');
  data.append('action', paymentId ? 'resubmit' : 'submit');
  data.append('amount', String(amount));
  data.append('reference', reference);
  if (paymentId) data.append('paymentId', paymentId);
  data.append('proof', proof);
  return request('records.php', { method: 'POST', formData: data });
}

export async function apiUploadPaymentQr({ provider, accountName, accountNumber, image, reservationDepositAmount }) {
  const data = new FormData();
  data.append('resource', 'payment-qr');
  data.append('action', 'update');
  data.append('provider', provider);
  data.append('accountName', accountName);
  data.append('accountNumber', accountNumber);
  data.append('reservationDepositAmount', String(reservationDepositAmount));
  if (image) data.append('image', image);
  return request('records.php', { method: 'POST', formData: data });
}

// Kept for the administrator-only manual notification screen and backwards compatibility.
export async function apiSendNotification(email, name, title, message) {
  return request('send_notification.php', {
    method: 'POST',
    body: { email, name, title, message },
  });
}
