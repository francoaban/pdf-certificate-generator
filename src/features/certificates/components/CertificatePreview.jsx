import { useEffect, useRef, useState } from 'react'
import { resolveRecord } from '../../../utils/records'

// Redondeo del ancho medido para no volver a rasterizar por cambios mínimos.
const WIDTH_STEP = 40

export default function CertificatePreview({ record, options }) {
  const [preview, setPreview] = useState(null) // { url, data }
  const [loading, setLoading] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [error, setError] = useState('')
  const [width, setWidth] = useState(0)
  const lastUrl = useRef(null)
  const frameRef = useRef(null)
  const canvasRef = useRef(null)

  // Genera el PDF de la vista previa.
  useEffect(() => {
    if (!record) {
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current)
      lastUrl.current = null
      return
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      if (cancelled) return
      setLoading(true)
      setError('')
      try {
        const { buildPreview } = await import('../../../utils/pdfGenerator')
        const next = await buildPreview(record, options)
        if (cancelled) {
          URL.revokeObjectURL(next.url)
          return
        }
        if (lastUrl.current) URL.revokeObjectURL(lastUrl.current)
        lastUrl.current = next.url
        setPreview(next)
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'No se pudo generar la vista previa.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [record, options])

  useEffect(
    () => () => {
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current)
    },
    []
  )

  // Mide el ancho disponible (cambia al rotar el celular o redimensionar).
  useEffect(() => {
    const el = frameRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.ceil(entry.contentRect.width / WIDTH_STEP) * WIDTH_STEP
      setWidth((prev) => (prev === w ? prev : w))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const showError = !!record && !!error
  const data = record && !showError ? preview?.data : null

  // Rasteriza la primera página en el canvas.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!data || !canvas || !width) return

    let job = null
    let cancelled = false
    setRendering(true)
    import('../lib/renderPdfPage')
      .then(({ renderFirstPage }) => {
        if (cancelled) return
        job = renderFirstPage(data, canvas, width)
        return job.promise
      })
      .then(() => {
        if (!cancelled) setError('')
      })
      .catch((err) => {
        if (!cancelled) {
          console.error(err)
          setError('No se pudo mostrar la vista previa.')
        }
      })
      .finally(() => {
        if (!cancelled) setRendering(false)
      })

    return () => {
      cancelled = true
      job?.cancel()
    }
  }, [data, width])

  const name = record ? resolveRecord(record, options).fullName : ''
  const shownUrl = record && !showError ? preview?.url : null
  const busy = loading || rendering
  const statusLabel = !record ? 'Sin datos' : busy ? 'Actualizando' : 'Tiempo real'
  const statusTone = !record
    ? 'bg-slate-100 text-slate-500'
    : busy
      ? 'bg-amber-50 text-amber-700'
      : 'bg-emerald-50 text-emerald-700'
  const dotTone = !record
    ? 'bg-slate-400'
    : busy
      ? 'animate-pulse bg-amber-500'
      : 'bg-emerald-500'

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-700">Vista previa</h2>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusTone}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotTone}`} />
            {statusLabel}
          </span>
        </div>
        {shownUrl && (
          <a
            href={shownUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            Abrir PDF
          </a>
        )}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {!record
          ? 'No hay datos para la vista previa'
          : busy
            ? 'Actualizando la vista previa'
            : 'Vista previa actualizada'}
      </p>

      <div
        ref={frameRef}
        className="relative mx-auto aspect-[297/210] w-full max-w-[min(100%,max(60dvh,20rem))] overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
      >
        {/* El canvas queda siempre montado para conservar el último dibujo mientras se actualiza. */}
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={name ? `Vista previa del certificado de ${name}` : 'Vista previa del certificado'}
          className={`block h-full w-full ${data ? '' : 'hidden'}`}
        />
        {showError ? (
          <div role="alert" className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-red-600">
            {error}
          </div>
        ) : !data ? (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-slate-400">
            {record ? 'Generando vista previa…' : 'Cargá un archivo para ver cómo queda el certificado.'}
          </div>
        ) : null}
        {busy && record && (
          <div
            aria-hidden="true"
            className="absolute right-2 top-2 h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600"
          />
        )}
      </div>

      {name && <p className="mt-2 truncate text-xs text-slate-500">Mostrando: {name}</p>}
    </div>
  )
}
