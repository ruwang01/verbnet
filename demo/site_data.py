"""Shared vocabulary and speech inputs for the single-page build."""

import json
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'demo'
WORD_AUDIO_PACKS = {
    'hanyuq-levels-3-6.zip': range(3, 7),
    'hanyuq-levels-7-9.zip': (7,),
}
WORD_FILES = (
    ROOT / 'outputs' / 'HSK一级动词语义网络.json',
    ROOT / 'outputs' / 'HSK二级动词语义网络.json',
    ROOT / 'outputs' / 'HSK三级动词语义网络.json',
    ROOT / 'outputs' / 'HSK四级动词语义网络.json',
    ROOT / 'outputs' / 'HSK五级动词语义网络.json',
    ROOT / 'outputs' / 'HSK六级动词语义网络.json',
)
PRACTICE_FILES = (
    'practice-content.js',
    'practice-level-two.js',
    'practice-level-three.js',
    'practice-level-four.js',
    'practice-level-five.js',
    'practice-level-six.js',
)


def word_data():
    levels = [json.loads(path.read_text(encoding='utf-8')) for path in WORD_FILES]
    entries = [entry for level in levels for entry in level['entries']]
    if len(entries) != len({entry['id'] for entry in entries}):
        raise ValueError('Vocabulary entries must have unique IDs across levels.')
    return {
        'entries': entries,
        'statistics': {'patterns': sum(level['statistics']['patterns'] for level in levels)},
    }


def utterances(entries, *, include_headwords=True):
    texts = set()
    for entry in entries:
        if include_headwords:
            texts.add(entry['display_word'])
        for sense in entry['senses']:
            texts.add(sense['example']['zh'])
            for pattern in sense['patterns']:
                texts.add(pattern.get('spoken_zh', pattern['zh']))
                texts.add(pattern['example']['zh'])
    for name in PRACTICE_FILES:
        practice = (DEMO / name).read_text(encoding='utf-8')
        texts.update(re.findall(r"\baudio:\s*'([^']+)'", practice))
    app = (DEMO / 'app.js').read_text(encoding='utf-8')
    mood_lines = app.split('function petStatus(', 1)[1].split('function meter(', 1)[0]
    for expression in re.findall(r"\bline:\s*(.*?)\s*\}", mood_lines):
        texts.update(re.findall(r"'([^']+)'", expression))
    return sorted(texts, key=lambda text: (len(text), text))
