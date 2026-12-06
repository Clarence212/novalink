import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Plus, X, Car, CheckCircle, XCircle, MapPin, Info, Search } from 'lucide-react';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui/Primitives';

const statusBadge = (status) => {
  const styles = { pending: 'border-amber-200 bg-amber-50 text-amber-800', approved: 'border-emerald-200 bg-emerald-50 text-emerald-800', rejected: 'border-red-200 bg-red-50 text-red-800' };
  const labels = { pending: 'Awaiting review', approved: 'Approved', rejected: 'Needs changes' };
  return <span className={`inline-flex rounded-full border px-3 py-1.5 text-sm font-bold ${styles[status] || 'border-slate-200 bg-slate-100 text-slate-700'}`}>{labels[status] || status}</span>;
};

export const VehicleManagement = () => {
  const { currentUser, currentHomeowner, vehicles, homeowners, submitVehicle, reviewVehicle, requestHomeownerAddress } = useApp();
  const isAdmin = currentUser?.role === 'admin';

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ vehicleType: 'Sedan', makeModel: '', plateNumber: '', color: '' });
  const [requestedAddress, setRequestedAddress] = useState(currentUser?.requestedAddress || '');
  const [addressSubmitted, setAddressSubmitted] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [vehicleSearch, setVehicleSearch] = useState('');

  const myVehicles = isAdmin
    ? vehicles
    : vehicles.filter(v => v.homeownerId === currentHomeowner?.id);
  const normalizedVehicleSearch = vehicleSearch.trim().toLocaleLowerCase();
  const displayedVehicles = !normalizedVehicleSearch
    ? myVehicles
    : myVehicles.filter((vehicle) => {
      const homeowner = homeowners.find((record) => record.id === vehicle.homeownerId);
      const searchableDetails = [
        vehicle.vehicleType, vehicle.makeModel, vehicle.plateNumber, vehicle.color,
        homeowner?.ownerName, homeowner?.email, homeowner?.blockLot, homeowner?.street,
        homeowner?.contactNumber, homeowner?.phone,
      ].filter(Boolean).join(' ').toLocaleLowerCase();
      return searchableDetails.includes(normalizedVehicleSearch);
    });
  const approvedCount = myVehicles.filter((vehicle) => vehicle.approvalStatus === 'approved').length;
  const pendingCount = myVehicles.filter((vehicle) => vehicle.approvalStatus === 'pending').length;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const result = await submitVehicle(form);
    if (result.success) {
      setForm({ vehicleType: 'Sedan', makeModel: '', plateNumber: '', color: '' });
      setShowForm(false);
    }
  };

  const handleAddressSubmit = async (event) => {
    event.preventDefault();
    const result = await requestHomeownerAddress(requestedAddress.trim());
    if (result.success) setAddressSubmitted(true);
  };

  const vehicleTypes = ['Sedan', 'SUV', 'Pickup Truck', 'Van', 'Motorcycle', 'Other'];

  const confirmReview = async () => {
    if (!confirmation) return;
    setBusy(true);
    await reviewVehicle(confirmation.vehicle.id, confirmation.status);
    setBusy(false);
    setConfirmation(null);
  };

  return (
    <div className="resident-feature-page mx-auto max-w-7xl space-y-7 p-5 sm:p-8">
      <PageHeader
        eyebrow="Community records"
        title={isAdmin ? 'Vehicle Records' : 'My Vehicles'}
        description={isAdmin ? 'Review submitted vehicle information and approve it for master-record inclusion.' : currentHomeowner ? 'Submit vehicle information for NHAI approval.' : 'Add your household address for NHAI review before registering a vehicle.'}
        actions={!isAdmin && currentHomeowner && (
          <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
            <Plus className="w-4 h-4" /> Add Vehicle
          </button>
        )}
      />

      <div className="vehicle-record-search flex min-h-14 w-full items-center gap-3 rounded-2xl border border-blue-200 bg-white px-4 py-2 shadow-sm sm:px-5" role="search">
        <Search className="h-6 w-6 shrink-0 text-blue-700" aria-hidden="true" />
        <input type="search" value={vehicleSearch} onChange={(event) => setVehicleSearch(event.target.value)} placeholder="Search by resident name, email, address, vehicle, or plate" aria-label="Search vehicle records by resident or vehicle information" className="min-w-0 flex-1 border-0 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-500" />
        {vehicleSearch && <button type="button" onClick={() => setVehicleSearch('')} className="min-h-10 shrink-0 rounded-lg px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50" aria-label="Clear vehicle search">Clear</button>}
        <span className="hidden shrink-0 border-l border-slate-200 pl-4 text-sm font-semibold text-slate-600 sm:inline">{displayedVehicles.length} {displayedVehicles.length === 1 ? 'match' : 'matches'}</span>
      </div>

      {!isAdmin && <section className="resident-feature-banner flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div className="flex items-start gap-4"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-blue-700 shadow-sm"><Car className="h-7 w-7" /></span><div><h2 className="text-xl font-extrabold text-slate-900">Your household vehicles</h2><p className="mt-1 max-w-2xl text-base leading-7 text-slate-700">Review each vehicle’s registration status. Approved vehicles can request a sticker renewal.</p></div></div>
        <div className="grid grid-cols-3 gap-2 sm:min-w-[320px] sm:gap-3"><div className="rounded-2xl border border-white/80 bg-white/85 p-3 sm:p-4"><p className="text-sm font-semibold text-slate-600">Vehicles</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{myVehicles.length}</p></div><div className="rounded-2xl border border-white/80 bg-white/85 p-3 sm:p-4"><p className="text-sm font-semibold text-slate-600">Approved</p><p className="mt-1 text-2xl font-extrabold text-emerald-800">{approvedCount}</p></div><div className="rounded-2xl border border-white/80 bg-white/85 p-3 sm:p-4"><p className="text-sm font-semibold text-slate-600">In review</p><p className="mt-1 text-2xl font-extrabold text-amber-800">{pendingCount}</p></div></div>
      </section>}

      {!isAdmin && !currentHomeowner && (
        <section className="resident-feature-panel overflow-hidden" aria-labelledby="household-address-heading">
          <div className="border-b border-blue-100 bg-gradient-to-r from-blue-50 to-white px-5 py-5 sm:px-7">
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700"><MapPin className="h-6 w-6" /></span>
            <div className="min-w-0 flex-1">
              <h3 id="household-address-heading" className="text-xl font-extrabold text-slate-900">Confirm your household address</h3>
              <p className="mt-1 text-base leading-7 text-slate-700">NHAI must link your account to a verified household before you can register a vehicle.</p>
            </div>
          </div>
          </div>
          <div className="p-5 sm:p-7">
              {currentUser?.requestedAddress && <p className="mb-4 rounded-xl bg-blue-50 px-4 py-3 text-base text-blue-900">Address on file: <span className="font-bold">{currentUser.requestedAddress}</span></p>}
              <form onSubmit={handleAddressSubmit} className="flex flex-col gap-4 sm:flex-row sm:items-end">
                <label className="min-w-0 flex-1">
                  <span className="mb-2 block text-base font-bold text-slate-800">Block, lot, and street</span>
                  <input
                    type="text"
                    required
                    maxLength={190}
                    autoComplete="street-address"
                    placeholder="Example: Block 5, Lot 12, Rose Street"
                    value={requestedAddress}
                    onChange={(event) => setRequestedAddress(event.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200"
                  />
                </label>
                <button type="submit" className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-300">
                  {addressSubmitted || currentUser?.requestedAddress ? 'Update address' : 'Send address for review'}
                </button>
              </form>
              {(addressSubmitted || currentUser?.requestedAddress) && <p className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-base leading-7 text-emerald-900" role="status"><Info className="mt-1 h-5 w-5 shrink-0" />Address received. NHAI will verify and link it to your household record before vehicle registration is enabled.</p>}
          </div>
        </section>
      )}

      {}
      {!isAdmin && showForm && (
        <div className="resident-feature-panel p-5 sm:p-7">
          <div className="flex items-center justify-between mb-4">
            <div><p className="ui-eyebrow">Vehicle registration</p><h3 className="text-xl font-extrabold text-slate-900">Add a vehicle</h3></div>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Close vehicle form"><X className="h-5 w-5" /></button>
          </div>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-base font-bold text-slate-700">Vehicle type</label>
              <select value={form.vehicleType} onChange={e => setForm({ ...form, vehicleType: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100">
                {vehicleTypes.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-2 block text-base font-bold text-slate-700">Make / model</label>
              <input type="text" required value={form.makeModel} onChange={e => setForm({ ...form, makeModel: e.target.value })}
                placeholder="e.g. Toyota Vios 2022" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </div>
            <div>
              <label className="mb-2 block text-base font-bold text-slate-700">Plate number</label>
              <input type="text" required value={form.plateNumber} onChange={e => setForm({ ...form, plateNumber: e.target.value })}
                placeholder="e.g. ABC 1234" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </div>
            <div>
              <label className="mb-2 block text-base font-bold text-slate-700">Color</label>
              <input type="text" required value={form.color} onChange={e => setForm({ ...form, color: e.target.value })}
                placeholder="e.g. White" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </div>
            <div className="flex flex-wrap gap-3 pt-1 sm:col-span-2">
              <button type="submit" className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white transition hover:bg-blue-800">Submit for review</button>
              <button type="button" onClick={() => setShowForm(false)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-700 transition hover:bg-slate-50">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {}
      {!isAdmin ? <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="ui-eyebrow">Vehicle registry</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">Registered vehicles</h2></div><span className="rounded-full border border-blue-100 bg-white px-4 py-2 text-base font-bold text-blue-800">{displayedVehicles.length} {displayedVehicles.length === 1 ? 'vehicle' : 'vehicles'}</span></div>
        {displayedVehicles.length === 0 ? <div className="resident-feature-panel"><EmptyState icon={Car} title={myVehicles.length === 0 ? 'No vehicles on record' : 'No matching vehicles'} description={myVehicles.length === 0 ? 'Add your first vehicle. The HOA will review it before sticker renewal is available.' : 'Try a different name, plate, make, model, or address.'} action={myVehicles.length === 0 && currentHomeowner && <button type="button" onClick={() => setShowForm(true)} className="rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white">Add vehicle</button>} /></div> : <div className="grid gap-4 xl:grid-cols-2">{displayedVehicles.map((vehicle) => <article key={vehicle.id} className="resident-feature-panel overflow-hidden p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-4"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><Car className="h-7 w-7" /></span><div><h3 className="text-xl font-extrabold text-slate-950">{vehicle.makeModel || vehicle.vehicleType || 'Vehicle'}</h3><p className="mt-1 text-base text-slate-600">{vehicle.vehicleType}</p></div></div>{statusBadge(vehicle.approvalStatus)}</div><div className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3"><div><p className="text-sm font-bold uppercase tracking-wide text-slate-500">Plate number</p><p className="mt-1 font-mono text-lg font-extrabold tracking-wide text-slate-900">{vehicle.plateNumber}</p></div><div><p className="text-sm font-bold uppercase tracking-wide text-slate-500">Color</p><p className="mt-1 text-lg font-semibold text-slate-900">{vehicle.color || '—'}</p></div><div><p className="text-sm font-bold uppercase tracking-wide text-slate-500">Sticker</p><p className="mt-1 text-base font-semibold text-slate-700">{vehicle.approvalStatus === 'approved' ? 'Eligible for renewal' : vehicle.approvalStatus === 'rejected' ? 'Update registration' : 'Available after approval'}</p></div></div></article>)}</div>}
      </section> : <div className="resident-feature-panel overflow-hidden">
        <table data-responsive-table="true" className="w-full min-w-[850px] text-xs">
          <thead>
            <tr className="text-left text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-700">
              {isAdmin && <th className="px-5 py-3">Homeowner</th>}
              <th className="px-5 py-3">Type</th>
              <th className="px-5 py-3">Make / Model</th>
              <th className="px-5 py-3">Plate Number</th>
              <th className="px-5 py-3">Color</th>
              <th className="px-5 py-3">Status</th>
              {isAdmin && <th className="px-5 py-3">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {displayedVehicles.map(v => {
              const homeowner = isAdmin ? homeowners.find(h => h.id === v.homeownerId) : null;
              return (
                <tr key={v.id} className="hover:bg-slate-700/30 transition">
                  {isAdmin && <td data-label="Homeowner" className="px-5 py-3 text-slate-300 font-medium">{homeowner?.ownerName}</td>}
                  <td data-label="Type" className="px-5 py-3 text-slate-400">{v.vehicleType}</td>
                  <td data-label="Make / model" className="px-5 py-3 text-slate-300 font-medium">{v.makeModel}</td>
                  <td data-label="Plate number" className="px-5 py-3 text-slate-200 font-mono">{v.plateNumber}</td>
                  <td data-label="Color" className="px-5 py-3 text-slate-400">{v.color}</td>
                  <td data-label="Status" className="px-5 py-3">{statusBadge(v.approvalStatus)}</td>
                  {isAdmin && (
                    <td data-label="Action" className="px-5 py-3">
                      {v.approvalStatus === 'pending' && (
                        <div className="flex justify-end gap-2 md:justify-start">
                          <button type="button" onClick={() => setConfirmation({ vehicle: v, status: 'approved' })} className="ui-button min-h-9 bg-emerald-600 px-3 text-white hover:bg-emerald-500" aria-label={`Approve ${v.makeModel} ${v.plateNumber}`}>
                            <CheckCircle className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button type="button" onClick={() => setConfirmation({ vehicle: v, status: 'rejected' })} className="ui-button min-h-9 bg-red-600 px-3 text-white hover:bg-red-500" aria-label={`Reject ${v.makeModel} ${v.plateNumber}`}>
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {displayedVehicles.length === 0 && (
              <tr><td colSpan={isAdmin ? 7 : 5}><EmptyState icon={Car} title={myVehicles.length === 0 ? 'No vehicles on record' : 'No matching vehicle records'} description={myVehicles.length === 0 ? 'New resident submissions will appear here for review.' : 'Try a resident name, email, address, plate number, make, or model.'} /></td></tr>
            )}
          </tbody>
        </table>
      </div>}
      <ConfirmDialog
        open={Boolean(confirmation)}
        title={`${confirmation?.status === 'approved' ? 'Approve' : 'Reject'} this vehicle?`}
        description={confirmation ? `${confirmation.vehicle.makeModel} · ${confirmation.vehicle.plateNumber}` : ''}
        impact={confirmation?.status === 'approved' ? 'The vehicle becomes eligible for sticker-renewal processing.' : 'The resident must correct and resubmit the vehicle information.'}
        confirmLabel={confirmation?.status === 'approved' ? 'Approve Vehicle' : 'Reject Vehicle'}
        tone={confirmation?.status === 'approved' ? 'warning' : 'danger'}
        busy={busy}
        onCancel={() => setConfirmation(null)}
        onConfirm={confirmReview}
      />
    </div>
  );
};
