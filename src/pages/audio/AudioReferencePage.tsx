import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useMatch, useParams } from 'react-router'
import { audioChapterHref, audioChapterNeighbors, audioChapters, buildAudioSearchIndex, firstAudioChapter, searchAudioReference } from '../../components/audio/referenceIndex'
import { audioFormulaSearchRecords, audioMathSlug, specialistFormulaSearchRecords } from '../../components/audio/audioFormulaIndex'
import { audioCodecSearchRecords, audioCodecSlug } from '../../components/audio/audioCodecIndex'
import { audioGlossarySlug, glossarySearchRecords } from '../../components/audio/audioGlossaryIndex'
import './AudioReferencePage.css'

const chapterViews = {
  'the-audio-universe': lazy(() => import('./AudioUniverseChapter')),
  'digital-audio-and-pcm': lazy(() => import('./DigitalAudioPcmChapter')),
  'physics-of-sound': lazy(() => import('./PhysicsOfSoundChapter')),
  [audioMathSlug]: lazy(() => import('./AudioMathematicsChapter')),
  'samples-frames-packets-and-buffers': lazy(() => import('./SamplesFramesPacketsBuffersChapter')),
  'channels-and-spatial-audio': lazy(() => import('./ChannelsSpatialAudioChapter')),
  'digital-signal-processing': lazy(() => import('./DigitalSignalProcessingChapter')),
  'audio-compression-fundamentals': lazy(() => import('./AudioCompressionChapter')),
  [audioCodecSlug]: lazy(() => import('./AudioCodecEncyclopediaChapter')),
  'aac-deep-dive': lazy(() => import('./AacDeepDiveChapter')),
  'opus-deep-dive': lazy(() => import('./OpusDeepDiveChapter')),
  'lossless-audio-compression': lazy(() => import('./LosslessAudioCompressionChapter')),
  'audio-containers-and-bitstreams': lazy(() => import('./AudioContainersChapter')),
  'audio-inside-iso-bmff-and-mp4': lazy(() => import('./Mp4AudioChapter')),
  'fragmented-mp4-and-cmaf-audio': lazy(() => import('./FragmentedMp4Chapter')),
  'audio-timing-and-timestamps': lazy(() => import('./AudioTimingChapter')),
  'audio-streaming-with-dash-and-hls': lazy(() => import('./AudioStreamingChapter')),
  'av-synchronization-and-clock-domains': lazy(() => import('./AudioSyncChapter')),
  'encoder-delay-priming-and-padding': lazy(() => import('./AudioTrimChapter')),
  'resampling-and-clock-drift': lazy(() => import('./AudioResamplingChapter')),
  'audio-processing-pipelines': lazy(() => import('./AudioProcessingChapter')),
  'audio-decoding-and-playback': lazy(() => import('./AudioPlaybackChapter')),
  'browser-audio-and-web-apis': lazy(() => import('./BrowserAudioChapter')),
  'ffmpeg-audio-internals': lazy(() => import('./FFmpegAudioChapter')),
  'audio-quality-and-measurement': lazy(() => import('./AudioQualityChapter')),
  'performance-and-systems-engineering': lazy(() => import('./AudioPerformanceChapter')),
  'audio-failure-modes-and-diagnostics': lazy(() => import('./AudioDiagnosticsChapter')),
  'interactive-audio-engineering-laboratory': lazy(() => import('./AudioWorkbenchChapter')),
  [audioGlossarySlug]: lazy(() => import('./AudioGlossaryChapter')),
} satisfies Record<typeof audioChapters[number]['slug'], ComponentType>
const searchIndex = buildAudioSearchIndex(audioChapters, [...audioFormulaSearchRecords, ...specialistFormulaSearchRecords, ...audioCodecSearchRecords, ...glossarySearchRecords])

export function AudioIndexRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: audioChapterHref(firstAudioChapter), search, hash }} replace />
}

