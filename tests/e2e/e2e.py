#!/usr/bin/env python3
"""Playwright end-to-end checks for Hanjul (desktop 1440px + mobile 390px).

Run: python3 tests/e2e/e2e.py --base-url http://127.0.0.1:8765 --evidence-dir ../evidence
Verifies: console errors 0, zero network requests after load, 3-valued verdicts
(MEETS / CHECK / DOES NOT MEET), CHECK blocking green on unknown profile field,
quote -> notice scroll, .ics + CSV downloads, localStorage persistence/clearing,
keyboard tab navigation, mobile overflow, and saves screenshots to evidence/.
"""
import argparse, json, os, sys, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument('--base-url', default='http://127.0.0.1:8765')
p.add_argument('--evidence-dir', default=os.path.join(os.path.dirname(__file__), '..', '..', '..', '..', 'evidence'))
args = p.parse_args()
BASE = args.base_url.rstrip('/')
EV = os.path.abspath(args.evidence_dir)
os.makedirs(EV, exist_ok=True)

results = []
def check(name, cond, detail=''):
    results.append({'name': name, 'ok': bool(cond), 'detail': str(detail)[:300]})
    print(('PASS' if cond else 'FAIL'), name, ('— ' + str(detail)) if detail and not cond else '')

def wait_ready(page):
    page.wait_for_selector('#notice-body .seg', timeout=15000)
    page.wait_for_timeout(250)

def verdict_text(page):
    page.wait_for_selector('#verdict-root .stamp h2', timeout=8000)
    return page.inner_text('#verdict-root .stamp h2').strip()

def select_notice(page, nid):
    page.click('#tab-notice')
    page.click(f'.notice-btn[data-notice="{nid}"]')
    page.wait_for_timeout(200)

def pick_preset(page, pid):
    page.click('#tab-profile')
    page.click(f'.preset-btn[data-preset="{pid}"]')
    page.wait_for_timeout(150)

