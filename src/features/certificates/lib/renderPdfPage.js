// Rasteriza la primera página de un PDF en un <canvas> usando pdf.js.
// Se usa en lugar de un <iframe> porque Chrome Android y Safari iOS no tienen
// visor de PDF embebido: muestran un recuadro vacío o una imagen sin ajustar.
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerSrc

const MAX_SCALE = 3

/**
 * @param {ArrayBuffer} data bytes del PDF (se copian: pdf.js transfiere el buffer al worker).
 * @param {HTMLCanvasElement} canvas destino.
 * @param {number} cssWidth ancho en px CSS con el que se mostrará el canvas.
 * @returns {{ promise: Promise<void>, cancel: () => void }}
 */
export function renderFirstPage(data, canvas, cssWidth) {
  const task = getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false })
  let renderTask = null
  let cancelled = false

  const promise = (async () => {
    const pdf = await task.promise
    if (cancelled) {
      task.destroy()
      return
    }
    try {
      const page = await pdf.getPage(1)
      if (cancelled) return
      const base = page.getViewport({ scale: 1 })
      const dpr = window.devicePixelRatio || 1
      const scale = Math.min(Math.max((cssWidth * dpr) / base.width, 1), MAX_SCALE)
      const viewport = page.getViewport({ scale })

      // Se dibuja en un canvas auxiliar y se copia al final para no mostrar
      // un certificado a medio pintar.
      const buffer = document.createElement('canvas')
      buffer.width = Math.floor(viewport.width)
      buffer.height = Math.floor(viewport.height)
      renderTask = page.render({ canvas: buffer, viewport })
      await renderTask.promise
      if (cancelled) return

      canvas.width = buffer.width
      canvas.height = buffer.height
      canvas.getContext('2d').drawImage(buffer, 0, 0)
    } finally {
      // En pdf.js v6 el documento ya no expone destroy(): se libera desde la tarea de carga.
      task.destroy()
    }
  })()

  return {
    promise,
    cancel() {
      cancelled = true
      renderTask?.cancel()
      task.destroy()
    },
  }
}
