import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { audioGlossarySlug, disambiguationTerms, glossaryTerms, glossaryTopics } from '../../components/audio/audioGlossaryIndex'
import { audioMathSlug, calculatorGroups } from '../../components/audio/audioFormulaIndex'
import { audioChapters, audioChapterHref, audioSearchTermMatches, audioSearchTerms } from '../../components/audio/referenceIndex'
import { AudioSection } from './AudioSection'
import './AudioGlossaryChapter.css'

const termsById = new Map(glossaryTerms.map((entry) => [entry.id, entry]))
const letters = [...new Set(glossaryTerms.map(({ title }) => title[0]))]
const termHref = (id: string) => audioChapterHref(audioGlossarySlug, `term-${id}`)

function TermLink({ id }: { id: string }) {
  return <Link to={termHref(id)}>{termsById.get(id)?.title}</Link>
}

function GlossaryEntries() {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('')
  const [initial, setInitial] = useState('')
  const words = audioSearchTerms(query)
  const matching = glossaryTerms.filter((entry) => {
    const searchable = audioSearchTerms([entry.title, ...entry.aliases, entry.definition, entry.units].join(' '))
    return (!topic || entry.topic === topic) && (!initial || entry.title.startsWith(initial))
      && words.every((word) => searchable.some((token) => audioSearchTermMatches(token, word)))
  })

  return (
    <>
      <search className="audio-glossary-filters" aria-label="Filter the audio glossary">
        <label>Search glossary
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label>Topic
          <select value={topic} onChange={(event) => setTopic(event.target.value)}>
            <option value="">All topics</option>
            {glossaryTopics.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </search>
      <nav className="audio-glossary-letters" aria-label="Filter glossary by first letter">
        {['', ...letters].map((letter) => (
          <button type="button" key={letter} aria-pressed={initial === letter} onClick={() => setInitial(letter)}>
            {letter || 'All letters'}
          </button>
        ))}
      </nav>
      <p role="status">{matching.length} {matching.length === 1 ? 'term' : 'terms'}</p>
      {matching.map((entry) => {
        const chapter = audioChapters.find(({ slug }) => slug === entry.destination.chapter)
        const destination = chapter?.sections.find(({ id }) => id === entry.destination.anchor)
        return (
          <section key={entry.id} className="audio-glossary-entry" aria-labelledby={`term-${entry.id}`}>
            <h3 id={`term-${entry.id}`} tabIndex={-1}><Link to={termHref(entry.id)}>{entry.title}</Link></h3>
            <p>{entry.definition}</p>
            <p><strong>Units</strong> {entry.units}</p>
            <p>{entry.detail}</p>
            <p><strong>Common mistake</strong> {entry.misconception}</p>
            <p><strong>Related terms</strong>{' '}
              {entry.related.map((id, position) => <span key={id}>{position > 0 && ' · '}<TermLink id={id} /></span>)}
            </p>
            <p className="audio-glossary-destination">
              <Link to={audioChapterHref(entry.destination.chapter, entry.destination.anchor)}>{destination?.title}</Link>
              {' · '}
              <Link to={audioChapterHref(entry.destination.chapter)}>{chapter?.title}</Link>
            </p>
          </section>
        )
      })}
    </>
  )
}

export default function AudioGlossaryChapter() {
  const { hash } = useLocation()
  return (
    <div className="audio-glossary-chapter">
      <AudioSection id="audio-unit-disambiguation" title="Which unit does this name refer to?">
        <p>Ask what one item holds, which clock it uses, and who assigned the boundary. A single second of stereo PCM at 48 kHz has 96,000 scalar values and 48,000 PCM frames, while coded frames, packets and chunks follow their own boundaries.</p>
        <dl className="audio-glossary-disambiguation">
          {disambiguationTerms.map((id) => (
            <div key={id}>
              <dt><TermLink id={id} /></dt>
              <dd>{termsById.get(id)?.definition}</dd>
            </div>
          ))}
        </dl>
        <p><Link to={audioChapterHref('samples-frames-packets-and-buffers', 'unit-hierarchy')}>Trace these units through one pipeline</Link>{' · '}
          <Link to={audioChapterHref(audioGlossarySlug, 'audio-calculator-index')}>Open the calculator index</Link></p>
      </AudioSection>
      <AudioSection id="audio-glossary" title="Glossary by letter and topic">
        <GlossaryEntries key={hash} />
      </AudioSection>
      <AudioSection id="audio-calculator-index" title="Calculator index">
        <p>Open each calculator in its chapter for editable inputs, assumptions and sources. Carry across the PCM rate, channel count and storage width when they refer to the same representation. Use the codec configuration’s decoded frames per unit, the stream’s own time base and the measured interval for encoded calculations.</p>
        <p><Link to={audioChapterHref(audioMathSlug, 'formulas')}>All Audio Mathematics formulas and sources</Link>{' · '}
          <Link to={audioChapterHref('interactive-audio-engineering-laboratory', 'audio-workbench')}>Change shared PCM, codec and timing settings together</Link></p>
        {calculatorGroups.map(({ title, entries }) => (
          <section className="audio-calculator-group" key={title}>
            <h3>{title}</h3>
            {entries.map((entry) => (
              <section className="audio-glossary-entry" key={entry.title}>
                <h4><Link to={audioChapterHref(entry.chapterSlug, entry.anchor)}>{entry.title}</Link></h4>
                <p><code>{entry.formula}</code></p>
                <p><strong>Units</strong> {entry.units}</p>
                <p>{entry.example}</p>
              </section>
            ))}
          </section>
        ))}
      </AudioSection>
    </div>
  )
}
