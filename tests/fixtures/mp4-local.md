# Local flat MP4 fixtures

`mp4-aac-48k.m4a` contains one mono 48 kHz AAC-LC track, 1,366 bytes total. `mp4-multitrack.mp4` interleaves packets from MPEG-4 video, mono 44.1 kHz AAC-LC and mono 48 kHz Opus tracks, 3,096 bytes total. Both files use flat sample tables.

FFprobe n9.1 reports the stream properties, packet file offsets and edited packet timestamps with this command. Run it for each fixture.

```sh
ffprobe -v error -show_packets -show_data \
  -show_entries 'stream=index,id,codec_name,sample_rate,time_base,start_pts,duration_ts,extradata:packet=stream_index,dts,pts,duration,size,pos:packet_side_data=skip_samples,discard_padding' \
  -of compact tests/fixtures/mp4-aac-48k.m4a
```

| Fixture and track | Stream time base | Edited duration in stream ticks | Packet offsets in bytes | Packet sizes in bytes | Edited DTS and PTS in stream ticks |
| --- | --- | ---: | --- | --- | --- |
| M4A AAC, track 1 | 1/48,000 | 3,840 | 819, 962, 1024, 1117, 1228 | 143, 62, 93, 111, 138 | −1024, 0, 1024, 2048, 3072 |
| MP4 MPEG-4 video, track 1 | 1/12,800 | 1,536 | 2321, 2620, 3034 | 36, 12, 12 | 0, 512, 1024 |
| MP4 AAC, track 2 | 1/44,100 | 3,528 | 2092, 2357, 2462, 2632, 2841 | 147, 57, 103, 160, 133 | −1024, 0, 1024, 2048, 3072 |
| MP4 Opus, track 3 | 1/48,000 | 4,800 | 2239, 2414, 2565, 2792, 2974, 3046 | 82, 48, 55, 49, 60, 50 | −312, 648, 1608, 2568, 3528, 4488 |

The two AAC tracks have decoder configuration bytes `11 88 56 e5 00` and `12 08 56 e5 00` respectively. FFprobe reports a 312-sample pre-skip for Opus. It reports 1,024 samples of leading skip for both AAC tracks and 256 and 568 samples of ending discard, respectively. Each AAC packet has a nominal duration of 1,024 media ticks. Each Opus packet has a nominal duration of 960 media ticks. The local inspector derives media DTS and PTS before applying the edit list, which accounts for the shifted packet timestamps in FFprobe.
