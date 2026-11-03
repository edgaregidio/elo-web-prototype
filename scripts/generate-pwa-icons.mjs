// Gera os ícones do PWA (PP-683) a partir de public/icon-voucher-purple.png.
// Reproduzível: `npm run pwa:icons`. Os PNGs gerados ficam versionados em
// public/; rode de novo só se o ícone de origem ou as cores mudarem.
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, 'public/icon-voucher-purple.png')
const transparent = { r: 0, g: 0, b: 0, alpha: 0 }
const white = { r: 255, g: 255, b: 255, alpha: 1 }

/**
 * Quadrado `size`×`size` com o logo contido (sem distorcer) numa área de
 * `1 - 2 * margin` do lado. `background` sólido para o maskable (o sistema
 * recorta o ícone) e para o apple-touch-icon (o iOS pinta transparência de
 * preto); transparente para o `any`.
 */
async function render({ size, margin, background, out }) {
  const inner = Math.round(size * (1 - 2 * margin))
  const logo = await sharp(source)
    .resize(inner, inner, { fit: 'contain', background: transparent })
    .toBuffer()
  const offset = Math.round((size - inner) / 2)
  await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: logo, left: offset, top: offset }])
    .png()
    .toFile(resolve(root, out))
  console.log(`gerado ${out}`)
}

await mkdir(resolve(root, 'public/icons'), { recursive: true })
await render({ size: 192, margin: 0.1, background: transparent, out: 'public/icons/icon-192.png' })
await render({ size: 512, margin: 0.1, background: transparent, out: 'public/icons/icon-512.png' })
// Zona segura do maskable: o logo inteiro dentro de 80% do lado (margem de 10%).
await render({
  size: 512,
  margin: 0.1,
  background: white,
  out: 'public/icons/icon-512-maskable.png',
})
await render({ size: 180, margin: 0.1, background: white, out: 'public/apple-touch-icon.png' })
