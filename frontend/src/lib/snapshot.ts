import { toPng } from 'html-to-image'

/** Fonts are embedded when they can be fetched; offline, the card still saves in system type. */
async function snapshot(node: HTMLElement) {
  const options = { pixelRatio: 2, backgroundColor: '#f3f0e8', cacheBust: true }
  try {
    return await toPng(node, options)
  } catch {
    return await toPng(node, { ...options, skipFonts: true })
  }
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'keepsake'

/** Save a DOM node as a PNG download. */
export async function downloadPng(node: HTMLElement, filename: string) {
  const url = await snapshot(node)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
}
