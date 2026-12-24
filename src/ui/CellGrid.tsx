import { useEffect, useRef } from 'react'

export const COLUMNS = 34
export const ROWS = 10

export type CellColor = 'lime' | 'lavender' | 'smoke' | 'ash'
/** Color for each cell. Row 0 is the bottom. */
export type CellPainter = (column: number, row: number) => CellColor

interface Props {
  /** Called before each frame, and returns how to color it. */
  frame(): CellPainter
  /** Keep redrawing. Otherwise the grid is drawn once per change of `frame`. */
  running: boolean
}

/** The grid of square cells that shows tones on both sides. Decorative: text carries the facts. */
export function CellGrid({ frame, running }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const element = canvas.current!
    const context = element.getContext('2d')!
    const styles = getComputedStyle(element)
    const color = (name: CellColor) => styles.getPropertyValue(`--color-${name}`)
    const colors = {
      lime: color('lime'),
      lavender: color('lavender'),
      smoke: color('smoke'),
      ash: color('ash'),
    }
    let request = 0
    /** Color last drawn in each cell, so only changed cells cost anything. */
    const drawn: (CellColor | undefined)[] = []

    function draw() {
      const width = Math.round(element.clientWidth * devicePixelRatio)
      const height = Math.round(element.clientHeight * devicePixelRatio)
      if (element.width !== width || element.height !== height) {
        element.width = width
        element.height = height
        drawn.length = 0
      }
      const paint = frame()
      const step = width / COLUMNS
      const rowStep = height / ROWS
      const size = Math.min(step, rowStep) * 0.76
      for (let column = 0; column < COLUMNS; column++) {
        for (let row = 0; row < ROWS; row++) {
          const cell = column * ROWS + row
          const next = paint(column, row)
          if (drawn[cell] === next) continue
          drawn[cell] = next
          const x = column * step
          const y = height - (row + 1) * rowStep
          context.clearRect(x, y, step, rowStep)
          context.fillStyle = colors[next]
          context.beginPath()
          context.roundRect(x, y, size, size, size * 0.22)
          context.fill()
        }
      }
      if (running) request = requestAnimationFrame(draw)
    }
    // Also fires once at the start, and whenever a hidden tab is shown.
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(request)
      if (element.clientWidth > 0) draw()
    })
    resize.observe(element)
    return () => {
      resize.disconnect()
      cancelAnimationFrame(request)
    }
  }, [frame, running])

  return <canvas ref={canvas} aria-hidden="true" className="block aspect-[34/10] w-full" />
}
