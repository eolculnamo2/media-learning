# Local WAVE fixtures

FFmpeg and ffprobe n9.1 generated these silent files. The first exercises classic RIFF with a WAVE_FORMAT_EXTENSIBLE PCM format. The second forces RF64 and uses nine mono 8-bit frames so the data chunk has one pad byte.

```sh
ffmpeg -f lavfi -i anullsrc=r=48000:cl=5.1 -t 0.006 -c:a pcm_s24le -fflags +bitexact tests/fixtures/wave-extensible-51.wav
ffmpeg -f lavfi -i anullsrc=r=8000:cl=mono -af atrim=end_sample=9 -c:a pcm_u8 -rf64 always -fflags +bitexact tests/fixtures/wave-rf64-mono.wav
ffprobe -v error -show_entries stream=codec_name,sample_rate,channels,channel_layout,bits_per_sample,duration_ts,time_base -of json tests/fixtures/wave-extensible-51.wav
ffprobe -v error -show_entries stream=codec_name,sample_rate,channels,channel_layout,bits_per_sample,duration_ts,time_base -of json tests/fixtures/wave-rf64-mono.wav
```

| File | ffprobe codec | Rate | Channels | Width | Time base | Duration ticks |
| --- | --- | ---: | --- | ---: | --- | ---: |
| `wave-extensible-51.wav` | `pcm_s24le` | 48,000 Hz | 6 (5.1) | 24 bits | 1/48000 | 288 |
| `wave-rf64-mono.wav` | `pcm_u8` | 8,000 Hz | 1 | 8 bits | 1/8000 | 9 |

The 5,252 B RIFF fixture has a 40 B fmt payload. The GUID is 00000001-0000-0010-8000-00aa00389b71, the valid bits field is 24, and the speaker mask is 0x3f. The data payload begins at 68 and ends at 5,252. SHA-256 is `dc2e42ec176cbaf84835659651b737a2857c67d9e6869571142f91949fc9c18c`.

The 90 B RF64 fixture contains 0xffffffff in both 32-bit size fields. Its ds64 declares 82 B for the form size, 9 B for the data size, 9 samples, and an empty table. The payload occupies [80, 89) and the pad occupies [89, 90). SHA-256 is `4fa463808b4b962036a22b57a5aff7bd1be7cdc18e9358375910682cf44d05d7`.

The small synthetic example with an odd JUNK chunk is generated in `src/components/audio/waveExample.ts`. The real Ogg Opus case uses the existing [mono Ogg Opus fixture](opus-mono-48k.md).
