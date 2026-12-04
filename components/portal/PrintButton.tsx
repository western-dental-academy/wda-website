'use client'

export default function PrintButton({ label = 'Print or save as PDF' }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="text-sm font-bold px-4 py-2 rounded-lg text-white print:hidden"
      style={{ backgroundColor: '#1E3560' }}
    >
      {label}
    </button>
  )
}
