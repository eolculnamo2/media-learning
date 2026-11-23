import { useEffect, useRef, useState } from 'react'
import { soundPreviewSamples } from './soundModel'

type PreviewName = 'waveform' | 'mix' | 'harmonics'

interface PreviewSession {
  context: AudioContext
  source: AudioBufferSourceNode
}

function releasePreview(session: PreviewSession) {
  session.source.onended = null
  session.source.disconnect()
  void session.context.close().catch(() => {})
}

export function useSoundPreview() {
  const session = useRef<PreviewSession | null>(null)
  const [status, setStatus] = useState<{ name: PreviewName; message: string } | null>(null)
  const [active, setActive] = useState<PreviewName | null>(null)

  function release() {
    const current = session.current
    session.current = null
    if (current) releasePreview(current)
  }

  useEffect(() => () => {
    const current = session.current
    session.current = null
    if (current) releasePreview(current)
  }, [])

  function stop() {
    release()
    setActive(null)
    if (active) setStatus({ name: active, message: 'Preview stopped.' })
  }

  async function play(name: PreviewName, pressureAt: (seconds: number) => number) {
    release()
    setActive(name)
    setStatus({ name, message: `Starting ${name} preview…` })
    let context: AudioContext | undefined
    let current: PreviewSession | undefined
    try {
      context = new AudioContext()
      current = { context, source: context.createBufferSource() }
      session.current = current
      const sampleRateHz = 48000
      const samples = soundPreviewSamples(sampleRateHz, pressureAt)
      current.source.buffer = context.createBuffer(1, samples.length, sampleRateHz)
      current.source.buffer.getChannelData(0).set(samples)
      current.source.connect(context.destination)
      await context.resume()
      if (session.current !== current) return

      current.source.onended = () => {
        if (session.current !== current) return
        release()
        setActive(null)
        setStatus({ name, message: 'Preview finished.' })
      }
      current.source.start()
      setStatus({ name, message: `Playing ${name} preview.` })
    } catch {
      if (current && session.current !== current) return
      if (current) release()
      else if (context) void context.close().catch(() => {})
      setActive(null)
      setStatus({ name, message: 'Audio preview unavailable. Try Play again.' })
    }
  }

  return { active, status, play, stop }
}

export type SoundPreview = ReturnType<typeof useSoundPreview>
