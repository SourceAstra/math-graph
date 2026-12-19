#!/usr/bin/env python3
"""从 chapters_base.json、sections_data.json、kg_base.json 与前端模块构建单文件 app/index.html"""
import json
import pathlib

here = pathlib.Path(__file__).resolve().parent
chapters = json.loads((here / 'chapters_base.json').read_text(encoding='utf8'))
sections_data = json.loads((here / 'sections_data.json').read_text(encoding='utf8'))
kg_base = json.loads((here / 'kg_base.json').read_text(encoding='utf8'))

assert len(chapters) == 32, f'expected 32 chapters, got {len(chapters)}'
for i, c in enumerate(chapters):
    secs = sections_data.get(str(i), [])
    assert secs, f'missing sections for chapter {i}'
    for s in secs:
        for dk in s.get('demo_ks', []):
            assert 0 <= dk < len(c['demos']), f'bad demo_k {dk} in chapter {i} section {s["id"]}'
    c['sections'] = secs

total_demos = sum(len(c['demos']) for c in chapters)
total_sections = sum(len(c['sections']) for c in chapters)
assert all(c['demos'] for c in chapters), 'every chapter must have >= 1 demo'
assert total_demos == 55, f'expected 55 demos, got {total_demos}'

esc_json = lambda obj: json.dumps(obj, ensure_ascii=False).replace('</', '<\\/')
data = f'const CHAPTERS = {esc_json(chapters)};\nconst KG_BASE = {esc_json(kg_base)};\nwindow.CHAPTERS = CHAPTERS; window.KG_BASE = KG_BASE;'
prompt = f"const LLM_PROMPT = {esc_json((here / 'SCENE_SPEC.md').read_text(encoding='utf8'))};"
js = '\n'.join((here / f).read_text(encoding='utf8') for f in ('native.js', 'scene.js', 'scenes.js', 'store.js', 'llm.js', 'kg.js'))
out = (here / 'shell.html').read_text(encoding='utf8')
out = out.replace('/*__DATA__*/', data).replace('/*__PROMPT__*/', prompt).replace('/*__NATIVE__*/', js)
for marker in ('/*__DATA__*/', '/*__PROMPT__*/', '/*__NATIVE__*/'):
    assert marker not in out, f'unreplaced marker {marker}'

dst = here / 'index.html'
dst.write_text(out, encoding='utf8')
print('written', dst, len(out) // 1024, 'KB,', len(chapters), 'chapters,', total_sections, 'sections,', total_demos, 'demos')
