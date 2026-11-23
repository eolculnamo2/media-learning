import type { ReactNode } from 'react'

export function AudioSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="audio-section">
      <h2 id={id} tabIndex={-1}>{title}</h2>
      {children}
    </section>
  )
}
