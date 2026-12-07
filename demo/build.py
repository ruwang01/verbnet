import base64
import argparse
import json
from pathlib import Path


project = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser()
parser.add_argument('--audio-pack', type=Path)
parser.add_argument('--require-complete-audio', action='store_true')
parser.add_argument('--output', type=Path)
args = parser.parse_args()
source = project / 'demo'
output = project / 'outputs'
word_data = json.loads((output / 'HSK一级动词语义网络.json').read_text(encoding='utf-8'))
payload = json.dumps(word_data, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')


def embedded_image(name, content_type):
    asset = source / name
    if not asset.is_file():
        return None
    image = base64.b64encode(asset.read_bytes()).decode('ascii')
    return f'data:{content_type};base64,{image}'


assets = {
    'puppy': embedded_image('puppy-mascot.webp', 'image/webp'),
    'puppyRest': embedded_image('puppy-rest.webp', 'image/webp'),
    'puppyStanding': embedded_image('puppy-standing.webp', 'image/webp'),
    'collegeLogo': embedded_image('bnu-college-logo.png', 'image/png'),
}
audio = {}
if args.audio_pack:
    index = json.loads((args.audio_pack/'manifest.json').read_text(encoding='utf-8'))
    for text, filename in index.items():
        clip = args.audio_pack/filename
        if clip.is_file():
            audio[text] = 'data:audio/mp4;base64,' + base64.b64encode(clip.read_bytes()).decode('ascii')
    if args.require_complete_audio and len(index) != len(audio):
        parser.error(f'Only {len(audio)} of {len(index)} clips are available.')
elif args.require_complete_audio:
    parser.error('--require-complete-audio requires --audio-pack')
template = (source / 'index.html').read_text(encoding='utf-8')
parts = {
    '/* DEMO_STYLES */': (source / 'styles.css').read_text(encoding='utf-8'),
    '/* DEMO_SCRIPT */': '\n'.join((source / name).read_text(encoding='utf-8') for name in ('practice-content.js', 'practice.js', 'app.js')),
    'DEMO_WORD_DATA': payload,
    'DEMO_SITE_ASSETS': json.dumps(assets, separators=(',', ':')),
    'DEMO_SPEECH_PACK': json.dumps(audio, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c'),
}
for placeholder, text in parts.items():
    assert template.count(placeholder) == 1
    template = template.replace(placeholder, text)

path = args.output or output / '词语搭档-HSK一级Demo.html'
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(template, encoding='utf-8')
print(f'{path.name} · {path.stat().st_size:,} bytes · {len(audio)} embedded audio clips')
