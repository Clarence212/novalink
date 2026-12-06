import React, { useEffect, useState } from 'react';
import { Image, Plus, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui/Primitives';

const MAX_LOGIN_SLIDES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const LoginSlideSettings = () => {
  const { loginSlides = [], uploadLoginSlide, removeLoginSlide, showToast } = useApp();
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [removingSlide, setRemovingSlide] = useState(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('');
      return undefined;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const selectImage = (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Choose a JPEG, PNG, or WebP image.', 'warning');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      showToast('The image must be no larger than 5 MB.', 'warning');
      return;
    }
    setSelectedFile(file);
  };

  const submitImage = async (event) => {
    event.preventDefault();
    if (!selectedFile || uploading) return;
    setUploading(true);
    const result = await uploadLoginSlide(selectedFile);
    setUploading(false);
    if (result.success) setSelectedFile(null);
  };

  const confirmRemove = async () => {
    if (!removingSlide) return;
    const result = await removeLoginSlide(removingSlide.id);
    if (result.success) setRemovingSlide(null);
  };

  return (
    <div className="resident-feature-page mx-auto max-w-7xl space-y-7 p-5 sm:p-8">
      <PageHeader
        eyebrow="Portal branding"
        title="Login slideshow"
        description="Choose the pictures that appear behind the NovaLink logo on the sign-in screen. Images rotate automatically in upload order."
      />

      <section className="resident-feature-panel p-5 sm:p-7">
        <form onSubmit={submitImage} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,24rem)] lg:items-end">
          <label className="block text-base font-bold text-slate-800">
            Add a picture
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectImage} disabled={uploading || loginSlides.length >= MAX_LOGIN_SLIDES} className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-800 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-100 file:px-4 file:py-2 file:font-bold file:text-blue-800 hover:file:bg-blue-200 disabled:opacity-60" />
            <span className="mt-2 block text-sm font-normal text-slate-600">JPEG, PNG, or WebP · up to 5 MB · maximum {MAX_LOGIN_SLIDES} pictures</span>
          </label>
          <button type="submit" disabled={!selectedFile || uploading || loginSlides.length >= MAX_LOGIN_SLIDES} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">
            {uploading ? <Upload className="h-5 w-5 animate-pulse" /> : <Plus className="h-5 w-5" />}
            {uploading ? 'Adding picture…' : 'Add to slideshow'}
          </button>
        </form>

        {previewUrl && <div className="mt-6 grid gap-4 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-center">
          <img src={previewUrl} alt="Selected login slideshow preview" className="aspect-video w-full rounded-xl object-cover shadow-sm" />
          <div className="min-w-0"><p className="font-bold text-slate-900">Preview</p><p className="mt-1 break-all text-sm text-slate-600">{selectedFile?.name}</p><p className="mt-2 text-sm text-slate-600">The image is cropped to fill the slideshow area while the logo and NovaLink Portal title stay in front.</p></div>
        </div>}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="ui-eyebrow">Current pictures</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">Login slideshow</h2></div>
          <span className="rounded-full border border-blue-100 bg-white px-4 py-2 text-base font-bold text-blue-800">{loginSlides.length} / {MAX_LOGIN_SLIDES}</span>
        </div>
        {loginSlides.length === 0 ? <div className="resident-feature-panel"><EmptyState icon={Image} title="No slideshow pictures yet" description="Add a picture above. The login screen will keep its blue background until pictures are added." /></div> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {loginSlides.map((slide, index) => <article key={slide.id} className="resident-feature-panel overflow-hidden p-3">
            <div className="relative">
              <img src={slide.imagePath} alt={`Login slideshow picture ${index + 1}`} className="aspect-video w-full rounded-xl object-cover" />
              <span className="absolute left-3 top-3 rounded-full bg-slate-950/75 px-3 py-1 text-sm font-bold text-white">Picture {index + 1}</span>
            </div>
            <div className="flex items-center justify-end pt-3">
              <button type="button" onClick={() => setRemovingSlide(slide)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-800 transition hover:bg-red-100" aria-label={`Remove picture ${index + 1}`}>
                <Trash2 className="h-4 w-4" /> Remove picture
              </button>
            </div>
          </article>)}
        </div>}
      </section>

      <ConfirmDialog
        open={Boolean(removingSlide)}
        title="Remove this slideshow picture?"
        description="It will be removed from the login screen. This cannot be undone."
        confirmLabel="Remove picture"
        tone="danger"
        onCancel={() => setRemovingSlide(null)}
        onConfirm={confirmRemove}
      />
    </div>
  );
};
