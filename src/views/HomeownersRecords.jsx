import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Home, ChevronDown, ChevronUp, Search, Plus, Edit2, X, Users, Link2, MapPin, Unlink } from 'lucide-react';
import { ConfirmDialog, EmptyState, PageHeader, StatCard } from '../components/ui/Primitives';

const EMPTY_RECORD = {
  ownerName: '', blockLot: '', street: '', contactNumber: '', email: '', occupantsText: '',
};

export const HomeownersRecords = () => {
  const { users, homeowners, vehicles, dues, stickerRenewals, addHomeownerRecord, updateHomeownerRecord, editUser, showToast } = useApp();
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [recordForm, setRecordForm] = useState(EMPTY_RECORD);
  const [selectedHouseholds, setSelectedHouseholds] = useState({});
  const [linkingResident, setLinkingResident] = useState(null);
  const [createForResidentId, setCreateForResidentId] = useState(null);
  const [unlinkTarget, setUnlinkTarget] = useState(null);

  const unlinkedResidents = users.filter(user =>
    user.role === 'resident' && !user.homeownerId && !['archived', 'rejected'].includes(user.status)
    && !(user.status === 'pending' && user.requestedAddress)
  );

  const openCreate = () => {
    setCreateForResidentId(null);
    setEditingRecord('new');
    setRecordForm(EMPTY_RECORD);
  };

  const openCreateForResident = (resident) => {
    const addressParts = String(resident.requestedAddress || '').split(',').map(part => part.trim()).filter(Boolean);
    setCreateForResidentId(resident.id);
    setEditingRecord('new');
    setRecordForm({
      ...EMPTY_RECORD,
      ownerName: resident.fullName || '',
      blockLot: addressParts.shift() || '',
      street: addressParts.join(', '),
      email: resident.email || '',
    });
  };

  const openEdit = (homeowner) => {
    setCreateForResidentId(null);
    setEditingRecord(homeowner.id);
    setRecordForm({
      ownerName: homeowner.ownerName,
      blockLot: homeowner.blockLot,
      street: homeowner.street,
      contactNumber: homeowner.contactNumber,
      email: homeowner.email,
      occupantsText: (homeowner.occupants || [])
        .map(occupant => `${occupant.fullName} | ${occupant.relationship}`)
        .join('\n'),
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const occupants = recordForm.occupantsText.split('\n').map(line => line.trim()).filter(Boolean).map((line) => {
      const [fullName, ...relationshipParts] = line.split('|');
      return { fullName: fullName.trim(), relationship: relationshipParts.join('|').trim() };
    });
    if (occupants.some(occupant => !occupant.fullName || !occupant.relationship)) return;
    const payload = { ...recordForm, occupants };
    delete payload.occupantsText;
    const result = editingRecord === 'new'
      ? await addHomeownerRecord(payload)
      : await updateHomeownerRecord(editingRecord, payload);
    if (!result.success) return;

    if (editingRecord === 'new' && createForResidentId) {
      const resident = users.find(user => user.id === createForResidentId);
      if (resident) {
        const linkResult = await editUser(resident.id, {
          fullName: resident.fullName,
          email: resident.email,
          role: 'resident',
          homeownerId: result.id,
          confirmAccessChange: true,
        });
        if (!linkResult.success) {
          setEditingRecord(null);
          setCreateForResidentId(null);
          showToast('The homeowner record was created, but the resident could not be linked. Select the new record from the address request list to finish.', 'warning');
          return;
        }
      }
    }
    setEditingRecord(null);
    setCreateForResidentId(null);
  };

  const handleLinkResident = async (resident) => {
    const homeownerId = selectedHouseholds[resident.id];
    if (!homeownerId) {
      showToast('Choose the matching homeowner record first.', 'warning');
      return;
    }
    setLinkingResident(resident.id);
    const result = await editUser(resident.id, {
      fullName: resident.fullName,
      email: resident.email,
      role: 'resident',
      homeownerId,
      confirmAccessChange: true,
    });
    if (result.success) {
      setSelectedHouseholds(current => {
        const next = { ...current };
        delete next[resident.id];
        return next;
      });
    }
    setLinkingResident(null);
  };

  const handleUnlinkResident = async () => {
    if (!unlinkTarget) return;
    const { resident } = unlinkTarget;
    setLinkingResident(resident.id);
    const result = await editUser(resident.id, {
      fullName: resident.fullName,
      email: resident.email,
      role: 'resident',
      homeownerId: '',
      confirmAccessChange: true,
    });
    setLinkingResident(null);
    if (result.success) setUnlinkTarget(null);
  };

  const filtered = homeowners.filter(h =>
    h.ownerName.toLowerCase().includes(search.toLowerCase()) ||
    h.blockLot.toLowerCase().includes(search.toLowerCase()) ||
    h.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Community records" title="Homeowners' Master Records" description="The authoritative registry for resident services and association records." actions={<button type="button" onClick={openCreate} className="ui-button bg-blue-600 text-white hover:bg-blue-500">
          <Plus className="w-4 h-4" /> Add Homeowner
        </button>} />

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-3"><StatCard label="Total homeowners" value={homeowners.length} icon={Home} tone="blue" /><StatCard label="Good standing" value={homeowners.filter(h => !h.restricted).length} detail="No service restrictions" icon={Home} tone="emerald" /><StatCard label="Restricted" value={homeowners.filter(h => h.restricted).length} detail="Outstanding attention" icon={Home} tone="amber" /></div>

      <section className="space-y-4" aria-labelledby="unlinked-residents-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="unlinked-residents-heading" className="flex items-center gap-2 text-base font-bold text-slate-100"><Users className="h-5 w-5 text-blue-400" />Resident address requests</h3>
            <p className="mt-1 text-xs leading-5 text-slate-400">Review the resident’s submitted address, select the matching household, then accept and link the request.</p>
          </div>
          <span className="rounded-full bg-amber-950 px-3 py-1 text-xs font-semibold text-amber-300">{unlinkedResidents.length} awaiting review</span>
        </div>
        {unlinkedResidents.length ? <div className="divide-y divide-slate-700 rounded-2xl border border-slate-700 bg-slate-800">
          {unlinkedResidents.map(resident => (
            <article key={resident.id} className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(250px,0.8fr)_auto] lg:items-center">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-100">{resident.fullName}</p>
                <p className="truncate text-xs text-slate-400">{resident.email}</p>
                <p className="mt-2 flex items-start gap-2 text-xs leading-5 text-slate-300"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" /><span>{resident.requestedAddress || <span className="italic text-amber-300">No address submitted yet. Ask the resident to add it from My Vehicles.</span>}</span></p>
              </div>
              <label className="block min-w-0">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Link to homeowner record</span>
                <select value={selectedHouseholds[resident.id] || ''} onChange={event => setSelectedHouseholds(current => ({ ...current, [resident.id]: event.target.value }))}
                  className="min-h-10 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none">
                  <option value="">{homeowners.length ? 'Select a matching household…' : 'No household records yet'}</option>
                  {homeowners.map(homeowner => <option key={homeowner.id} value={homeowner.id}>{homeowner.ownerName} — {homeowner.blockLot}, {homeowner.street}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap gap-2 lg:justify-end">
                <button type="button" disabled={!selectedHouseholds[resident.id] || linkingResident === resident.id} onClick={() => handleLinkResident(resident)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
                  <Link2 className="h-4 w-4" />{linkingResident === resident.id ? 'Accepting…' : 'Accept & link'}
                </button>
                <button type="button" onClick={() => openCreateForResident(resident)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-600 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-blue-400 hover:bg-slate-700">
                  <Plus className="h-4 w-4" />Create & link household
                </button>
              </div>
            </article>
          ))}
        </div> : <p className="rounded-xl border border-slate-700 px-4 py-3 text-sm text-slate-400">All active resident accounts are linked to a homeowner record.</p>}
      </section>

      {/* Search */}
      <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700">
        <Search className="w-4 h-4 text-slate-500" />
        <input type="text" placeholder="Search by owner name, block/lot, or email..." value={search} onChange={e => setSearch(e.target.value)}
          className="flex-1 bg-transparent text-xs text-slate-300 placeholder:text-slate-500 focus:outline-none" />
      </div>

      {/* Records */}
      <div className="space-y-3">
        {filtered.map(h => {
          const isExpanded = expanded === h.id;
          const myVehicles = vehicles.filter(v => v.homeownerId === h.id);
          const myDues = dues.filter(d => d.homeownerId === h.id);
          const myRenewals = stickerRenewals.filter(r => r.homeownerId === h.id);
          const unpaidDues = myDues.filter(d => d.status === 'unpaid');
          const balance = unpaidDues.reduce((sum, d) => sum + (d.balanceDue ?? d.amountDue + d.penaltyAmount), 0);

          return (
            <div key={h.id} className="bg-slate-800 border border-slate-700 rounded-2xl overflow-hidden">
              <button
                className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-700/30 transition text-left"
                onClick={() => setExpanded(isExpanded ? null : h.id)}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-900/60 flex items-center justify-center shrink-0">
                    <Home className="w-5 h-5 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-100">{h.ownerName}</span>
                      {h.restricted && <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-400 font-semibold">RESTRICTED</span>}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{h.blockLot} · {h.street}</div>
                    <div className="text-[11px] text-slate-500">{h.email} · {h.contactNumber}</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-sm font-bold ${balance > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                    {balance > 0 ? `₱${balance.toLocaleString()} owed` : 'Dues settled'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{myVehicles.length} vehicle(s) · {(h.occupants || []).length} occupant(s)</div>
                </div>
                {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />}
              </button>

              {isExpanded && (
                <div className="border-t border-slate-700 px-5 py-4 space-y-4">
                  <div className="flex justify-end">
                    <button onClick={() => openEdit(h)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/70 hover:bg-blue-600 text-white text-[10px] font-bold transition">
                      <Edit2 className="w-3 h-3" /> Edit Record
                    </button>
                  </div>
                  {/* Linked resident accounts */}
                  <div>
                    <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500"><Users className="h-3.5 w-3.5" />Linked Resident Accounts</div>
                    {(h.linkedUsers || []).length === 0 ? (
                      <div className="text-xs text-slate-600">No resident accounts are linked to this household.</div>
                    ) : (
                      <div className="divide-y divide-slate-700/70">
                        {h.linkedUsers.map(resident => (
                          <div key={resident.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-200">{resident.fullName}</p>
                              <p className="truncate text-[11px] text-slate-500">{resident.email}</p>
                            </div>
                            <button type="button" disabled={linkingResident === resident.id} onClick={() => setUnlinkTarget({ resident, homeowner: h })} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-800/70 px-3 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-950/50 disabled:opacity-50">
                              <Unlink className="h-3.5 w-3.5" />Remove from household
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {/* Occupants */}
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Household Occupants</div>
                    {(h.occupants || []).length === 0 ? (
                      <div className="text-xs text-slate-600">No occupants recorded.</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {h.occupants.map(o => (
                          <div key={o.id} className="px-3 py-1.5 rounded-xl bg-slate-700 text-xs">
                            <span className="text-slate-200 font-medium">{o.fullName}</span>
                            <span className="text-slate-500 ml-1.5">({o.relationship})</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Vehicles */}
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Registered Vehicles</div>
                    {myVehicles.length === 0 ? (
                      <div className="text-xs text-slate-600">No vehicles recorded.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {myVehicles.map(v => (
                          <div key={v.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-700/60 text-xs">
                            <span className="text-slate-200">{v.makeModel} · {v.plateNumber} · {v.color}</span>
                            <span className={`text-[10px] font-semibold ${v.approvalStatus === 'approved' ? 'text-emerald-400' : 'text-amber-400'}`}>{v.approvalStatus}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Dues Summary */}
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Dues Summary</div>
                    <div className="flex gap-3 flex-wrap">
                      <span className="text-xs px-2 py-1 rounded-lg bg-emerald-900/40 text-emerald-400">{myDues.filter(d => d.status === 'paid').length} paid months</span>
                      <span className="text-xs px-2 py-1 rounded-lg bg-red-900/40 text-red-400">{unpaidDues.length} unpaid months</span>
                      <span className="text-xs px-2 py-1 rounded-lg bg-slate-700 text-slate-400">{myRenewals.length} sticker renewal(s)</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && <div className="rounded-2xl border border-dashed border-slate-700"><EmptyState icon={Home} title="No homeowner records found" description="Try another name, block and lot, or email address." /></div>}
      </div>

      {editingRecord && (
        <div className="ui-modal-backdrop" role="presentation">
          <form onSubmit={handleSave} className="ui-modal relative max-h-[92vh] max-w-5xl space-y-6 overflow-y-auto p-6 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="homeowner-form-title">
            <button type="button" onClick={() => setEditingRecord(null)} className="absolute top-5 right-5 text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
            <div className="pr-10">
              <h3 id="homeowner-form-title" className="text-2xl font-bold text-slate-100">{editingRecord === 'new' ? 'Add Homeowner Record' : 'Edit Homeowner Record'}</h3>
              <p className="mt-2 text-base leading-7 text-slate-500">Use the exact registered email and block/lot so resident self-registration can be matched securely.</p>
              {createForResidentId && <p className="mt-2 text-base text-blue-700">This record will be linked to {users.find(user => user.id === createForResidentId)?.fullName} after it is saved.</p>}
            </div>
            <div className="grid gap-7 lg:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
              <div className="grid content-start gap-5 sm:grid-cols-2">
                {[
                  ['ownerName', 'Owner Name'], ['blockLot', 'Block & Lot'], ['street', 'Street'],
                  ['contactNumber', 'Contact Number'], ['email', 'Email Address'],
                ].map(([key, label]) => (
                  <label key={key} className={key === 'email' ? 'sm:col-span-2' : ''}>
                    <span className="mb-2 block text-base font-semibold text-slate-700">{label}</span>
                    <input type={key === 'email' ? 'email' : 'text'} required value={recordForm[key]}
                      onChange={event => setRecordForm({ ...recordForm, [key]: event.target.value })}
                      className="ui-input min-h-14 text-base" />
                  </label>
                ))}
              </div>
              <label className="block rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <span className="mb-2 block text-base font-bold text-slate-700">Household Occupants</span>
                <textarea rows={8} value={recordForm.occupantsText}
                  onChange={event => setRecordForm({ ...recordForm, occupantsText: event.target.value })}
                  placeholder={'One per line: Full Name | Relationship\nExample: Maria Dela Cruz | Spouse'}
                  className="ui-input resize-y text-base leading-7" />
                <span className="mt-2 block text-sm leading-6 text-slate-500">Every non-empty line must contain a name, a vertical bar, and a relationship.</span>
              </label>
            </div>
            <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setEditingRecord(null)} className="min-h-12 min-w-32 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="submit" className="min-h-12 min-w-40 rounded-xl bg-blue-700 px-6 py-3 text-base font-bold text-white hover:bg-blue-800">Save Record</button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(unlinkTarget)}
        title="Remove this resident from the household?"
        description={unlinkTarget ? `${unlinkTarget.resident.fullName} (${unlinkTarget.resident.email}) will no longer be linked to ${unlinkTarget.homeowner.ownerName} at ${unlinkTarget.homeowner.blockLot}.` : ''}
        impact="The resident account and the household’s existing records will remain. The resident will need to be linked to a household again to submit new resident records."
        confirmLabel="Remove resident link"
        busy={Boolean(unlinkTarget && linkingResident === unlinkTarget.resident.id)}
        onCancel={() => setUnlinkTarget(null)}
        onConfirm={handleUnlinkResident}
      />
    </div>
  );
};
