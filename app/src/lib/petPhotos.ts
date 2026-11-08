import { arrayRemove, arrayUnion, updateDoc } from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { petDoc } from '../firebase/firestore'
import { storage } from '../firebase/config'

export const MAX_PET_PHOTO_BYTES = 10 * 1024 * 1024 // mirrors storage.rules

export class PetPhotoValidationError extends Error {}

function assertValidPhoto(file: File) {
  if (!file.type.startsWith('image/')) {
    throw new PetPhotoValidationError('That file isn’t an image — try a JPG, PNG, HEIC or similar.')
  }
  if (file.size > MAX_PET_PHOTO_BYTES) {
    throw new PetPhotoValidationError('That photo is too large (10 MB max). Try a smaller file.')
  }
}

/** Uploads a photo to Storage and appends its URL to the pet's photoUrls. */
export async function uploadPetPhoto(bizId: string, petId: string, file: File): Promise<string> {
  assertValidPhoto(file)
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const path = `businesses/${bizId}/pets/${petId}/${Date.now()}-${safeName}`
  const storageRef = ref(storage, path)
  await uploadBytes(storageRef, file)
  const url = await getDownloadURL(storageRef)
  await updateDoc(petDoc(bizId, petId), { photoUrls: arrayUnion(url) })
  return url
}

/** Removes a photo from the pet's photoUrls and deletes it from Storage. */
export async function removePetPhoto(bizId: string, petId: string, url: string): Promise<void> {
  await updateDoc(petDoc(bizId, petId), { photoUrls: arrayRemove(url) })
  try {
    await deleteObject(ref(storage, url))
  } catch {
    // Best-effort: the Firestore array update above is what the UI
    // actually reflects. A leftover orphaned file in Storage (deleted
    // twice, or a malformed URL) isn't worth surfacing as an error.
  }
}

/** Reorders photoUrls so `url` is first — used by "Make cover photo". */
export async function setPetCoverPhoto(bizId: string, petId: string, photoUrls: string[], url: string): Promise<void> {
  const reordered = [url, ...photoUrls.filter((u) => u !== url)]
  await updateDoc(petDoc(bizId, petId), { photoUrls: reordered })
}
