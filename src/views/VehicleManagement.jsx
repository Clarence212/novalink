import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Plus, X, Car, CheckCircle, XCircle, Search } from 'lucide-react';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui/Primitives';

const statusBadge = (status) => {
  const styles = { pending: 'border-amber-200 bg-amber-50 text-amber-800', approved: 'border-emerald-200 bg-emerald-50 text-emerald-800', rejected: 'border-red-200 bg-red-50 text-red-800' };
  const labels = { pending: 'Awaiting review', approved: 'Approved', rejected: 'Needs changes' };
  return <span className={`inline-flex rounded-full border px-3 py-1.5 text-sm font-bold ${styles[status] || 'border-slate-200 bg-slate-100 text-slate-700'}`}>{labels[status] || status}</span>;
};

export const VehicleManagement = () => {
  const { currentUser, currentHomeowner, vehicles, homeowners, submitVehicle, reviewVehicle } = useApp();
  const isAdmin = currentUser?.role === 'admin';

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ vehicleType: 'Sedan', makeModel: '', plateNumber: '', color: '' });
  const [photo, setPhoto] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [vehicleSearch, setVehicleSearch] = useState('');

  const myVehicles = isAdmin
    ? vehicles
    : vehicles.filter(v => v.submittedBy === currentUser?.id
      || (!v.submittedBy && v.homeownerId === currentHomeowner?.id));
  const normalizedVehicleSearch = vehicleSearch.trim().toLocaleLowerCase();
  const displayedVehicles = !normalizedVehicleSearch
    ? myVehicles
    : myVehicles.filter((vehicle) => {
      const homeowner = homeowners.find((record) => record.id === vehicle.homeownerId);
      const searchableDetails = [
        vehicle.vehicleType, vehicle.makeModel, vehicle.plateNumber, vehicle.color,
        vehicle.residentName, vehicle.residentEmail, vehicle.registeredAddress,
        homeowner?.ownerName, homeowner?.email, homeowner?.blockLot, homeowner?.street,
        homeowner?.contactNumber, homeowner?.phone,
      ].filter(Boolean).join(' ').toLocaleLowerCase();
      return searchableDetails.includes(normalizedVehicleSearch);
    });
  const approvedCount = myVehicles.filter((vehicle) => vehicle.approvalStatus === 'approved').length;
  const pendingCount = myVehicles.filter((vehicle) => vehicle.approvalStatus === 'pending').length;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const result = await submitVehicle(form, photo);
    if (result.success) {
      setForm({ vehicleType: 'Sedan', makeModel: '', plateNumber: '', color: '' });
      setPhoto(null);
      setShowForm(false);
    }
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
        description={isAdmin ? 'Review submitted vehicle information and approve it for master-record inclusion.' : 'Submit your vehicle information for NHAI approval.'}
        actions={!isAdmin && (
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
            <div className="sm:col-span-2">
              <label htmlFor="vehicle-photo" className="mb-2 block text-base font-bold text-slate-700">Photo of your vehicle <span className="text-red-700">*</span></label>
              <input id="vehicle-photo" type="file" required accept="image/jpeg,image/png,image/webp" onChange={event => setPhoto(event.target.files?.[0] || null)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:font-bold file:text-blue-800" />
              <p className="mt-2 text-sm text-slate-600">JPEG, PNG, or WebP · max 5 MB. Saved with the registration so you and NHAI can review it later.</p>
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
        {displayedVehicles.length === 0 ? <div className="resident-feature-panel"><EmptyState icon={Car} title={myVehicles.length === 0 ? 'No vehicles on record' : 'No matching vehicles'} description={myVehicles.length === 0 ? 'Add your first vehicle. The HOA will review it before sticker renewal is available.' : 'Try a different name, plate, make, model, or address.'} action={myVehicles.length === 0 && <button type="button" onClick={() => setShowForm(true)} className="rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white">Add vehicle</button>} /></div> : <div className="grid gap-4 xl:grid-cols-2">{displayedVehicles.map((vehicle) => <article key={vehicle.id} className="resident-feature-panel overflow-hidden p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-4"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><Car className="h-7 w-7" /></span><div><h3 className="text-xl font-extrabold text-slate-950">{vehicle.makeModel || vehicle.vehicleType || 'Vehicle'}</h3><p className="mt-1 text-base text-slate-600">{vehicle.vehicleType}</p></div></div>{statusBadge(vehicle.approvalStatus)}</div>{vehicle.photoPath && <a href={vehicle.photoPath} target="_blank" rel="noreferrer" className="mt-5 inline-block" aria-label={`View photo of ${vehicle.makeModel || 'vehicle'}`}><img src={vehicle.photoPath} alt={`Registered ${vehicle.makeModel || vehicle.vehicleType}`} loading="lazy" className="h-44 w-full rounded-xl border border-slate-200 object-cover sm:w-72" /></a>}<div className="mt-5 grid gap-3 pt-1 sm:grid-cols-3"><div><p className="text-sm font-bold uppercase tracking-wide text-slate-500">Plate number</p><p className="mt-1 font-mono text-lg font-extrabold tracking-wide text-slate-900">{vehicle.plateNumber}</p></div><div><p className="text-sm font-bold uppercase tracking-wide text-slate-500">Color</p><p className="mt-1 text-lg font-semibold text-slate-900">{vehicle.color || '—'}</p></div><div><p className="text-sm font-bold uppercase tracking-wide text-slate-500">Sticker</p><p className="mt-1 text-base font-semibold text-slate-700">{vehicle.approvalStatus === 'approved' ? (vehicle.homeownerId ? 'Eligible for renewal' : 'Available after account linking') : vehicle.approvalStatus === 'rejected' ? 'Update registration' : 'Available after approval'}</p></div></div></article>)}</div>}
      </section> : <div className="resident-feature-panel overflow-hidden">
        <table data-responsive-table="true" className="w-full min-w-[850px] text-xs">
          <thead>
            <tr className="text-left text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-700">
              {isAdmin && <th className="px-5 py-3">Resident / address</th>}
              {isAdmin && <th className="px-5 py-3">Photo</th>}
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
                  {isAdmin && <td data-label="Homeowner" className="px-5 py-3 text-slate-300 font-medium"><span>{v.residentName || homeowner?.ownerName || 'Resident'}</span><span className="mt-1 block text-xs font-normal text-slate-400">{v.registeredAddress || (homeowner ? `${homeowner.blockLot}, ${homeowner.street}` : 'Address not on file')}</span></td>}
                  {isAdmin && <td data-label="Photo" className="px-5 py-3">{v.photoPath && <a href={v.photoPath} target="_blank" rel="noreferrer" aria-label={`View photo of ${v.makeModel}`}><img src={v.photoPath} alt={`Registered ${v.makeModel || v.vehicleType}`} loading="lazy" className="h-16 w-24 rounded-lg border border-slate-600 object-cover" /></a>}</td>}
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
              <tr><td colSpan={isAdmin ? 8 : 5}><EmptyState icon={Car} title={myVehicles.length === 0 ? 'No vehicles on record' : 'No matching vehicle records'} description={myVehicles.length === 0 ? 'New resident submissions will appear here for review.' : 'Try a resident name, email, address, plate number, make, or model.'} /></td></tr>
            )}
          </tbody>
        </table>
      </div>}
      <ConfirmDialog
        open={Boolean(confirmation)}
        light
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
