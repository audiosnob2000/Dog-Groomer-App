import { type ChangeEvent, useRef, useState } from 'react'
import Modal from '../../components/ui/Modal'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { avatarColorFor } from '../../lib/avatarColors'
import { simulateDemoSave } from '../../lib/demoSave'
import { PetPhotoValidationError, removePetPhoto, setPetCoverPhoto, uploadPetPhoto } from '../../lib/petPhotos'
import type { Pet } from '../../types/models'

const MAX_THUMBNAILS = 4

interface PetPhotoHeroProps {
  bizId: string
  pet: Pet
}

/**
 * The pet's cover photo + a thumbnail strip, shown at the top of its detail
 * page. See TODO.md / the "pet photo mockup" artifact for why this layout
 * (one large photo next to the name, small thumbnails beside it) won over
 * a separate full-width "Photos" card — more prominent, less vertical
 * space, and it's the first thing a groomer sees when confirming "is this
 * the right dog" before an appointment.
 */
export default function PetPhotoHero({ bizId, pet }: PetPhotoHeroProps) {
  const { isDemoReadOnly } = useDemoMode()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [demoNotice, setDemoNotice] = useState(false)
  const [viewingUrl, setViewingUrl] = useState<string | null>(null)

  const photos = pet.photoUrls
  const cover = photos[0] ?? null
  const avatar = avatarColorFor(pet.name)

  function openPicker() {
    setError(null)
    fileInputRef.current?.click()
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // let picking the same file again re-trigger onChange
    if (!file) return

    if (isDemoReadOnly) {
      setDemoNotice(true)
      simulateDemoSave(() => setDemoNotice(false), 1600)
      return
    }

    setUploading(true)
    setError(null)
    try {
      await uploadPetPhoto(bizId, pet.id, file)
    } catch (err) {
      setError(err instanceof PetPhotoValidationError ? err.message : 'Could not upload that photo — try again.')
    } finally {
      setUploading(false)
    }
  }

  async function handleRemove(url: string) {
    setViewingUrl(null)
    if (isDemoReadOnly) {
      setDemoNotice(true)
      simulateDemoSave(() => setDemoNotice(false), 1600)
      return
    }
    try {
      await removePetPhoto(bizId, pet.id, url)
    } catch {
      setError('Could not remove that photo — try again.')
    }
  }

  async function handleMakeCover(url: string) {
    setViewingUrl(null)
    if (isDemoReadOnly) {
      setDemoNotice(true)
      simulateDemoSave(() => setDemoNotice(false), 1600)
      return
    }
    try {
      await setPetCoverPhoto(bizId, pet.id, photos, url)
    } catch {
      setError('Could not update the cover photo — try again.')
    }
  }

  const extraThumbs = photos.slice(1, MAX_THUMBNAILS)
  const hiddenCount = Math.max(0, photos.length - 1 - extraThumbs.length)

  return (
    <div className="flex gap-4.5 rounded-[18px] border border-border bg-white p-4.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      <div className="relative h-[118px] w-[118px] shrink-0 overflow-hidden rounded-2xl">
        {cover ? (
          <button type="button" onClick={() => setViewingUrl(cover)} className="block h-full w-full">
            <img src={cover} alt={`${pet.name}'s cover photo`} className="h-full w-full object-cover" />
          </button>
        ) : (
          <button
            type="button"
            onClick={openPicker}
            disabled={uploading}
            className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-center"
            style={{ background: avatar.bg, color: avatar.text }}
          >
            <span className="font-serif text-4xl leading-none">{pet.name.charAt(0).toUpperCase()}</span>
            <span className="text-[11px] font-medium">{uploading ? 'Uploading…' : '+ Add a photo'}</span>
          </button>
        )}
        {cover && (
          <button
            type="button"
            onClick={openPicker}
            disabled={uploading}
            aria-label="Add a photo"
            className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-accent text-lg font-light leading-none text-dark-text disabled:opacity-60"
          >
            {uploading ? '…' : '+'}
          </button>
        )}
      </div>

      <div className="flex min-w-0 flex-grow flex-col gap-2.5 pt-0.5">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="m-0 font-serif text-[28px] font-normal leading-none">{pet.name}</h2>
          <span className="text-[13px] text-ink-muted">
            {[pet.breed, pet.sex && pet.sex !== 'unknown' ? (pet.sex === 'male' ? 'Male' : 'Female') : null, pet.weightLb ? `${pet.weightLb} lb` : null]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>

        {photos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {extraThumbs.map((url) => (
              <button
                key={url}
                type="button"
                onClick={() => setViewingUrl(url)}
                className="h-12 w-12 shrink-0 overflow-hidden rounded-[10px]"
              >
                <img src={url} alt={`${pet.name}'s photo`} className="h-full w-full object-cover" />
              </button>
            ))}
            {hiddenCount > 0 && (
              <span className="text-[12.5px] text-ink-muted">+{hiddenCount} more</span>
            )}
            <button
              type="button"
              onClick={openPicker}
              disabled={uploading}
              aria-label="Add another photo"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border border-dashed border-border text-lg font-light text-ink-dim disabled:opacity-60"
            >
              {uploading ? '…' : '+'}
            </button>
          </div>
        )}

        {demoNotice && (
          <p className="text-xs text-accent-soft-text">
            ✓ This is a shared demo, so that photo wasn't actually saved.
          </p>
        )}
        {error && <p className="text-xs text-danger-text">{error}</p>}
      </div>

      {viewingUrl && (
        <Modal open title={`${pet.name}'s photo`} onClose={() => setViewingUrl(null)}>
          <div className="flex flex-col gap-4">
            <img src={viewingUrl} alt={`${pet.name}`} className="max-h-[60vh] w-full rounded-xl object-contain" />
            <div className="flex justify-end gap-2">
              {photos[0] !== viewingUrl && (
                <button
                  type="button"
                  onClick={() => void handleMakeCover(viewingUrl)}
                  className="text-sm font-medium text-accent"
                >
                  Make cover photo
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleRemove(viewingUrl)}
                className="text-sm font-medium text-danger-text"
              >
                Remove
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
