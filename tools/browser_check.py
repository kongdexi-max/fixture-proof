"""Optional smoke test. Run npm run build before this script. Uses only the public example."""
import argparse
import json
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / 'examples' / 'four-point'
INDEX = SAMPLE / 'FourPoint.eprj3'
PCB = SAMPLE / 'pcb' / 'FourPoint.epcb2'
ENTRY = (ROOT / 'dist' / 'index.html').as_uri()
PRIMARY = 'drive,forward,reverse\n1,-101,-101\n2,1-10,1-10\n3,01-1,01-1\n4,101-,101-\n'
JUMPER = 'drive,forward,reverse\n1,-110,-110\n2,1-11,1-11\n3,11-1,11-1\n4,011-,011-\n'


def upload(page, query, name, body, kind='text/csv'):
    page.set_input_files(query, {'name': name, 'mimeType': kind, 'buffer': body.encode()})


def check(browser, width, height):
    page = browser.new_page(viewport={'width': width, 'height': height},
                            reduced_motion='reduce', is_mobile=width < 750)
    page.set_default_timeout(8000)
    errors, remote = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: remote.append(r.resource_type) if r.url.startswith(('http:', 'https:')) else None)

    def status(name):
        page.wait_for_selector('[data-status="' + name + '"]')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors

    page.goto(ENTRY)
    assert '检查测试机' in page.inner_text('h1')
    assert '软件' in page.inner_text('.lead p')
    page.click('a.primary[href="#switch"]')
    page.click('[data-side="2"]')
    assert '左灯亮了' in page.inner_text('h1')
    page.click('a.primary[href="#pass"]')
    page.wait_for_selector('[data-verdict="合格"]')
    page.click('#repeat')
    page.click('a.primary[href="#path"]')
    page.click('#swapRig')
    assert '异常' in page.text_content('.diagram')
    page.click('a.primary[href="#check"]')
    page.click('#retest')
    page.wait_for_selector('[data-verdict="不合格"]')
    page.click('#compareRun')
    status('different')
    page.click('.mast a[href="#start"]:not(.wordmark)')
    page.click('#shortcut')
    page.click('[data-test="symmetric"]')
    page.click('#seeResult')
    status('ambiguous')
    page.click('[data-try="1"]')
    status('different')
    page.click('#undo')
    status('ambiguous')

    page.click('.import')
    page.set_input_files('#projectFile', str(INDEX))
    page.wait_for_function('document.querySelector("#boardNames").textContent.includes("FourPoint")')
    page.set_input_files('#pcbFile', str(PCB))
    page.click('#loadProject')
    for line in (42, 46, 50, 54):
        page.click(f'[data-line="{line}"]')
    for idx in (0, 1):
        page.uncheck(f'[data-possible="{idx}"]')
    page.click('#startRecord')
    status('rescan')
    upload(page, '[data-csv] input', 'primary.csv', PRIMARY)
    page.click('[data-apply]')
    status('ambiguous')
    assert not page.locator('[data-try]').count()
    page.click('[data-tab="raw"]')
    page.fill('textarea', PRIMARY.replace('-101', '-111'))
    assert page.is_disabled('#export')
    page.click('[data-discard]')
    page.click('[data-tab="review"]')
    page.select_option('#pos1', '3')
    page.select_option('#pos2', '4')
    assert '区分不了' in page.inner_text('#outcomes')
    page.select_option('#pos1', '1')
    page.select_option('#pos2', '3')
    upload(page, '[data-check-csv] input', 'test.csv', JUMPER)
    page.wait_for_function('!document.querySelector("[data-apply]").disabled')
    assert page.is_disabled('#export')
    page.click('[data-apply]')
    status('different')
    with page.expect_download() as download:
        page.click('#export')
    path = download.value.path()
    data = json.loads(path.read_text('utf-8'))
    assert data['diagnosis']['remaining'] == 1
    assert data['run']['origin'] == 'entry'
    cli = subprocess.run(['node', 'cli.mjs', 'audit', str(INDEX), str(PCB), str(path)],
                         cwd=ROOT, capture_output=True, timeout=15)
    assert cli.returncode == 2 and json.loads(cli.stdout) == data
    data['run']['binding']['pcbHash'] = '0000'
    upload(page, '#record', 'other.json', json.dumps(data), 'application/json')
    page.wait_for_selector('#err:visible')
    assert '指纹' in page.inner_text('#err')
    assert not page.is_visible('.outcome') and page.is_disabled('#export')
    page.click('#discard')
    status('different')
    page.click('#undo')
    page.select_option('#kind', 'direct')
    page.select_option('#actual', '3')
    page.click('#applyDirect')
    status('consistent')
    page.click('.mast a[href="#timing"]')
    page.wait_for_selector('.timing-plot')
    assert not remote and not errors, (remote, errors)
    print(f'{width} x {height} passed')
    page.close()


if __name__ == '__main__':
    options = argparse.ArgumentParser()
    options.add_argument('--chrome', help='installed Chromium or Chrome executable')
    options.add_argument('--flat', action='store_true', help='test the no-WebGL fallback')
    args = options.parse_args()
    with sync_playwright() as pw:
        engine = pw.chromium.launch(executable_path=args.chrome, headless=True,
                                    args=['--disable-webgl'] if args.flat else [])
        try:
            for dims in ((1366, 768), (390, 844), (320, 660)):
                check(engine, *dims)
        finally:
            engine.close()
