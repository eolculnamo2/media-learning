# Mono Ogg Opus fixture

`opus-mono-48k.opus` contains a synthesized 997 Hz sine tone, with 3,600 samples at 48 kHz before encoding. FFmpeg and ffprobe both reported version n9.1. Regenerate the input and encode it with the local libopus encoder.

```sh
ffmpeg -f lavfi -i 'sine=frequency=997:sample_rate=48000:duration=0.075' \
  -map_metadata -1 -c:a libopus -application audio -frame_duration 20 -b:a 32k \
  -serial_offset 17 -fflags +bitexact -flags:a +bitexact tests/fixtures/opus-mono-48k.opus
ffprobe -v error \
  -show_entries 'stream=codec_name,sample_rate,channels,time_base,start_pts,duration_ts:packet=pts,duration,size:packet_side_data=side_data_type,skip_samples,discard_padding' \
  -of json tests/fixtures/opus-mono-48k.opus
```

The archived file is 504 bytes and has SHA-256 `2f1286352d706504a3303b8f3b15d491862baa6d6ed2e2ef8f1ec902f693a9e2`. Encoded sizes can vary with the encoder version. ffprobe reported Opus, mono, a 48,000 Hz sample rate, time base `1/48000`, start PTS 0 and stream duration 3,912 ticks.

| Packet | ffprobe PTS | ffprobe duration | Payload bytes | Skip samples | Discard padding |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | −312 | 960 | 102 | 312 | 0 |
| 2 | 648 | 960 | 68 | | |
| 3 | 1,608 | 960 | 61 | | |
| 4 | 2,568 | 960 | 68 | | |
| 5 | 3,528 | 72 | 52 | 0 | 888 |

The two header pages use granule zero. The final page carries all five audio packets and ends at granule 3,912. The five TOCs each describe 960 ticks before trimming. The presentation contains 3,600 samples after subtracting pre-skip from the final granule. The synthetic crossing example is generated in `src/components/audio/opusExamples.ts`.
