/** Downscale a photo in the browser so storage stays small. */
function encode(bmp: ImageBitmap, maxDim: number, quality: number) {
  const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
  return new Promise<{ blob: Blob; width: number; height: number }>((res, rej) =>
    canvas.toBlob((b) => (b ? res({ blob: b, width: w, height: h }) : rej(new Error('encode failed'))), 'image/jpeg', quality))
}

export async function resizeImage(file: File, maxDim = 1600, quality = 0.85) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const main = await encode(bmp, maxDim, quality)
  const thumb = await encode(bmp, 200, 0.75)
  bmp.close()
  return { ...main, thumb: thumb.blob }
}
