import { onnxEmbedder } from '../identification/onnxEmbedder'
import { MAX_PHOTO_BYTES, photoService } from './photoService'

const LONG_SIDE = 1600

/** Phone cameras often make pictures bigger than the limit, so a big one is scaled down first. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  if (file.size <= MAX_PHOTO_BYTES || typeof createImageBitmap !== 'function') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
    return small ?? file
  } catch {
    return file
  }
}

/** Saves one photo of an animal on this phone. Without consent nothing is read or kept. */
export async function savePhoto(animalId: string, file: Blob, consent: boolean): Promise<void> {
  const image = consent ? await shrinkPhoto(file) : file
  // A photo is still worth keeping if the matching model cannot run on this phone.
  const embedding = consent ? await onnxEmbedder.embed(image).catch(() => null) : null
  await photoService.add(animalId, image, consent, embedding)
}
