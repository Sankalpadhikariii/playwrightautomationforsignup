# Signup Automation (Playwright + TypeScript)

Automates the full agency signup flow on https://authorized-partner.vercel.app/
with no manual steps, including the email OTP.

## What the script does
1. Opens the site, clicks "Join Us Now", accepts the terms
2. Fills account details (name, email, phone, password)
3. Creates a temporary inbox through the mail.tm API, reads the 6 digit OTP
   from the email, and submits it
4. Fills agency details, experience, and preferences
5. Uploads two small generated PNG files as documents
6. Submits the form

## Prerequisites
- Node.js v22.17.0
- Internet access (the site and api.mail.tm)

## Setup
npm install
npx playwright install chromium

## Run
npx playwright test
npx playwright show-report

## Environment
- Language: TypeScript
- Framework: Playwright Test 1.65.1
- Browser: Chromium (installed by Playwright)
- OS used: Windows

## Test data
Generated fresh on every run, nothing is hardcoded:
- Email: a new temporary mail.tm address
- Name: Test User<random digits>
- Phone and password: randomly generated
- Agency details use sample values (Nepal, Kathmandu, www.google.com)
- Upload files are 1x1 PNG images created in memory
No real accounts or personal details are used.

## Submission files
- tests/signup_automation_script.spec.ts: the automation script
- submission/demo_video.webm: screen recording of a passing run
- submission/test_report.pdf: Playwright HTML report of a passing run

## Notes
- The OTP is fetched by polling the mail.tm inbox for up to 120 seconds.
- Video, screenshots, and trace are saved in test-results/ on each run.
- The script passed on repeated runs.
- If mail.tm rate limits, wait a minute and run again.