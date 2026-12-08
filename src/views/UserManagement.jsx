import React, { useMemo, useState } from 'react';
import {
  Archive, CheckCircle, Clock3, Edit2, Eraser, History, KeyRound, LockOpen, MailCheck,
  RotateCcw, Search, ShieldAlert, Trash2, UserCheck, UserPlus, UserX, X, XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ConfirmDialog, EmptyState } from '../components/ui/Primitives';

const statusBadge = (status) => {
  const styles = {
    active: 'bg-emerald-900/60 text-emerald-400',
    pending: 'bg-amber-900/60 text-amber-400',
    rejected: 'bg-red-900/60 text-red-400',
    inactive: 'bg-slate-700 text-slate-400',
    archived: 'bg-violet-950 text-violet-300',
  };
  return <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold capitalize ${styles[status] || styles.inactive}`}>{status}</span>;
};

const roleBadge = (role) => {
  const styles = {
    admin: 'bg-violet-900/60 text-violet-400',
    security: 'bg-sky-900/60 text-sky-400',
    resident: 'bg-blue-900/60 text-blue-400',
  };
  return <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold capitalize ${styles[role] || 'bg-slate-700 text-slate-400'}`}>{role}</span>;
};

const parseUtc = (value) => {
  if (!value) return null;
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDateTime = (value) => {
  const parsed = parseUtc(value);
  return parsed ? parsed.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never';
};

const isLocked = (user) => {
  if (!user || !user.lockedUntil) return false;
  const lockedUntil = parseUtc(user.lockedUntil);
  return Boolean(lockedUntil && lockedUntil.getTime() > Date.now());
};

const normalizeAddress = (value = '') => String(value || '')
  .toLowerCase()
  .replace(/\bblock\b/g, 'blk')
  .replace(/\bstreet\b/g, 'st')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const homeownerAddress = (homeowner) => {
  if (!homeowner) return '';
  return [homeowner.blockLot, homeowner.street].filter(Boolean).join(', ');
};

const possibleHouseholdMatches = (user, homeowners) => {
  if (!user || !user.requestedAddress) return [];
  const requested = normalizeAddress(user.requestedAddress);
  if (!requested) return [];
  const requestedTokens = new Set(requested.split(' ').filter(Boolean));
  return (homeowners || [])
    .map((homeowner) => {
      if (!homeowner) return { homeowner: null, score: 0 };
      const master = normalizeAddress(homeownerAddress(homeowner));
      const blockLot = normalizeAddress(homeowner.blockLot);
      const masterTokens = new Set(master.split(' ').filter(Boolean));
      const sharedTokens = [...requestedTokens].filter((token) => masterTokens.has(token)).length;
      const tokenRatio = sharedTokens / Math.max(1, Math.min(requestedTokens.size, masterTokens.size));
      let score = 0;
      if (requested === master) score = 100;
      else if (requested.length >= 6 && master.length >= 6 && (requested.includes(master) || master.includes(requested))) score = 85;
      else if (blockLot.length >= 4 && requested.includes(blockLot)) score = 70;
      else if (sharedTokens >= 2 && tokenRatio >= 0.75) score = 55;
      return { homeowner, score };
    })
    .filter(({ homeowner, score }) => homeowner && score > 0)
    .sort((left, right) => right.score - left.score);
};

const HISTORY_LABELS = {
  'auth.login': 'Signed in successfully',
  'auth.password_change': 'Changed password',
  'auth.password_reset': 'Reset password',
  'user.create': 'Account created by an administrator',
  'user.register': 'Resident registration submitted',
  'user.status': 'Account approval/status changed',
  'user.update': 'Account details or role changed',
  'user.unlock': 'Account unlocked',
  'user.force_password_reset': 'Password change required by administrator',
  'user.verification_resent': 'Verification email resent',
  'user.email_verified': 'Account email verified',
  'user.homeowner_linked': 'Linked to a homeowner record',
  'user.anonymize': 'Archived account data anonymized',
};

const historyDetail = (entry) => {
  if (!entry) return '';
  if (entry.action === 'user.status' && entry.after?.status) return `New status: ${entry.after.status}`;
  if (entry.action === 'user.update' && entry.after?.role) return `Role: ${entry.after.role}`;
  if (entry.action === 'auth.login' && entry.ipAddress) return `IP: ${entry.ipAddress}`;
  return '';
};

const ActionButton = ({ children, className = '', ...props }) => (
  <button
    type="button"
    className={`account-action-button inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold leading-5 text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    {...props}
  >
    {children}
  </button>
);

export const UserManagement = () => {
  const {
    users = [], homeowners = [], currentUser = null, createUserAccount, approveUser, rejectUser,
    deactivateUser, reactivateUser, editUser, unlockUser, forceUserPasswordReset,
    resendUserVerification, anonymizeUser, deleteUserPermanently,
    accountLifecycleReady, accountPermanentDeleteReady,
  } = useApp();
  const safeUsers = Array.isArray(users) ? users : [];
  const safeHomeowners = Array.isArray(homeowners) ? homeowners : [];
  const getLinkableResidentAccounts = (excludeUserId = '', currentHomeownerId = '') => safeUsers.filter((account) => {
    if (account.role !== 'resident' || account.id === excludeUserId || !account.homeownerId || !['active', 'inactive'].includes(account.status)) return false;
    const homeowner = safeHomeowners.find((item) => item.id === account.homeownerId);
    return homeowner && (Number(homeowner.linkedUserCount || 0) < 2 || homeowner.id === currentHomeownerId);
  });
  const residentAccountLabel = (account) => {
    const homeowner = safeHomeowners.find((item) => item.id === account.homeownerId);
    return `${account.fullName} · ${account.email} — ${account.requestedAddress || homeownerAddress(homeowner)}`;
  };

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [approvingUser, setApprovingUser] = useState(null);
  const [approvalHomeownerId, setApprovalHomeownerId] = useState('');
  const [approvalResidentId, setApprovalResidentId] = useState('');
  const [newHouseholdBlockLot, setNewHouseholdBlockLot] = useState('');
  const [newHouseholdStreet, setNewHouseholdStreet] = useState('');
  const [newHouseholdContactNumber, setNewHouseholdContactNumber] = useState('');
  const [historyUser, setHistoryUser] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  const [roleChangeConfirmed, setRoleChangeConfirmed] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [confirmationReason, setConfirmationReason] = useState('');
  const [anonymizingUser, setAnonymizingUser] = useState(null);
  const [anonymizeEmail, setAnonymizeEmail] = useState('');
  const [removingUser, setRemovingUser] = useState(null);
  const [removeConfirmEmail, setRemoveConfirmEmail] = useState('');
  const [newUserData, setNewUserData] = useState({
    fullName: '', email: '', password: '', role: 'admin', homeownerId: '', linkedResidentId: '',
  });
  const [editData, setEditData] = useState({ fullName: '', email: '', role: 'resident', homeownerId: '', linkedResidentId: '' });

  const withBusy = async (key, operation) => {
    if (busyAction) return { success: false };
    setBusyAction(key);
    try {
      return await operation();
    } finally {
      setBusyAction('');
    }
  };

  const openResidentApproval = (user, suggestedHomeowner = null) => {
    setApprovingUser(user);
    const linkableAccounts = getLinkableResidentAccounts(user.id);
    const suggestedAccount = suggestedHomeowner
      ? linkableAccounts.find((account) => account.homeownerId === suggestedHomeowner.id)
      : null;
    const requestedAddress = String(user.requestedAddress || '').trim();
    const addressSeparator = requestedAddress.lastIndexOf(',');
    const addressParts = addressSeparator < 0
      ? [requestedAddress, '']
      : [requestedAddress.slice(0, addressSeparator).trim(), requestedAddress.slice(addressSeparator + 1).trim()];
    const createFirstHousehold = !suggestedHomeowner && user.residencyType !== 'renter';
    setApprovalResidentId(suggestedAccount?.id || (createFirstHousehold ? '__create__' : ''));
    setApprovalHomeownerId(suggestedAccount?.homeownerId || (createFirstHousehold ? '__create__' : ''));
    setNewHouseholdBlockLot(addressParts.shift() || '');
    setNewHouseholdStreet(addressParts.join(', '));
    setNewHouseholdContactNumber('');
  };

  const approveResidentRegistration = async (event) => {
    event.preventDefault();
    if (!approvingUser || !approvalHomeownerId) return;
    const createNewHousehold = approvalHomeownerId === '__create__';
    const newHousehold = createNewHousehold ? {
      newHouseholdBlockLot: newHouseholdBlockLot.trim(),
      newHouseholdStreet: newHouseholdStreet.trim(),
      newHouseholdContactNumber: newHouseholdContactNumber.trim(),
    } : null;
    const result = await withBusy(`approve-${approvingUser.id}`, () => approveUser(
      approvingUser.id,
      createNewHousehold ? '' : approvalHomeownerId,
      newHousehold,
    ));
    if (result?.success) setApprovingUser(null);
  };

  const handleCreateSubmit = async (event) => {
    event.preventDefault();
    if (!newUserData.fullName || !newUserData.email) return;
    const linkedResident = getLinkableResidentAccounts().find((account) => account.id === newUserData.linkedResidentId);
    if (newUserData.role === 'resident' && !linkedResident) return;
    const result = await withBusy('create', () => createUserAccount({
      ...newUserData,
      homeownerId: newUserData.role === 'resident' ? linkedResident.homeownerId : '',
    }));
    if (result.success) {
      setNewUserData({ fullName: '', email: '', password: '', role: 'admin', homeownerId: '', linkedResidentId: '' });
      setShowCreateModal(false);
    }
  };

  const handleEditOpen = (user, suggestedHomeownerId = '') => {
    if (!user) return;
    setEditingUser(user);
    setRoleChangeConfirmed(false);
    const linkableAccounts = getLinkableResidentAccounts(user.id, user.homeownerId || '');
    const linkedAccount = linkableAccounts.find((account) => account.homeownerId === user.homeownerId);
    const suggestedAccount = linkableAccounts.find((account) => account.homeownerId === suggestedHomeownerId);
    const linkedResidentId = linkedAccount?.id || (user.homeownerId ? '__self__' : suggestedAccount?.id || '');
    setEditData({
      fullName: user.fullName || '',
      email: user.email || '',
      role: user.role || 'resident',
      homeownerId: user.homeownerId || suggestedAccount?.homeownerId || '',
      linkedResidentId,
    });
  };

  const handleEditSubmit = async (event) => {
    event.preventDefault();
    if (!editingUser) return;
    const changed = editData.role !== editingUser.role;
    const linkChanged = editData.role === 'resident' && (editData.homeownerId || '') !== (editingUser.homeownerId || '');
    if ((changed || linkChanged) && !roleChangeConfirmed) return;
    const { linkedResidentId, ...editPayload } = editData;
    const result = await withBusy(`edit-${editingUser.id}`, () => editUser(editingUser.id, {
      ...editPayload,
      confirmRoleChange: changed && roleChangeConfirmed,
      confirmAccessChange: linkChanged && roleChangeConfirmed,
    }));
    if (result.success) setEditingUser(null);
  };

  const requestConfirmation = (config) => {
    setConfirmationReason('');
    setConfirmation(config);
  };

  const runConfirmedAction = async () => {
    if (!confirmation) return;
    const result = await withBusy(confirmation.key, () => confirmation.operation(confirmationReason.trim()));
    if (result?.success) setConfirmation(null);
  };

  const handlePermanentRemoval = async (event) => {
    event.preventDefault();
    if (!removingUser || removeConfirmEmail.trim().toLowerCase() !== removingUser.email.toLowerCase()) return;
    const result = await withBusy(`delete-${removingUser.id}`, () => deleteUserPermanently(removingUser.id, removeConfirmEmail.trim()));
    if (result.success) {
      setRemovingUser(null);
      setRemoveConfirmEmail('');
      setEditingUser(null);
    }
  };

  const filtered = useMemo(() => safeUsers.filter((user) => {
    if (!user) return false;
    const needle = search.trim().toLowerCase();
    const matchesSearch = !needle
      || (user.fullName || '').toLowerCase().includes(needle)
      || (user.email || '').toLowerCase().includes(needle)
      || (user.requestedAddress || '').toLowerCase().includes(needle)
      || (user.role || '').toLowerCase().includes(needle);
    const matchesStatus = filterStatus === 'all'
      || user.status === filterStatus
      || (filterStatus === 'locked' && isLocked(user));
    return matchesSearch && matchesStatus;
  }), [filterStatus, search, safeUsers]);

  const pendingCount = safeUsers.filter((user) => user?.status === 'pending').length;
  const lockedCount = safeUsers.filter(isLocked).length;
  const unverifiedCount = safeUsers.filter((user) => !user?.emailVerified).length;
  const archivedCount = safeUsers.filter((user) => user?.status === 'archived').length;
  const roleChanged = Boolean(editingUser && editData.role !== editingUser.role);
  const homeownerChanged = Boolean(
    editingUser
    && editData.role === 'resident'
    && (editData.homeownerId || '') !== (editingUser.homeownerId || ''),
  );
  const accessChanged = roleChanged || homeownerChanged;
  const creatingNewHousehold = approvalHomeownerId === '__create__';
  const approvalDetailsReady = !creatingNewHousehold || Boolean(
    newHouseholdBlockLot.trim() && newHouseholdStreet.trim()
  );
  const canApproveResidentRegistration = Boolean(approvalResidentId && approvalHomeownerId && approvalDetailsReady);
  const approvalLinkableAccounts = approvingUser ? getLinkableResidentAccounts(approvingUser.id) : [];
  const approvalAddressMatchExists = approvingUser
    ? possibleHouseholdMatches(approvingUser, safeHomeowners).length > 0
    : false;
  const approvalHasHouseholdMatch = approvingUser
    ? possibleHouseholdMatches(approvingUser, safeHomeowners).some(({ homeowner }) =>
      approvalLinkableAccounts.some((account) => account.homeownerId === homeowner.id)
    )
    : false;

  return (
    <div className="user-management-page w-full max-w-none p-5 sm:p-6 xl:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Account Administration</h2>
          <p className="text-xs text-slate-500 mt-0.5">Approvals, access, verification, password controls, roles, and account history</p>
        </div>
        <button type="button" onClick={() => setShowCreateModal(true)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md transition">
          <UserPlus className="w-4 h-4" /> Create System Account
        </button>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: 'Pending approval', value: pendingCount, icon: Clock3, color: 'text-amber-400' },
          { label: 'Currently locked', value: lockedCount, icon: ShieldAlert, color: 'text-red-400' },
          { label: 'Email unverified', value: unverifiedCount, icon: MailCheck, color: 'text-sky-400' },
          { label: 'Archived accounts', value: archivedCount, icon: Archive, color: 'text-violet-400' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-slate-800 border border-slate-700 rounded-2xl p-4 flex items-center gap-3">
            <Icon className={`w-5 h-5 ${color}`} />
            <div><p className="text-lg font-bold text-slate-100">{value}</p><p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p></div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex items-center gap-3 flex-1 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700">
          <Search className="w-4 h-4 text-slate-500" />
          <input type="search" placeholder="Search by name, email, or role..." value={search} onChange={(event) => setSearch(event.target.value)} className="flex-1 bg-transparent text-xs text-slate-300 placeholder:text-slate-500 focus:outline-none" />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {['all', 'pending', 'active', 'inactive', 'rejected', 'archived', 'locked'].map((status) => (
            <button type="button" key={status} onClick={() => setFilterStatus(status)} className={`px-3 py-2 rounded-xl text-xs font-medium transition capitalize ${filterStatus === status ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'}`}>{status}</button>
          ))}
        </div>
      </div>

      <div className="bg-slate-800 border border-slate-700 rounded-2xl overflow-hidden overflow-x-auto">
        {!accountPermanentDeleteReady && <p className="border-b border-amber-700/50 bg-amber-950/20 px-5 py-3 text-xs text-amber-200">Permanent account removal requires database migration 011. Apply <code>backend/migrations/011_permanent_account_removal.sql</code> to enable it. Blocking remains available.</p>}
        <table data-responsive-table="true" className="user-management-table w-full text-xs min-w-[1180px]">
          <thead><tr className="text-left text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-700"><th className="w-[17%] px-5 py-3">Account</th><th className="w-[19%] px-5 py-3">Access</th><th className="w-[15%] px-5 py-3">Security</th><th className="w-[15%] px-5 py-3">Recent activity</th><th className="w-[34%] px-5 py-3">Account actions</th></tr></thead>
          <tbody className="divide-y divide-slate-700/50">
            {filtered.map((user) => {
              const locked = isLocked(user);
              const rowBusy = Boolean(busyAction && user?.id && busyAction.endsWith(String(user.id)));
              const householdMatches = user.role === 'resident' ? possibleHouseholdMatches(user, safeHomeowners) : [];
              const suggestedHousehold = householdMatches[0]?.homeowner || null;
              const linkedResident = user.role === 'resident' && user.homeownerId
                ? safeUsers.find((account) => account.id !== user.id && account.role === 'resident' && account.homeownerId === user.homeownerId)
                : null;
              return (
                <tr key={user.id} className="hover:bg-slate-700/30 transition align-top">
                  <td data-label="Account" className="px-5 py-4"><p className="font-medium text-slate-200">{user.fullName}</p><p className="text-slate-500 mt-1">{user.email}</p><div className="flex gap-1.5 mt-2">{roleBadge(user.role)}{statusBadge(user.status)}</div></td>
                  <td data-label="Access" className="px-5 py-4 text-slate-400 space-y-1.5"><p>{user.homeownerId ? linkedResident ? `Linked to ${linkedResident.fullName}` : 'First resident account at this address' : user.role === 'resident' ? 'No resident account linked' : 'Personnel account'}</p>{user.requestedAddress && <><p className="text-slate-500">Registered address: {user.requestedAddress}</p><p>Applying as: <strong className="capitalize text-slate-300">{user.residencyType || 'homeowner'}</strong></p>{user.residencyType === 'renter' && <p>Homeowner: {user.requestedOwnerName} · {user.requestedOwnerEmail}</p>}</>}{linkedResident && <p className="text-slate-500">Shares dues with: {linkedResident.fullName}</p>}{suggestedHousehold && !user.homeownerId && <div className="mt-2 max-w-xs border-l-2 border-amber-400 bg-amber-950/30 px-2.5 py-2 text-[10px] leading-4 text-amber-200"><p className="font-bold">Possible match for this address</p><p>{suggestedHousehold.ownerName} — {homeownerAddress(suggestedHousehold)}</p>{suggestedHousehold.linkedUserCount > 0 && <p className="mt-1 text-amber-300">Already shared by {suggestedHousehold.linkedUserCount} account{suggestedHousehold.linkedUserCount === 1 ? '' : 's'}.</p>}</div>}<p>Approved: {formatDateTime(user.approvedAt)}</p>{user.approvedByName && <p className="text-slate-500">By {user.approvedByName}</p>}</td>
                  <td data-label="Security" className="px-5 py-4 space-y-1.5"><p className={user.emailVerified ? 'text-emerald-400' : 'text-amber-400'}>{user.emailVerified ? 'Email verified' : 'Email verification required'}</p>{locked ? <p className="text-red-400">Locked until {formatDateTime(user.lockedUntil)}</p> : <p className="text-slate-500">Failed attempts: {user.failedLoginAttempts || 0}</p>}{user.forcePasswordChange && <p className="text-amber-400">Password change required</p>}</td>
                  <td data-label="Recent activity" className="px-5 py-4 text-slate-400 space-y-1.5"><p>Last login: {formatDateTime(user.lastLoginAt)}</p><p>Created: {formatDateTime(user.createdAt)}</p></td>
                  <td data-label="Actions" className="px-5 py-4">
                    <div className="account-actions flex flex-wrap items-center gap-3" aria-label={`Available actions for ${user.fullName}`}>
                      {user.status === 'pending' && user.role === 'resident' && <ActionButton title="Review email, address, and household details, then approve in one action" disabled={rowBusy || !user.emailVerified} onClick={() => openResidentApproval(user, suggestedHousehold)} className="bg-emerald-600/70 hover:bg-emerald-600"><CheckCircle className="w-3 h-3" /> Review & approve</ActionButton>}
                      {user.status === 'pending' && user.role !== 'resident' && <ActionButton title="Approve this account" disabled={rowBusy} onClick={() => withBusy(`approve-${user.id}`, () => approveUser(user.id))} className="bg-emerald-600/70 hover:bg-emerald-600"><CheckCircle className="w-3 h-3" /> Approve account</ActionButton>}
                      {user.status === 'pending' && <ActionButton title="Reject this account and record a reason" disabled={rowBusy} onClick={() => requestConfirmation({ key: `reject-${user.id}`, title: `Reject ${user.fullName}?`, description: 'This account will not be able to sign in or complete registration.', impact: 'The decision is reversible by reactivating the account, and the reason is recorded in its audit history.', confirmLabel: 'Reject account', requireReason: true, operation: (reason) => rejectUser(user.id, reason) })} className="bg-red-600/70 hover:bg-red-600"><XCircle className="w-3 h-3" /> Reject account</ActionButton>}
                      {user.status !== 'archived' && <ActionButton title={user.role === 'resident' && !user.homeownerId ? user.requestedAddress ? 'Edit account to link this resident to another approved account at the registered address.' : 'Edit account to link this resident to an existing resident account.' : 'Change account details or role'} disabled={rowBusy} onClick={() => handleEditOpen(user, !user.homeownerId ? suggestedHousehold?.id || '' : '')} className="bg-blue-600/70 hover:bg-blue-600"><Edit2 className="w-3 h-3" /> Edit account</ActionButton>}
                      {(user.status === 'inactive' || user.status === 'rejected') && <ActionButton title="Allow this account to sign in again" disabled={rowBusy} onClick={() => withBusy(`reactivate-${user.id}`, () => reactivateUser(user.id))} className="bg-emerald-600/70 hover:bg-emerald-600"><UserCheck className="w-3 h-3" /> Reactivate account</ActionButton>}
                      {user.status === 'archived' && !user.anonymizedAt && <ActionButton title="Restore this archived account" disabled={rowBusy} onClick={() => withBusy(`restore-${user.id}`, () => reactivateUser(user.id))} className="bg-emerald-700 hover:bg-emerald-600"><RotateCcw className="w-3 h-3" /> Restore account</ActionButton>}
                      {accountLifecycleReady && user.status === 'archived' && !user.anonymizedAt && <ActionButton title="Replace personal details with anonymized values" disabled={rowBusy} onClick={() => { setAnonymizingUser(user); setAnonymizeEmail(''); }} className="bg-red-800 hover:bg-red-700"><Eraser className="w-3 h-3" /> Anonymize account</ActionButton>}
                      {!user.emailVerified && user.status !== 'archived' && <ActionButton title="Send the account verification email again" disabled={rowBusy} onClick={() => withBusy(`verify-${user.id}`, () => resendUserVerification(user.id))} className="bg-sky-600/70 hover:bg-sky-600"><MailCheck className="w-3 h-3" /> Resend verification</ActionButton>}
                      {(locked || user.failedLoginAttempts > 0) && <ActionButton title="Clear the sign-in lock" disabled={rowBusy} onClick={() => withBusy(`unlock-${user.id}`, () => unlockUser(user.id))} className="bg-emerald-700 hover:bg-emerald-600"><LockOpen className="w-3 h-3" /> Unlock account</ActionButton>}
                      <ActionButton title="View this account's audit history" disabled={rowBusy} onClick={() => setHistoryUser(user)} className="bg-violet-700/80 hover:bg-violet-600"><History className="w-3 h-3" /> View history</ActionButton>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={5}><EmptyState title="No accounts match these filters" description="Try clearing the status filter or searching with a different name or email." /></td></tr>}
          </tbody>
        </table>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 w-full max-w-md space-y-5 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button type="button" onClick={() => setShowCreateModal(false)} className="absolute top-5 right-5 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            <div><h3 className="text-lg font-bold text-slate-100 flex items-center gap-2"><UserPlus className="w-5 h-5 text-blue-400" /> Create System Account</h3><p className="text-xs text-slate-400 mt-1">The initial password must be shared privately and changed at first sign-in.</p></div>
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <label className="block text-xs font-semibold text-slate-300">Account Role<select value={newUserData.role} onChange={(event) => setNewUserData({ ...newUserData, role: event.target.value, homeownerId: '', linkedResidentId: '' })} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-blue-500"><option value="admin">NHAI Administrator</option><option value="security">Security Personnel</option><option value="resident">Resident Homeowner</option></select></label>
              {newUserData.role === 'resident' && <label className="block text-xs font-semibold text-slate-300">Link to an existing resident account<select required value={newUserData.linkedResidentId} onChange={(event) => { const account = getLinkableResidentAccounts().find((item) => item.id === event.target.value); setNewUserData({ ...newUserData, linkedResidentId: event.target.value, homeownerId: account?.homeownerId || '' }); }} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-blue-500"><option value="">Choose the first resident at this address</option>{getLinkableResidentAccounts().map((account) => <option key={account.id} value={account.id}>{residentAccountLabel(account)}</option>)}</select><span className="mt-1.5 block text-[10px] font-normal leading-4 text-slate-500">This new account will share the selected resident’s dues. Use resident registration and approval for the first account at a home.</span></label>}
              <label className="block text-xs font-semibold text-slate-300">Full Name<input type="text" required value={newUserData.fullName} onChange={(event) => setNewUserData({ ...newUserData, fullName: event.target.value })} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-blue-500" /></label>
              <label className="block text-xs font-semibold text-slate-300">Email Address<input type="email" required value={newUserData.email} onChange={(event) => setNewUserData({ ...newUserData, email: event.target.value })} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-blue-500" /></label>
              <label className="block text-xs font-semibold text-slate-300">Initial Password<input type="password" required minLength={12} maxLength={128} pattern="(?=.*[A-Za-z])(?=.*\d).{12,128}" autoComplete="new-password" value={newUserData.password} onChange={(event) => setNewUserData({ ...newUserData, password: event.target.value })} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-blue-500" /></label>
              <div className="pt-2 flex gap-3"><button type="button" onClick={() => setShowCreateModal(false)} className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700">Cancel</button><button type="submit" disabled={busyAction === 'create'} className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold">Create Account</button></div>
            </form>
          </div>
        </div>
      )}

      {approvingUser && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-950/80 p-3 backdrop-blur-sm sm:items-center sm:p-5">
          <section className="my-auto max-h-[90dvh] w-full max-w-3xl space-y-5 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl sm:p-6 lg:p-8" role="dialog" aria-modal="true" aria-labelledby="resident-approval-title">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0"><h2 id="resident-approval-title" className="text-xl font-extrabold sm:text-2xl">Review resident registration</h2><p className="mt-1 max-w-2xl text-sm text-slate-600">Review the verified email and registered address. Select the first resident account at this address so both accounts can share its dues.</p></div>
              <button type="button" onClick={() => setApprovingUser(null)} className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" aria-label="Close review"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid min-w-0 gap-4 rounded-2xl border border-slate-200 bg-slate-100 p-4 sm:grid-cols-2 sm:p-5">
              <div className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-slate-600">Applicant</span><strong className="mt-1 block break-words text-slate-900">{approvingUser.fullName}</strong></div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold uppercase tracking-wide text-slate-600">Verified email</span>{approvingUser.emailVerified && <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">Verified</span>}</div>
                <strong className="mt-1 block break-all text-slate-900">{approvingUser.email}</strong>
              </div>
              <div className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-slate-600">Residency type</span><strong className="mt-1 block capitalize text-slate-900">{approvingUser.residencyType || 'Homeowner'}</strong></div>
              <div className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-slate-600">Address entered</span><strong className="mt-1 block break-words text-slate-900">{approvingUser.requestedAddress || 'No address provided'}</strong></div>
              {approvingUser.residencyType === 'renter' && <div className="min-w-0 sm:col-span-2"><span className="block text-xs font-bold uppercase tracking-wide text-slate-600">Homeowner supplied by renter</span><strong className="mt-1 block break-words text-slate-900">{approvingUser.requestedOwnerName} · {approvingUser.requestedOwnerEmail}</strong></div>}
            </div>
            <form onSubmit={approveResidentRegistration} className="space-y-5">
              <label className="block text-sm font-bold text-slate-800">Link to another resident account
                <select required value={approvalResidentId} onChange={(event) => {
                  const value = event.target.value;
                  const account = approvalLinkableAccounts.find((item) => item.id === value);
                  setApprovalResidentId(value);
                  setApprovalHomeownerId(value === '__create__' ? '__create__' : account?.homeownerId || '');
                }} className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-blue-500 focus:outline-none">
                  <option value="">Choose the first resident account at this address</option>
                  {approvingUser.residencyType !== 'renter' && !approvalAddressMatchExists && <option value="__create__">This is the first account at this address</option>}
                  {approvalLinkableAccounts.map((account) => <option key={account.id} value={account.id}>{residentAccountLabel(account)} · {safeHomeowners.find((item) => item.id === account.homeownerId)?.linkedUserCount || 0}/2 accounts</option>)}
                </select>
                {approvingUser.residencyType === 'renter' && !approvalHasHouseholdMatch && !approvalLinkableAccounts.length && <span className="mt-2 block text-sm font-normal leading-5 text-amber-800">No eligible resident account is available to link. Confirm the homeowner account is approved and has room for a second resident account.</span>}
                {approvingUser.residencyType !== 'renter' && !approvalAddressMatchExists && <span className="mt-2 block text-sm font-normal leading-5 text-slate-600">No existing account matches this address. This applicant will become the first account; a second account can later be linked to it and share its dues.</span>}
                {approvalAddressMatchExists && !approvalHasHouseholdMatch && <span className="mt-2 block text-sm font-normal leading-5 text-amber-800">An address match exists, but it has no eligible resident account to link to or has reached the two-account limit.</span>}
              </label>
              {approvalHomeownerId === '__create__' && <div className="grid gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><h3 className="text-sm font-bold text-slate-900">First resident account at this address</h3><p className="mt-1 text-xs leading-5 text-slate-600">The applicant’s verified email and registered address will establish this home’s dues record. A second resident account can later be linked to this first account.</p></div>
                <label className="block text-sm font-semibold text-slate-800">Block & lot<input required maxLength={100} value={newHouseholdBlockLot} onChange={(event) => setNewHouseholdBlockLot(event.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-blue-500 focus:outline-none" /></label>
                <label className="block text-sm font-semibold text-slate-800">Street<input required maxLength={120} value={newHouseholdStreet} onChange={(event) => setNewHouseholdStreet(event.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-blue-500 focus:outline-none" /></label>
                <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">Homeowner contact number <span className="font-normal text-slate-500">(optional)</span><input type="tel" maxLength={30} value={newHouseholdContactNumber} onChange={(event) => setNewHouseholdContactNumber(event.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-blue-500 focus:outline-none" /></label>
              </div>}
              {approvingUser.residencyType === 'renter' && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-900">Select the household whose homeowner name and email match the renter’s details. If it is not listed, add the homeowner’s master record under Homeowners’ Records first; the renter will then be linked during this approval.</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:flex-wrap sm:justify-end">
                <button type="button" onClick={() => setApprovingUser(null)} disabled={busyAction === `approve-${approvingUser.id}`} className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto">Cancel</button>
                <button type="submit" disabled={!canApproveResidentRegistration || busyAction === `approve-${approvingUser.id}`} className={`min-h-12 w-full rounded-xl px-5 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed sm:w-auto ${canApproveResidentRegistration ? 'bg-emerald-600 text-white hover:bg-emerald-500' : 'border border-slate-300 bg-slate-200 text-slate-600'}`}>{busyAction === `approve-${approvingUser.id}` ? 'Approving…' : approvalHomeownerId === '__create__' ? 'Create first account & approve' : 'Approve & link accounts'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="edit-account-dialog relative max-h-[90vh] w-full max-w-5xl space-y-6 overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl sm:p-8">
            <button type="button" onClick={() => setEditingUser(null)} className="absolute top-5 right-5 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            <div className="pr-10"><h3 className="flex items-center gap-2 text-lg font-bold text-slate-100"><Edit2 className="h-5 w-5 text-blue-400" /> Edit Account</h3><p className="mt-1 text-sm text-slate-400">Update {editingUser.fullName}</p></div>
            <form onSubmit={handleEditSubmit} className="space-y-6">
              <div className="grid gap-7 lg:grid-cols-[minmax(0,1.55fr)_minmax(17rem,0.8fr)]">
                <div className="grid content-start gap-5 sm:grid-cols-2">
                  <label className="block text-sm font-semibold text-slate-300">Role<select value={editData.role} onChange={(event) => { const role = event.target.value; setEditData({ ...editData, role, homeownerId: role === 'resident' ? editData.homeownerId : '', linkedResidentId: role === 'resident' ? editData.linkedResidentId : '' }); setRoleChangeConfirmed(false); }} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"><option value="admin">NHAI Administrator</option><option value="security">Security Personnel</option><option value="resident">Resident Homeowner</option></select></label>
                  <label className="block text-sm font-semibold text-slate-300">Full Name<input type="text" required value={editData.fullName} onChange={(event) => setEditData({ ...editData, fullName: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-200 focus:border-blue-500 focus:outline-none" /></label>
                  <label className="block text-sm font-semibold text-slate-300 sm:col-span-2">Email Address<input type="email" required value={editData.email} onChange={(event) => setEditData({ ...editData, email: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-200 focus:border-blue-500 focus:outline-none" /></label>
                  {editData.role === 'resident' && !(editingUser.status === 'pending' && editingUser.requestedAddress) && <label className="block text-sm font-semibold text-slate-300 sm:col-span-2">Link to another resident account <span className="font-normal text-slate-500">(optional)</span><select value={editData.linkedResidentId} onChange={(event) => {
                    const value = event.target.value;
                    const account = getLinkableResidentAccounts(editingUser.id, editData.homeownerId).find((item) => item.id === value);
                    setEditData({
                      ...editData,
                      linkedResidentId: value,
                      homeownerId: value === '__self__' ? (editingUser.homeownerId || '') : account?.homeownerId || '',
                    });
                    setRoleChangeConfirmed(false);
                  }} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"><option value="">No linked resident account</option>{editingUser.homeownerId && <option value="__self__">Keep this account’s existing dues record — {safeHomeowners.find((item) => item.id === editingUser.homeownerId) ? homeownerAddress(safeHomeowners.find((item) => item.id === editingUser.homeownerId)) : 'address unavailable'}</option>}{getLinkableResidentAccounts(editingUser.id, editData.homeownerId).map((account) => <option key={account.id} value={account.id}>{residentAccountLabel(account)}</option>)}</select><span className="mt-1.5 block text-xs font-normal leading-5 text-slate-500">Select the resident account to share dues with. The two accounts will use the same household dues record; a maximum of two resident accounts can share it.</span></label>}
                  {accessChanged && <label className="flex gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 sm:col-span-2"><input type="checkbox" checked={roleChangeConfirmed} onChange={(event) => setRoleChangeConfirmed(event.target.checked)} className="mt-1" /><span>I confirm this access change. {roleChanged && <>The role will change from <strong>{editingUser.role}</strong> to <strong>{editData.role}</strong>. </>}{homeownerChanged && <>This resident will share the selected resident account’s dues record. </>}Permissions and resident data access may change immediately.</span></label>}
                </div>
                {editingUser.id !== currentUser?.id && !['rejected', 'archived'].includes(editingUser.status) && <div className="flex flex-col gap-3 lg:pl-3">
                  {!editingUser.forcePasswordChange && <ActionButton title="Require a new password at the next sign-in" disabled={busyAction === `reset-${editingUser.id}`} onClick={() => requestConfirmation({ key: `reset-${editingUser.id}`, title: `Require a password change for ${editingUser.fullName}?`, description: 'The user can continue only after setting a new private password at their next sign-in.', impact: 'This does not reveal or replace the current password.', confirmLabel: 'Require password change', tone: 'warning', operation: async () => { const result = await forceUserPasswordReset(editingUser.id); if (result?.success) setEditingUser(null); return result; } })} className="edit-account-action w-full justify-start bg-amber-700 hover:bg-amber-600"><KeyRound className="h-4 w-4" /> Require password change</ActionButton>}
                  {editingUser.status === 'active' && <ActionButton title="Temporarily prevent this account from signing in" disabled={busyAction === `deactivate-${editingUser.id}`} onClick={() => requestConfirmation({ key: `deactivate-${editingUser.id}`, title: `Block ${editingUser.fullName}'s account?`, description: 'This temporarily prevents sign-in. The account and its household link remain in the system.', impact: 'You can reactivate this account later. Choose Remove account to archive it instead.', confirmLabel: 'Block account', requireReason: true, operation: async (reason) => { const result = await deactivateUser(editingUser.id, reason); if (result?.success) setEditingUser(null); return result; } })} className="edit-account-action w-full justify-start bg-slate-600 text-white hover:bg-slate-500"><UserX className="h-4 w-4" /> Block sign-in</ActionButton>}
                  {editingUser.id !== currentUser?.id && <ActionButton title={!accountPermanentDeleteReady ? 'Apply database migration 011 to enable permanent account removal.' : 'Permanently delete this account.'} disabled={!accountPermanentDeleteReady || busyAction === `delete-${editingUser.id}`} onClick={() => { setRemovingUser(editingUser); setRemoveConfirmEmail(''); }} className="edit-account-action mt-auto w-full justify-start bg-red-700 hover:bg-red-600 disabled:bg-slate-200 disabled:text-slate-500"><Trash2 className="h-4 w-4" /> Remove account</ActionButton>}
                </div>}
              </div>
              <div className="flex justify-end gap-3 pt-1">
                <button type="button" onClick={() => setEditingUser(null)} className="min-h-12 min-w-28 rounded-xl border border-slate-600 bg-slate-800 px-5 py-3 text-sm font-semibold text-slate-300 hover:bg-slate-700">Cancel</button>
                <button type="submit" disabled={(accessChanged && !roleChangeConfirmed) || busyAction === `edit-${editingUser.id}`} className="min-h-12 min-w-36 rounded-xl bg-blue-600 px-7 py-3 text-base font-bold text-white shadow-md shadow-blue-950/20 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative max-h-[92vh] w-full max-w-5xl space-y-6 overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl sm:p-8">
            <button type="button" onClick={() => setHistoryUser(null)} className="absolute top-5 right-5 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            <div><h3 className="text-lg font-bold text-slate-100 flex items-center gap-2"><History className="w-5 h-5 text-violet-400" /> Account History</h3><p className="text-xs text-slate-400 mt-1">{historyUser.fullName} · {historyUser.email}</p></div>
            <div className="grid sm:grid-cols-3 gap-3 text-xs"><div className="p-3 rounded-xl bg-slate-800 border border-slate-700"><p className="text-slate-500">Created</p><p className="text-slate-200 mt-1">{formatDateTime(historyUser.createdAt)}</p></div><div className="p-3 rounded-xl bg-slate-800 border border-slate-700"><p className="text-slate-500">Approved</p><p className="text-slate-200 mt-1">{formatDateTime(historyUser.approvedAt)}</p></div><div className="p-3 rounded-xl bg-slate-800 border border-slate-700"><p className="text-slate-500">Last login</p><p className="text-slate-200 mt-1">{formatDateTime(historyUser.lastLoginAt)}</p></div></div>
            <div className="space-y-2">
              {(historyUser.history || []).map((entry) => <div key={entry.id} className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 flex gap-3"><div className="w-2 h-2 rounded-full bg-violet-400 mt-1.5 shrink-0" /><div className="min-w-0 flex-1"><div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1"><p className="text-xs font-semibold text-slate-200">{HISTORY_LABELS[entry.action] || entry.action}</p><p className="text-[10px] text-slate-500">{formatDateTime(entry.createdAt)}</p></div><p className="text-[10px] text-slate-500 mt-1">By {entry.actorName || 'System / self-service'}{historyDetail(entry) ? ` · ${historyDetail(entry)}` : ''}</p></div></div>)}
              {(historyUser.history || []).length === 0 && <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-700 rounded-xl">No audit events recorded for this account yet.</div>}
            </div>
          </div>
        </div>
      )}
      {anonymizingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
          <section className="w-full max-w-lg rounded-3xl border border-red-900/70 bg-slate-900 p-6 shadow-2xl" role="alertdialog" aria-modal="true" aria-labelledby="anonymize-title">
            <div className="flex items-start gap-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-950 text-red-400"><Eraser className="h-5 w-5" /></span><div><h2 id="anonymize-title" className="text-lg font-bold text-slate-100">Permanently anonymize this account?</h2><p className="mt-1 text-sm leading-5 text-slate-400">Personal account details and notification content will be replaced. Operational records remain for association accounting and audit purposes.</p></div></div>
            <div className="mt-4 rounded-xl border border-red-900/60 bg-red-950/30 p-3 text-sm leading-5 text-red-200"><strong>This cannot be reversed.</strong> Restoring this account will no longer be possible.</div>
            <label className="mt-5 block text-sm font-bold text-slate-300">Type <span className="text-slate-100">{anonymizingUser.email}</span> to confirm<input type="email" autoFocus value={anonymizeEmail} onChange={(event) => setAnonymizeEmail(event.target.value)} className="ui-input mt-2" placeholder="Account email" /></label>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setAnonymizingUser(null)} disabled={busyAction === `anonymize-${anonymizingUser.id}`} className="ui-button border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700">Cancel</button><button type="button" disabled={anonymizeEmail.trim().toLowerCase() !== anonymizingUser.email.toLowerCase() || busyAction === `anonymize-${anonymizingUser.id}`} onClick={async () => { const result = await withBusy(`anonymize-${anonymizingUser.id}`, () => anonymizeUser(anonymizingUser.id, anonymizeEmail.trim())); if (result.success) setAnonymizingUser(null); }} className="ui-button bg-red-600 text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-500">{busyAction === `anonymize-${anonymizingUser.id}` ? 'Anonymizing…' : 'Anonymize permanently'}</button></div>
          </section>
        </div>
      )}
      {removingUser && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
          <section className="w-full max-w-lg rounded-3xl border border-red-300 bg-white p-6 text-slate-900 shadow-2xl" role="alertdialog" aria-modal="true" aria-labelledby="remove-account-title">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-700"><Trash2 className="h-5 w-5" /></span>
              <div className="min-w-0"><h2 id="remove-account-title" className="text-lg font-bold text-slate-950">Permanently delete this account?</h2><p className="mt-1 text-sm leading-5 text-slate-700">This cannot be undone. The account, sign-in details, notifications, and account-specific audit history will be deleted.</p></div>
            </div>
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm leading-5 text-amber-950"><strong>Household records are preserved.</strong> Dues, payments, vehicles, concerns, and other association records remain, with this account’s identifying link removed.</div>
            <form onSubmit={handlePermanentRemoval}>
              <label className="mt-5 block text-sm font-bold text-slate-800">Type <span className="text-red-700">{removingUser.email}</span> to confirm
                <input type="email" autoFocus autoComplete="off" required value={removeConfirmEmail} onChange={(event) => setRemoveConfirmEmail(event.target.value)} className="mt-2 block w-full rounded-xl border border-slate-400 bg-white px-4 py-3 text-base text-slate-950 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" placeholder="Account email" />
              </label>
              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => { setRemovingUser(null); setRemoveConfirmEmail(''); }} disabled={busyAction === `delete-${removingUser.id}`} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={removeConfirmEmail.trim().toLowerCase() !== removingUser.email.toLowerCase() || busyAction === `delete-${removingUser.id}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">{busyAction === `delete-${removingUser.id}` ? 'Deleting account…' : 'Permanently delete account'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      <ConfirmDialog open={Boolean(confirmation)} title={confirmation?.title} description={confirmation?.description} impact={confirmation?.impact} confirmLabel={confirmation?.confirmLabel} tone={confirmation?.tone || 'danger'} requireReason={confirmation?.requireReason} reason={confirmationReason} onReasonChange={setConfirmationReason} busy={busyAction === confirmation?.key} onCancel={() => !busyAction && setConfirmation(null)} onConfirm={runConfirmedAction} />
    </div>
  );
};
