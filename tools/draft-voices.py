"""Free rough drafts of spoken lines, for lines whose words may still change. Finals are recorded in ElevenLabs.

  pip install kokoro-onnx soundfile        (ffmpeg and node must be there too)
  python3 tools/draft-voices.py            drafts every line in src/ui/lines.ts that has no recording yet
  python3 tools/draft-voices.py fibi-call-0 frank-ok-2     drafts these lines again (only lines that are still drafts)
  python3 tools/draft-voices.py --list     which lines are still drafts, and so still need a final

Voice: Kokoro 82M (model and voices Apache 2.0, kokoro-onnx MIT). It runs on the CPU and needs no account.
Drafts are listed in src/voices/drafts.txt. When a final replaces one, take its name off that list.
"""
import json, subprocess, sys, tempfile, urllib.request
from pathlib import Path

ROOT = Path.cwd()  # run it from the top of the repository
VOICES, DRAFTS = ROOT / 'src/voices', ROOT / 'src/voices/drafts.txt'
MODELS = Path.home() / '.cache/kokoro'
FROM = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
# who: voice, speed, pitch (1 is the voice's own), lowest sound the radio lets through
CAST = {
    'axeboy': ('am_fenrir', 1.1, .94, 150), 'almo': ('am_michael', 1.0, 1, 150), 'unclebob': ('am_onyx', .85, .92, 150),
    'ballgame': ('am_puck', 1.15, 1, 150), 'firo': ('am_echo', .95, .9, 150), 'fibi': ('bf_emma', 1.1, 1.05, 230),
    'eagle': ('af_bella', 1.1, 1, 230), 'frank': ('am_eric', 1.0, .95, 150), 'crew': ('am_liam', 1.1, 1, 150),
    'gary': ('am_santa', 1.0, 1, 150), 'seaf': ('am_adam', 1.1, 1.06, 170), 'brasch': ('bm_george', .95, .86, 110), 'ship': ('af_kore', .95, 1, 230),
}

SAY = {'Fibi': 'Feebee', 'SEAF': 'Seef'}  # names it reads wrong


def words():
    """Every line in the game, by the name of its recording."""
    code = ("import(process.argv[1]).then(({ LINES }) => console.log(JSON.stringify(Object.fromEntries(Object.entries(LINES).flatMap(([who, g]) =>"
            " Object.entries(g).flatMap(([what, said]) => said.map((text, i) => [`${who}-${what}-${i}`, text])))))))")
    with tempfile.TemporaryDirectory() as d:
        copy = Path(d) / 'lines.mts'
        copy.write_text((ROOT / 'src/ui/lines.ts').read_text())
        return json.loads(subprocess.run(['node', '--experimental-strip-types', '-e', code, str(copy)], capture_output=True, text=True, check=True).stdout)


def main(asked):
    drafts = set(DRAFTS.read_text().split()) if DRAFTS.exists() else set()
    if asked == ['--list']:
        return print('\n'.join(sorted(drafts)) or 'No drafts: every line is a final.')
    lines = words()
    for name in asked:
        if name not in lines: sys.exit(f'{name} is not in src/ui/lines.ts')
        if (VOICES / f'{name}.mp3').exists() and name not in drafts: sys.exit(f'{name} is a final recording, so it stays')
    todo = asked or [n for n in lines if not (VOICES / f'{n}.mp3').exists()]
    if not todo: return print('Every line has a recording already.')

    import soundfile
    from kokoro_onnx import Kokoro
    MODELS.mkdir(parents=True, exist_ok=True)
    for f in ('kokoro-v1.0.onnx', 'voices-v1.0.bin'):
        if not (MODELS / f).exists():
            urllib.request.urlretrieve(FROM + f, MODELS / (f + '.part'))
            (MODELS / (f + '.part')).rename(MODELS / f)
    kokoro = Kokoro(str(MODELS / 'kokoro-v1.0.onnx'), str(MODELS / 'voices-v1.0.bin'))
    for name in todo:
        voice, speed, pitch, low = CAST[name.split('-')[0]]
        text = lines[name]
        for who, said in SAY.items(): text = text.replace(who, said)
        sound, rate = kokoro.create(text, voice=voice, speed=speed, lang='en-gb' if voice[0] == 'b' else 'en-us')
        radio = (f'asetrate={round(rate * pitch)},aresample={rate},atempo={1 / pitch:.4f},highpass=f={low},lowpass=f=5200,'
                 'loudnorm=I=-18.5:TP=-2:LRA=11')
        with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
            soundfile.write(wav.name, sound, rate)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav.name, '-af', radio, '-ac', '1', '-ar', '24000', '-b:a', '40k', str(VOICES / f'{name}.mp3')], check=True)
        drafts.add(name)
        DRAFTS.write_text('\n'.join(sorted(drafts)) + '\n')
        print(f'{name}  {len(sound) / rate:.1f}s  {lines[name]}')


main(sys.argv[1:])
