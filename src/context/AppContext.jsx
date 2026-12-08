import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  apiAction,
  apiUploadVehicle,
  apiChangePassword,
  apiPrepareProfileSettings,
  apiUpdateProfileName,
  apiUpdateResidentHousehold,
  apiRequestEmailChange,
  apiVerifyCurrentEmail,
  apiRequestNewEmailChange,
  apiVerifyEmailChange,
  apiUploadProfilePicture,
  apiRemoveProfilePicture,
  apiFetchPublicState,
  apiFetchState,
  apiLogin,
  apiLogout,
  apiRegister,
  apiResetPassword,
  apiSession,
  apiUploadPayment,
  apiUploadPaymentQr,
  apiUploadReservation,
  apiUploadReservationRefund,
  apiUploadFacility,
  apiUploadLoginSlide,
} from '../services/api';

const AppContext = createContext(null);

const EMPTY_STATE = {
  users: [],
  homeowners: [],
  vehicles: [],
  reservations: [],
  dues: [],
  payments: [],
  visitorLogs: [],
  visitorPasses: [],
  visitorPassesReady: false,
  visitorIdScanReady: false,
  concerns: [],
  concernChatReady: false,
  announcements: [],
  stickerRenewals: [],
  facilities: [],
  loginSlides: [],
  emailLog: [],
  notifications: [],
  notificationPreferences: {},
  notificationPreferencesReady: false,
  accountLifecycleReady: false,
  accountPermanentDeleteReady: false,
  paymentQRCode: {
    provider: 'GCash',
    gcashName: 'Not configured',
    gcashNumber: '',
    imagePath: null,
  },
  reservationDepositAmount: 500,
  duesSettings: {
    monthlyDueAmount: 1500,
    monthlyDueDay: 15,
    monthlyPenaltyAmount: 200,
    restrictAfterUnpaidMonths: 2,
  },
  stickerRenewalPeriod: '',
};

