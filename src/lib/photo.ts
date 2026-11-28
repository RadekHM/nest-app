// Shrinks a recipe photo on the phone before it's uploaded, so each one is
// about 300 KB and the free 1 GB of storage holds thousands. A phone camera
// photo is often 3-8 MB, which would also be slow to load in the recipe book.

/** The longest side of a stored photo, in pixels. Sharp on any phone screen. */
export const MAX_SIDE = 1600

/** The database bucket refuses anything over 1 MB. */
export const MAX_BYTES = 1024 * 1024

/** The size to draw at: the same shape, with the longest side at most `max`. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height }
  const scale = max / longest
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not read that photo'))), 'image/jpeg', quality),
  )
}

/**
 * A JPEG of at most MAX_SIDE pixels, turned the right way up (phones store
 * "sideways" in the photo's data, which `from-image` applies). Tries a lower
 * quality and size if the first go is still too big.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    for (const [side, quality] of [
      [MAX_SIDE, 0.82],
      [1280, 0.72],
      [1024, 0.6],
    ] as const) {
      const size = fitWithin(bitmap.width, bitmap.height, side)
      const canvas = document.createElement('canvas')
      canvas.width = size.width
      canvas.height = size.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not read that photo')
      ctx.drawImage(bitmap, 0, 0, size.width, size.height)
      const blob = await toJpeg(canvas, quality)
      if (blob.size <= MAX_BYTES / 2 || side === 1024) {
        if (blob.size > MAX_BYTES) throw new Error('That photo is too big, even after shrinking')
        return blob
      }
    }
    throw new Error('Could not read that photo')
  } finally {
    bitmap.close()
  }
}