function AudioSearch({ onNavigate }: { onNavigate: () => void }) {
  const [query, setQuery] = useState('')
  const results = searchAudioReference(searchIndex, query)
  return (
    <search className="audio-search">
      <label htmlFor="audio-reference-search">Search audio reference</label>
      <input id="audio-reference-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      {query.trim() && (
        <>
          <p className="audio-search-status" role="status">{results.length} {results.length === 1 ? 'result' : 'results'}</p>
          {results.length > 0 && (
            <ul className="audio-search-results">
              {results.map(({ kind, title, chapterSlug, anchor, context }) => (
                <li key={`${kind}:${chapterSlug}:${anchor ?? title}`}>
                  <Link to={audioChapterHref(chapterSlug, anchor)} onClick={() => {
                    setQuery('')
                    onNavigate()
                  }}>{title}</Link>
                  <small>{kind}{context && kind !== 'Chapter' && ` · ${context}`}</small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </search>
  )
}

export function AudioReferencePage() {
  const currentSlug = useMatch('/audio/:chapterSlug')?.params.chapterSlug
  const { hash } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)
  const scope = useRef<HTMLDivElement>(null)
  const current = audioChapters.find(({ slug }) => slug === currentSlug)

  useLayoutEffect(() => {
    const root = scope.current
    const primary = root?.closest('.app-shell')?.querySelector<HTMLElement>('.top-nav')
    if (!root || !primary) return

    const update = () => {
      const height = getComputedStyle(primary).position === 'sticky' ? primary.offsetHeight : 0
      root.style.setProperty('--audio-primary-nav-height', `${height}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(primary)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  return (
    <div className="audio-reference" ref={scope}>
      <aside className="audio-sidebar" aria-label="Audio reference navigation">
        <button type="button" className="audio-sidebar-toggle" aria-expanded={menuOpen}
          aria-controls="audio-sidebar-content" onClick={() => setMenuOpen(!menuOpen)}>
          Audio chapters and search
        </button>
        <div id="audio-sidebar-content" className="audio-sidebar-content">
          <AudioSearch onNavigate={closeMenu} />
          <nav aria-label="Audio chapters">
            <ul className="audio-chapter-links">
              {audioChapters.map(({ slug, title, sections }) => (
                <li key={slug}>
                  <Link to={audioChapterHref(slug)} onClick={closeMenu} aria-current={slug === currentSlug ? 'page' : undefined}>{title}</Link>
                  {slug === current?.slug && (
                    <ul>
                      {sections.map(({ id, title: sectionTitle }) => (
                        <li key={id}><Link to={audioChapterHref(slug, id)} onClick={closeMenu} aria-current={hash === `#${id}` ? 'location' : undefined}>{sectionTitle}</Link></li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </aside>
      <div className="audio-reading">
        <Outlet />
      </div>
    </div>
  )
}

function FocusedAudioChapter({ children }: { children: ReactNode }) {
  const location = useLocation()
  const content = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    let anchor: string
    try {
      anchor = decodeURIComponent(location.hash.slice(1))
    } catch {
      anchor = ''
    }
    const target = anchor ? document.getElementById(anchor) : null
    const heading = target && content.current?.contains(target) ? target : content.current?.querySelector('h1')
    const frame = requestAnimationFrame(() => {
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [location.key, location.hash])

  return <article className="audio-chapter" ref={content}>{children}</article>
}

export function AudioChapterPage() {
  const { chapterSlug } = useParams()
  const neighbors = audioChapterNeighbors(audioChapters, chapterSlug)
  if (!neighbors) {
    return (
      <FocusedAudioChapter>
        <h1 tabIndex={-1}>Audio chapter unavailable</h1>
        <p><Link to={audioChapterHref(firstAudioChapter)}>Open {audioChapters[0].title}</Link></p>
      </FocusedAudioChapter>
    )
  }

  const { chapter, previous, next } = neighbors
  const Chapter = chapterViews[chapter.slug]

  return (
    <Suspense key={chapter.slug} fallback={<p role="status">Loading {chapter.title}…</p>}>
      <FocusedAudioChapter>
        <header className="audio-chapter-header">
          <h1 tabIndex={-1}>{chapter.title}</h1>
          <p>{chapter.summary}</p>
        </header>
        <Chapter />
        {(previous || next) && (
          <nav className="audio-chapter-pager" aria-label="Adjacent audio chapters">
            {previous && <Link to={audioChapterHref(previous.slug)} rel="prev">← {previous.title}</Link>}
            {next && <Link to={audioChapterHref(next.slug)} rel="next">{next.title} →</Link>}
          </nav>
        )}
      </FocusedAudioChapter>
    </Suspense>
  )
}
