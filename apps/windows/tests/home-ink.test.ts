import { expect, it } from 'vitest'

import { createInkFlow, type InkPalette } from '@/app/screens/home-ink'

const palette: InkPalette = [
  [70, 94, 177],
  [105, 79, 154],
  [166, 164, 225],
]

it.each([
  [300, 94],
  [740, 64],
])('чернила входят из-за краёв по всей ширине сетки %i×%i', (width, height) => {
  const flow = createInkFlow(width, height)
  const pixels = new Uint8ClampedArray(width * height * 4)
  flow.advance()
  flow.paint(pixels, palette)
  expect(pixels.every((value, index) => index % 4 !== 3 || value === 0)).toBe(true)

  for (let frame = 1; frame < 118; frame++) flow.advance()
  flow.paint(pixels, palette)

  const coverage = Array<number>(5).fill(0)
  for (let index = 0; index < width * height; index++) {
    if (pixels[index * 4 + 3]! < 60) continue
    const band = Math.floor(((index % width) * coverage.length) / width)
    coverage[band] = coverage[band]! + 1
  }
  expect(coverage.every((band) => band > width * height * 0.06)).toBe(true)

  const before = pixels.slice()
  flow.advance()
  flow.paint(pixels, palette)
  expect(pixels).not.toEqual(before)
})
