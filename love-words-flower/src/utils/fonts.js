// Loads the subsetted Noto / Cormorant faces (one family per subset file) plus the full
// Latin Cormorant Garamond UI faces, returning a CSS font stack for each script key.
import manifest from '../fonts/manifest.json'
import uiSerif600Url from '../fonts/ui-cormorant-600.woff2?url'
import uiSerif500iUrl from '../fonts/ui-cormorant-500i.woff2?url'

const urls = import.meta.glob('../fonts/*.woff2', { eager: true, query: '?url', import: 'default' })

const FALLBACK = '"Cormorant UI","Nirmala UI","Noto Sans","Segoe UI","Yu Gothic","Malgun Gothic","Microsoft YaHei","Leelawadee UI",serif'

export const UI_SERIF = '"Cormorant UI", Georgia, "Times New Roman", serif'

export async function loadFonts() {
  const stacks = {}
  const uiFaces = [
    { family: 'Cormorant UI', url: uiSerif600Url, desc: { weight: '600', style: 'normal' } },
    { family: 'Cormorant UI', url: uiSerif500iUrl, desc: { weight: '500', style: 'italic' } },
  ]

  await Promise.all([
    ...uiFaces.map(async (u) => {
      try {
        const face = new FontFace(u.family, `url(${u.url})`, u.desc)
        await face.load()
        document.fonts.add(face)
      } catch (e) {
        console.warn('ui font failed', u.family, e)
      }
    }),
    ...manifest.map(async (m) => {
      const url = urls[`../fonts/${m.file}`]
      ;(stacks[m.key] ||= []).push(m.family)
      try {
        const face = new FontFace(m.family, `url(${url})`, { weight: '600', style: 'normal' })
        await face.load()
        document.fonts.add(face)
      } catch (e) {
        console.warn('font failed', m.family, e)
      }
    }),
  ])
  for (const k in stacks) {
    stacks[k] = stacks[k].sort().map((f) => `"${f}"`).join(',') + ',' + FALLBACK
  }
  return stacks
}