export const AppProvider = ({ children }) => {
  const [data, setData] = useState(EMPTY_STATE);
  const [currentUser, setCurrentUser] = useState(null);
  const [isGuestMode, setGuestMode] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [bootstrapError, setBootstrapError] = useState('');
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const showToast = useCallback((message, type = 'info') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const applyState = useCallback((nextState) => {
    setData({ ...EMPTY_STATE, ...(nextState || {}) });
    setLastUpdatedAt(new Date());
  }, []);

  const refreshState = useCallback(async (silent = false) => {
    if (!currentUser) return null;
    if (!silent) setIsRefreshing(true);
    try {
      const nextState = await apiFetchState();
      applyState(nextState);
      return nextState;
    } catch (error) {
      if (error.status === 401) {
        setCurrentUser(null);
        applyState(EMPTY_STATE);
      }
      if (!silent) showToast(error.message || 'Could not refresh system data.', 'warning');
      return null;
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  }, [applyState, currentUser, showToast]);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      setIsBootstrapping(true);
      setBootstrapError('');
      try {
        const session = await apiSession();
        if (!active) return;
        setCurrentUser(session.user || null);
        if (session.user && !session.user.forcePasswordChange) {
          setIsLoadingData(true);
          try {
            const nextState = await apiFetchState();
            if (active) applyState(nextState);
          } finally {
            if (active) setIsLoadingData(false);
          }
        } else {
          const publicState = await apiFetchPublicState();
          if (active) applyState({ ...EMPTY_STATE, facilities: publicState.facilities || [], loginSlides: publicState.loginSlides || [], paymentQRCode: publicState.paymentQRCode, reservationDepositAmount: publicState.reservationDepositAmount });
        }
      } catch (error) {
        if (active) {
          setCurrentUser(null);
          setGuestMode(false);
          applyState(EMPTY_STATE);
          setBootstrapError(error.message || 'NovaLink could not connect to the server.');
        }
      } finally {
        if (active) {
          setIsBootstrapping(false);
          setIsLoadingData(false);
        }
      }
    };
    initialize();
    return () => {
      active = false;
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [applyState, bootstrapAttempt]);

  const retryBootstrap = useCallback(() => {
    setBootstrapAttempt((attempt) => attempt + 1);
  }, []);

  const setIsGuestMode = useCallback(async (enabled) => {
    setGuestMode(Boolean(enabled));
    if (enabled && !currentUser) {
      try {
        const publicState = await apiFetchPublicState();
        setData((previous) => ({ ...previous, facilities: publicState.facilities || [], loginSlides: publicState.loginSlides || [], paymentQRCode: publicState.paymentQRCode, reservationDepositAmount: publicState.reservationDepositAmount }));
      } catch (error) {
        showToast(error.message || 'Guest facilities could not be loaded.', 'warning');
      }
    }
  }, [currentUser, showToast]);

  const login = useCallback(async (email, password, rememberMe = false) => {
    try {
      const result = await apiLogin(email, password, rememberMe);
      setCurrentUser(result.user);
      setGuestMode(false);
      if (result.user.forcePasswordChange) {
        applyState(EMPTY_STATE);
      } else {
        setIsLoadingData(true);
        try {
          applyState(await apiFetchState());
        } catch (error) {
          if (error.status === 401) {
            setCurrentUser(null);
            applyState(EMPTY_STATE);
            throw error;
          }
          showToast('You are signed in, but current dashboard data could not be loaded. Use Refresh to try again.', 'warning');
        } finally {
          setIsLoadingData(false);
        }
      }
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.message || 'Sign-in failed.',
        code: error.payload?.code || '',
        retryable: error.status === 0 || error.status >= 500,
      };
    }
  }, [applyState, showToast]);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch (error) {
      showToast(error.message || 'The server could not complete logout.', 'warning');
    } finally {
      setCurrentUser(null);
      setGuestMode(false);
      try {
        const publicState = await apiFetchPublicState();
        applyState({ ...EMPTY_STATE, facilities: publicState.facilities || [], loginSlides: publicState.loginSlides || [], paymentQRCode: publicState.paymentQRCode, reservationDepositAmount: publicState.reservationDepositAmount });
      } catch {
        applyState(EMPTY_STATE);
      }
    }
  }, [applyState, showToast]);

  const runAction = useCallback(async (resource, action, payload, successMessage, refresh = true) => {
    try {
      const result = await apiAction(resource, action, payload);
      if (refresh && currentUser) {
        applyState(await apiFetchState());
      }
      if (successMessage) showToast(successMessage, 'success');
      if (result.emailDelivered === false) {
        showToast(`${successMessage || 'The change was saved'}, but its email notification could not be delivered.`, 'warning');
      }
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'The requested change could not be saved.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, currentUser, showToast]);

  const createUserAccount = useCallback(async (userData, verificationToken = '') => {
    if (!currentUser) {
      try {
        await apiRegister(userData, verificationToken);
        return { success: true };
      } catch (error) {
        return { success: false, message: error.message || 'Registration failed.' };
      }
    }
    return runAction('users', 'create', userData, 'User account created.');
  }, [currentUser, runAction]);

  const requestHomeownerAddress = useCallback(async (requestedAddress) => {
    const result = await runAction(
      'users',
      'request-address',
      { requestedAddress },
      'Household address sent to NHAI for review.',
    );
    if (result.success) {
      setCurrentUser((user) => user ? { ...user, requestedAddress } : user);
    }
    return result;
  }, [runAction]);

  const updatePassword = useCallback(async (email, newPassword, verificationToken = '') => {
    try {
      await apiResetPassword(email, newPassword, verificationToken);
      return { success: true };
    } catch (error) {
      return { success: false, message: error.message || 'Password reset failed.' };
    }
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    try {
      const result = await apiChangePassword(currentPassword, newPassword);
      setCurrentUser(result.user);
      applyState(await apiFetchState());
      showToast('Password changed successfully.', 'success');
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Password could not be changed.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);

  const prepareProfileSettings = useCallback(async () => {
    try {
      const result = await apiPrepareProfileSettings();
      if (result.user) setCurrentUser(result.user);
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Profile settings could not be loaded.', 'warning');
      return { success: false, message: error.message };
    }
  }, [showToast]);

  const updateProfileName = useCallback(async (fullName) => {
    try {
      const result = await apiUpdateProfileName(fullName);
      setCurrentUser(result.user);
      applyState(await apiFetchState());
      showToast(result.message || 'Your account name was updated.', 'success');
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Your account name could not be updated.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);

  const updateResidentHousehold = useCallback(async (payload) => {
    try {
      const result = await apiUpdateResidentHousehold(payload);
      if (result.user) setCurrentUser(result.user);
      applyState(await apiFetchState());
      showToast(result.message || 'Household details updated.', 'success');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Household details could not be updated.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);

  const requestEmailChange = useCallback(async (currentPassword) => {
    try {
      const result = await apiRequestEmailChange(currentPassword);
      showToast(result.message || 'Confirmation code sent to your current email.', 'success');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Email change could not be started.', 'warning');
      return { success: false, message: error.message };
    }
  }, [showToast]);

  const verifyCurrentEmail = useCallback(async (code) => {
    try {
      const result = await apiVerifyCurrentEmail(code);
      showToast(result.message || 'Current email confirmed.', 'success');
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Current email could not be confirmed.', 'warning');
      return { success: false, message: error.message };
    }
  }, [showToast]);

  const requestNewEmailChange = useCallback(async (email) => {
    try {
      const result = await apiRequestNewEmailChange(email);
      showToast(result.message || 'A verification code was sent to your new email.', 'success');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'New email verification could not be started.', 'warning');
      return { success: false, message: error.message };
    }
  }, [showToast]);

  const verifyEmailChange = useCallback(async (email, code) => {
    try {
      const result = await apiVerifyEmailChange(email, code);
      setCurrentUser(result.user);
      applyState(await apiFetchState());
      showToast('Email address updated and verified.', 'success');
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Email address could not be verified.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);

  const uploadProfilePicture = useCallback(async (image) => {
    try {
      const result = await apiUploadProfilePicture(image);
      setCurrentUser(result.user);
      showToast('Profile picture updated.', 'success');
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Profile picture could not be uploaded.', 'warning');
      return { success: false, message: error.message };
    }
  }, [showToast]);

  const removeProfilePicture = useCallback(async () => {
    try {
      const result = await apiRemoveProfilePicture();
      setCurrentUser(result.user);
      showToast('Profile picture removed.', 'success');
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Profile picture could not be removed.', 'warning');
      return { success: false, message: error.message };
    }
  }, [showToast]);

  const approveUser = (id, homeownerId = '', newHousehold = null) => runAction(
    'users',
    'status',
    {
      id,
      status: 'active',
      ...(homeownerId ? { homeownerId } : {}),
      ...(newHousehold ? { createHousehold: true, ...newHousehold } : {}),
    },
    'Account approved and household linked.',
  );
  const rejectUser = (id, reason) => runAction('users', 'status', { id, status: 'rejected', reason }, 'Account rejected.');
  const deactivateUser = (id, reason) => runAction('users', 'status', { id, status: 'inactive', reason }, 'Account deactivated.');
  const reactivateUser = (id) => runAction('users', 'status', { id, status: 'active' }, 'Account reactivated.');
  const archiveUser = (id, reason) => runAction('users', 'status', { id, status: 'archived', reason }, 'Account archived.');
  const anonymizeUser = (id, confirmEmail) => runAction('users', 'anonymize', { id, confirmEmail }, 'Archived account data anonymized.');
  const deleteUserPermanently = (id, confirmEmail) => runAction(
    'users',
    'delete',
    { id, confirmEmail },
    'Account permanently deleted.',
  );
  const editUser = (id, updates) => runAction('users', 'update', { id, ...updates }, 'User account updated.');
  const unlockUser = (id) => runAction('users', 'unlock', { id }, 'Account lock and failed sign-in counter cleared.');
  const forceUserPasswordReset = (id) => runAction(
    'users',
    'force-password-reset',
    { id },
    'The account must change its password at the next sign-in.',
  );
  const resendUserVerification = (id) => runAction(
    'users',
    'resend-verification',
    { id },
    'A new account-verification code was emailed.',
  );
  const saveNotificationPreference = (category, emailEnabled, inAppEnabled) => runAction(
    'notification-preferences',
    'update',
    { category, emailEnabled, inAppEnabled },
    'Notification preference saved.',
  );
  const markNotificationRead = (id) => runAction('notifications', 'mark-read', { id }, null);
  const markAllNotificationsRead = () => runAction('notifications', 'mark-all-read', {}, 'All notifications marked as read.');
  const retryEmailDelivery = (id) => runAction('notifications', 'retry', { id }, 'Email delivery retried.');

  const addVisitorLog = (payload) => runAction('visitors', 'create', payload, 'Visitor entry saved.');
  const updateVisitorExit = (id) => runAction('visitors', 'exit', { id }, 'Visitor exit recorded.');
  const scanVisitorId = async (payload) => {
    const result = await runAction('visitors', 'scan-id', payload, null);
    if (result.success) showToast(`${result.visitorName || payload.visitorName} ${result.direction === 'exit' ? 'checked out' : 'checked in'} and logged.`, 'success');
    return result;
  };
  const scanVisitorPass = async (passCode) => {
    const result = await runAction('visitor-passes', 'scan', { passCode }, null);
    if (result.success) showToast(`${result.visitorName || 'Visitor'} ${result.direction === 'exit' ? 'checked out' : 'checked in'} and logged.`, 'success');
    return result;
  };
  const createVisitorPass = (payload) => runAction('visitor-passes', 'create', payload, 'Visitor pass created.');
  const cancelVisitorPass = (id) => runAction('visitor-passes', 'cancel', { id }, 'Visitor pass cancelled.');
  const lookupVisitorPass = (passCode) => runAction('visitor-passes', 'lookup', { passCode }, null, false);
  const admitVisitorPass = (passCode) => runAction('visitor-passes', 'redeem', { passCode }, 'Visitor admitted and entry recorded.');
  const addAnnouncement = (payload) => runAction('announcements', 'create', payload, 'Announcement published.');
  const addReservation = useCallback(async (payload) => {
    try {
      const result = await apiUploadReservation(payload);
      if (currentUser) applyState(await apiFetchState());
      showToast('Reservation request and deposit proof submitted for review.', 'success');
      if (result.emailDelivered === false) showToast('Your request was saved, but its email notification could not be delivered.', 'warning');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Reservation request could not be submitted.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, currentUser, showToast]);
  const updateReservationStatus = (id, status, reason = '', reasonDetails = '') => runAction('reservations', 'status', { id, status, reason, reasonDetails }, `Reservation ${status}.`);
  const declineReservation = useCallback(async (id, payload) => {
    try {
      const result = await apiUploadReservationRefund({ id, ...payload });
      applyState(await apiFetchState());
      showToast('Reservation declined and refund recorded.', 'success');
      if (result.emailDelivered === false) showToast('The refund was recorded, but the guest email could not be delivered.', 'warning');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Reservation could not be declined.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);
  const validatePayment = (id) => runAction('payments', 'validate', { id }, 'Payment validated.');
  const rejectPayment = (id, reason) => runAction('payments', 'reject', { id, reason }, 'Payment proof rejected.');
  const reconcilePaymentCredits = () => runAction(
    'payments',
    'reconcile-credits',
    {},
    'Available homeowner credits were applied to outstanding dues.',
  );
  const sendDuesReminder = (homeownerId = null) => runAction('payments', 'remind', { homeownerId }, 'Dues reminders processed.');
  const generateDues = (payload) => runAction('dues', 'generate', payload, 'Monthly dues generated.');
  const configureDues = (payload) => runAction('dues', 'configure', payload, 'Automatic dues settings updated.');
  const submitConcern = (payload) => runAction('concerns', 'create', payload, 'Concern submitted.');
  const replyToConcern = (id, message) => runAction('concerns', 'reply', { id, message }, 'Concern reply sent.');
  const updateConcernStatus = (id, status) => runAction('concerns', 'status', { id, status }, `Concern marked ${status}.`);
  const submitVehicle = useCallback(async (payload, photo) => {
    try {
      const result = await apiUploadVehicle(payload, photo);
      if (currentUser) applyState(await apiFetchState());
      showToast('Vehicle registration and photo submitted for review.', 'success');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Vehicle registration could not be submitted.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, currentUser, showToast]);
  const reviewVehicle = (id, status) => runAction('vehicles', 'review', { id, status }, `Vehicle ${status}.`);
  const submitStickerRenewal = (vehicleId) => runAction('stickers', 'create', { vehicleId }, 'Sticker renewal submitted.');
  const reviewStickerRenewal = (id, status) => runAction('stickers', 'review', { id, status }, `Sticker renewal ${status}.`);
  const setStickerRenewalPeriod = (period) => runAction('stickers', 'set-period', { period }, 'Sticker renewal period updated.');
  const addHomeownerRecord = (payload) => runAction('homeowners', 'create', payload, 'Homeowner record created.');
  const updateHomeownerRecord = (id, payload) => runAction('homeowners', 'update', { id, ...payload }, 'Homeowner record updated.');
  const saveFacility = useCallback(async (payload) => {
    try {
      const result = await apiUploadFacility(payload);
      applyState(await apiFetchState());
      showToast('Facility settings saved.', 'success');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Facility settings could not be saved.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);

  const uploadLoginSlide = useCallback(async (image) => {
    try {
      const result = await apiUploadLoginSlide(image);
      applyState(await apiFetchState());
      showToast('Login slideshow image added.', 'success');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Login slideshow image could not be added.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);
  const removeLoginSlide = (id) => runAction('login-slides', 'remove', { id }, 'Login slideshow image removed.');

  const submitPaymentProof = useCallback(async (_homeownerId, payload) => {
    try {
      if (!(payload.proofFile instanceof File)) {
        throw new Error('Select a payment-proof image.');
      }
      const result = await apiUploadPayment({
        amount: payload.amount,
        reference: payload.reference,
        proof: payload.proofFile,
        paymentId: payload.paymentId || null,
      });
      applyState(await apiFetchState());
      showToast(payload.paymentId ? 'Payment proof resubmitted for validation.' : 'Payment proof submitted for validation.', 'success');
      return { success: true, ...result };
    } catch (error) {
      showToast(error.message || 'Payment proof could not be submitted.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);

  const updatePaymentQr = useCallback(async (payload) => {
    try {
      await apiUploadPaymentQr(payload);
      applyState(await apiFetchState());
      showToast('Payment QR settings updated.', 'success');
      return { success: true };
    } catch (error) {
      showToast(error.message || 'Payment QR settings could not be updated.', 'warning');
      return { success: false, message: error.message };
    }
  }, [applyState, showToast]);

  const currentHomeowner = useMemo(
    () => data.homeowners.find((homeowner) => homeowner.id === currentUser?.homeownerId) || null,
    [currentUser?.homeownerId, data.homeowners],
  );
  const isRestricted = Boolean(currentHomeowner?.restricted);

  const value = {
    ...data,
    currentUser,
    currentHomeowner,
    isGuestMode,
    setIsGuestMode,
    isBootstrapping,
    isLoadingData,
    bootstrapError,
    retryBootstrap,
    isRefreshing,
    lastUpdatedAt,
    toast,
    isRestricted,
    showToast,
    refreshState,
    login,
    logout,
    updatePassword,
    changePassword,
    prepareProfileSettings,
    updateProfileName,
    updateResidentHousehold,
    requestEmailChange,
    verifyCurrentEmail,
    requestNewEmailChange,
    verifyEmailChange,
    uploadProfilePicture,
    removeProfilePicture,
    createUserAccount,
    requestHomeownerAddress,
    approveUser,
    rejectUser,
    deactivateUser,
    reactivateUser,
    archiveUser,
    anonymizeUser,
    deleteUserPermanently,
    editUser,
    unlockUser,
    forceUserPasswordReset,
    resendUserVerification,
    saveNotificationPreference,
    markNotificationRead,
    markAllNotificationsRead,
    retryEmailDelivery,
    addVisitorLog,
    updateVisitorExit,
    scanVisitorId,
    scanVisitorPass,
    createVisitorPass,
    cancelVisitorPass,
    lookupVisitorPass,
    admitVisitorPass,
    addAnnouncement,
    addReservation,
    updateReservationStatus,
    declineReservation,
    validatePayment,
    rejectPayment,
    reconcilePaymentCredits,
    submitPaymentProof,
    sendDuesReminder,
    generateDues,
    configureDues,
    updatePaymentQr,
    submitConcern,
    replyToConcern,
    updateConcernStatus,
    submitVehicle,
    reviewVehicle,
    submitStickerRenewal,
    reviewStickerRenewal,
    setStickerRenewalPeriod,
    addHomeownerRecord,
    updateHomeownerRecord,
    saveFacility,
    uploadLoginSlide,
    removeLoginSlide,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider.');
  return context;
};