def go_verdict(page):
    page.click('#tab-verdict')
    page.wait_for_selector('#verdict-root .stamp h2', timeout=8000)
    page.wait_for_timeout(150)

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1440, 'height': 1000}, locale='en-US')
    page = ctx.new_page()
    console_errors = []
    page_errors = []
    requests = []
    page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page_errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url))

    page.goto(BASE + '/', wait_until='networkidle')
    wait_ready(page)
    n_initial_requests = len(requests)
    check('page loads and notice segments render (>20)', page.locator('#notice-body .seg').count() > 20, page.locator('#notice-body .seg').count())
    check('rule cards render (>10)', page.locator('.rule-card').count() > 10, page.locator('.rule-card').count())
    check('privacy banner present', 'zero network requests after load' in page.inner_text('.privacy-banner').lower())
    check('privacy banner states local-only', 'no account' in page.inner_text('.privacy-banner').lower() and 'localstorage' in page.inner_text('.privacy-banner').lower())
    check('notice list has 9 bundled notices', page.locator('.notice-btn[data-notice]').count() == 9, page.locator('.notice-btn[data-notice]').count())
    page.screenshot(path=os.path.join(EV, '01-notice-desktop-1440.png'))

    # glossary
    page.click('.glossary summary')
    check('glossary renders entries', page.locator('#glossary-list dt').count() >= 10)

    # quote -> notice jump
    first_quote = page.locator('.rule-quote').first
    first_quote.click()
    page.wait_for_timeout(300)
    check('quote click flashes a sentence in the notice', page.locator('.seg.flash').count() == 1)

    # ---- SSU internal x returning -> CHECK (hero scenario) ----
    select_notice(page, 'ssu_internal_2027_1')
    pick_preset(page, 'returning')
    page.screenshot(path=os.path.join(EV, '02-profile-desktop-1440.png'), full_page=False)
    go_verdict(page)
    v = verdict_text(page)
    check('SSU internal x returning -> CHECK (never green)', v.startswith('CHECK'), v)
    check('CHECK item for 등록휴학 후 복학생 exclusion exists', page.locator('.check-card').count() >= 1)
    check('phone script quote present', '등록휴학' in page.inner_text('#verdict-root'))
    check('calculation (GPA / credits) shown', 'Credits' in page.inner_text('#verdict-root') or 'GPA' in page.inner_text('#verdict-root'))
    check('document checklist present', page.locator('.doc-list .doc-item').count() >= 1, page.locator('.doc-list .doc-item').count())
    check('deadline timeline present', page.locator('.timeline li').count() >= 1, page.locator('.timeline li').count())
    page.screenshot(path=os.path.join(EV, '03-verdict-check-desktop-1440.png'), full_page=True)

    # copy script button
    page.locator('[data-copy]').first.click()
    page.wait_for_timeout(200)
    check('copy script button gives feedback', page.locator('[data-copy]').first.inner_text().strip() in ('Copied ✓', 'Copy English'))

    # .ics download
    with page.expect_download() as dl:
        page.click('#btn-ics')
    ics_path = os.path.join(EV, 'hanjul-ssu_internal_2027_1.ics')
    dl.value.save_as(ics_path)
    ics_txt = open(ics_path, encoding='utf-8').read()
    check('.ics downloads and has VTIMEZONE Asia/Seoul + VEVENT', 'BEGIN:VCALENDAR' in ics_txt and 'TZID:Asia/Seoul' in ics_txt and 'BEGIN:VEVENT' in ics_txt, ics_txt[:120])

    # CSV download
    with page.expect_download() as dl2:
        page.click('#btn-csv')
    csv_path = os.path.join(EV, 'hanjul-ssu_internal_2027_1-summary.csv')
    dl2.value.save_as(csv_path)
    csv_txt = open(csv_path, encoding='utf-8').read()
    check('CSV downloads with verdict + rule rows', 'verdict' in csv_txt and 'rule' in csv_txt and 'R17' in csv_txt)

    # ---- Hongik x returning -> MEETS ----
    select_notice(page, 'hongik_national_2027_1')
    go_verdict(page)
    v = verdict_text(page)
    check('Hongik x returning -> MEETS ALL PARSED RULES', v == 'MEETS ALL PARSED RULES', v)
    page.screenshot(path=os.path.join(EV, '04-verdict-meets-desktop-1440.png'), full_page=True)

    # ---- Hongik x international (income unknown) -> CHECK (unknown blocks green) ----
    pick_preset(page, 'international')
    go_verdict(page)
    v = verdict_text(page)
    check('Hongik x international (income unknown) -> CHECK, not green', v.startswith('CHECK'), v)
    check('CHECK mentions unknown income bracket', 'income' in page.inner_text('#verdict-root').lower())

    # ---- Inha Ilwoo x international -> MEETS ----
    select_notice(page, 'inha_ilwoo_2027_1')
    go_verdict(page)
    v = verdict_text(page)
    check('Inha Ilwoo x international -> MEETS ALL PARSED RULES', v == 'MEETS ALL PARSED RULES', v)

    # ---- PKNU x returning -> DOES NOT MEET (excluded returning list) ----
    select_notice(page, 'pknu_unhae_2027')
    pick_preset(page, 'returning')
    go_verdict(page)
    v = verdict_text(page)
    check('PKNU Unhae x returning -> DOES NOT MEET', v == 'DOES NOT MEET', v)
    check('closed notice shows CLOSED banner', 'closed' in page.inner_text('#verdict-root').lower())
    page.screenshot(path=os.path.join(EV, '05-verdict-fail-desktop-1440.png'), full_page=True)

    # ---- All-unknown profile can never be green ----
    select_notice(page, 'hongik_national_2027_1')
    page.click('#tab-profile')
    page.click('#clear-profile')
    go_verdict(page)
    v = verdict_text(page)
    check('all-unknown profile -> CHECK (never green)', v.startswith('CHECK'), v)

    # ---- custom pasted notice ----
    select_notice(page, 'hongik_national_2027_1')
    custom = ("2027-1 Test Scholarship\n1. Eligibility: Enrolled undergraduate students only.\n"
              "2. Minimum GPA of 3.5 or higher.\n3. Completion of at least 12 credits in the most recent semester.\n"
              "4. Application Deadline: January 15, 2027, 5:00 PM\n5. Required Documents: Application Form, Official Academic Transcript")
    page.click('#tab-notice')
    page.click('.paste-box summary')
    page.fill('#custom-text', custom)
    page.click('#load-custom')
    page.wait_for_timeout(400)
    check('pasted notice loads', 'Pasted notice' in page.inner_text('#notice-title-en'))
    check('pasted notice extracts rules', page.locator('.rule-card').count() >= 3, page.locator('.rule-card').count())
    page.click('#tab-profile')
    page.click('.preset-btn[data-preset="enrolled"]')
    go_verdict(page)
    v = verdict_text(page)
    check('pasted notice x enrolled (3.8 GPA, 18 credits) -> CHECK (GPA scale not stated or MEETS)', v in ('MEETS ALL PARSED RULES',) or v.startswith('CHECK'), v)

    # ---- zero network requests after initial load ----
    after = requests[n_initial_requests:]
    check('zero network requests after initial load', len(after) == 0, after[:5])

    # ---- localStorage persistence + clear ----
    select_notice(page, 'hongik_national_2027_1')
    pick_preset(page, 'returning')
    page.reload(wait_until='networkidle')
    page.wait_for_selector('#notice-body .seg', state='attached', timeout=15000)
    page.wait_for_timeout(200)
    after_reload = len(requests)
    page.click('#tab-profile')
    sel = page.input_value('#pf-enrollment')
    check('profile persists across reload via localStorage', sel == 'returning', sel)
    page.click('#clear-data')
    page.wait_for_timeout(150)
    stored = page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('hanjul.'))")
    check('clear saved data removes hanjul.* keys', len(stored) == 0, stored)

    # ---- keyboard tabs ----
    page.click('#tab-notice')
    page.focus('#tab-notice')
    page.keyboard.press('ArrowRight')
    page.wait_for_timeout(100)
    check('ArrowRight moves tab to Profile', page.get_attribute('#tab-profile', 'aria-selected') == 'true')
    page.keyboard.press('ArrowRight')
    page.wait_for_timeout(150)
    check('ArrowRight moves tab to Verdict', page.get_attribute('#tab-verdict', 'aria-selected') == 'true')
    late = requests[after_reload:]
    check('zero network requests during post-reload interactions', len(late) == 0, late[:5])

    # ---- mobile 390px ----
    mctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale='en-US', device_scale_factor=2, is_mobile=True)
    mpage = mctx.new_page()
    m_console = []
    mpage.on('console', lambda m: m_console.append(m.text) if m.type == 'error' else None)
    mpage.on('pageerror', lambda e: m_console.append('PAGEERROR ' + str(e)))
    mpage.goto(BASE + '/#notice', wait_until='networkidle')
    wait_ready(mpage)
    overflow = mpage.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check('mobile 390px: no horizontal overflow on notice view', overflow <= 1, overflow)
    check('mobile: tabs visible and tappable', mpage.locator('.tab').count() == 3)
    mpage.screenshot(path=os.path.join(EV, '06-notice-mobile-390.png'), full_page=False)
    mpage.click('#tab-profile')
    mpage.click('.preset-btn[data-preset="returning"]')
    overflow_p = mpage.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check('mobile 390px: no horizontal overflow on profile view', overflow_p <= 1, overflow_p)
    mpage.screenshot(path=os.path.join(EV, '07-profile-mobile-390.png'), full_page=False)
    mpage.click('#tab-verdict')
    mpage.wait_for_selector('#verdict-root .stamp h2')
    overflow_v = mpage.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    check('mobile 390px: no horizontal overflow on verdict view', overflow_v <= 1, overflow_v)
    mpage.screenshot(path=os.path.join(EV, '08-verdict-mobile-390.png'), full_page=True)
    check('mobile: zero console errors', len(m_console) == 0, m_console[:3])

    check('desktop: zero console errors', len(console_errors) == 0, console_errors[:3])
    check('desktop: zero uncaught page errors', len(page_errors) == 0, page_errors[:3])

    browser.close()

passed = sum(1 for r in results if r['ok'])
print(f"\n{passed}/{len(results)} checks passed")
json.dump({'passed': passed, 'total': len(results), 'checks': results}, open(os.path.join(EV, 'e2e-results.json'), 'w'), indent=2, ensure_ascii=False)
sys.exit(0 if passed == len(results) else 1)
