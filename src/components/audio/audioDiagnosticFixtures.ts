export const diagnosticFixtures = {
  adts: {
    title: 'ADTS header and packet boundaries',
    path: 'tests/fixtures/aac-lc-48k.aac',
    command: "ffprobe -v error -show_entries 'stream=profile,sample_rate,channels,time_base:packet=pos,size,pts,duration' -of compact tests/fixtures/aac-lc-48k.aac",
    output: 'packet|pts=0|duration=602112|size=162|pos=0\npacket|pts=602112|duration=602112|size=73|pos=162\npacket|pts=1204224|duration=602112|size=99|pos=235\npacket|pts=1806336|duration=602112|size=14|pos=334\nstream|profile=LC|sample_rate=48000|channels=2|time_base=1/28224000',
    interpretation: 'Each size advances exactly to the next position and the final end is byte 348. The ratio 602112/28224000 s equals 1024/48000 s. These packet durations are ffprobe stream ticks.',
  },
  trim: {
    title: 'AAC trim in flat MP4',
    path: 'tests/fixtures/mp4-aac-48k.m4a',
    command: "ffprobe -v error -select_streams a:0 -show_packets -show_entries 'packet=dts,duration,pos,size:packet_side_data=skip_samples,discard_padding:stream=sample_rate,time_base,duration_ts' -of compact tests/fixtures/mp4-aac-48k.m4a",
    output: 'packet|dts=-1024|duration=1024|size=143|pos=819|side_datum/skip_samples:skip_samples=1024|side_datum/skip_samples:discard_padding=0\npacket|dts=0|duration=1024|size=62|pos=962\npacket|dts=1024|duration=1024|size=93|pos=1024\npacket|dts=2048|duration=1024|size=111|pos=1117\npacket|dts=3072|duration=1024|size=138|pos=1228|side_datum/skip_samples:skip_samples=0|side_datum/skip_samples:discard_padding=256\nstream|sample_rate=48000|time_base=1/48000|duration_ts=3840',
    interpretation: 'Five coded units imply 5120 decoded frames. Applying 1024 leading skip and 256 ending discard gives 3840 presented frames (80 ms). Negative first DTS is the edited demux view.',
  },
  fragments: {
    title: 'Decode end at an fMP4 fragment boundary',
    path: 'tests/fixtures/fragmented-audio.mp4',
    command: 'ffprobe -v error -select_streams a:0 -show_entries packet=dts,duration,pos,size -of compact tests/fixtures/fragmented-audio.mp4',
    output: 'packet|dts=3163|duration=1024|size=77|pos=1749\npacket|dts=4187|duration=1024|size=78|pos=1826\npacket|dts=5211|duration=1024|size=80|pos=2506\npacket|dts=6235|duration=1024|size=91|pos=2586',
    interpretation: 'The parsed track-1 tfdt of the second fragment is 5211. It matches 4187 + 1024, the end inferred from the previous fragment. Payload positions legitimately jump across boxes and other track data.',
  },
} as const
