import { test, expect, APIRequestContext } from '@playwright/test';
import { Buffer } from 'buffer';

const MAIL_API = 'https://api.mail.tm';

// 1x1 PNG used for the document uploads
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const file = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

async function createInbox(request: APIRequestContext) {
  const domainsRes = await request.get(`${MAIL_API}/domains`);
  expect(domainsRes.ok(), `mail.tm /domains -> ${domainsRes.status()}`).toBeTruthy();
  const domainList: string[] = (await domainsRes.json())['hydra:member'].map((d: any) => d.domain);
  console.log('mail.tm domains:', domainList);

  for (const domain of domainList) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const password = `Mail-${id}-Pw1!`;

    const created = await request.post(`${MAIL_API}/accounts`, {
      data: { address: `qa.${id}@${domain}`, password },
    });
    if (!created.ok()) {
      console.log(`create on ${domain} -> ${created.status()} ${await created.text()}`);
      continue;
    }
    const account = await created.json();
    const address: string = account.address; // use exactly what mail.tm stored
    console.log('mail.tm account created:', address);

    for (let attempt = 1; attempt <= 4; attempt++) {
      await new Promise((r) => setTimeout(r, 2000));
      const tokenRes = await request.post(`${MAIL_API}/token`, { data: { address, password } });
      if (tokenRes.ok()) {
        const token = (await tokenRes.json()).token;
        if (token) return { address, token: token as string };
      }
      console.log(`token on ${domain}, attempt ${attempt} -> ${tokenRes.status()} ${await tokenRes.text()}`);
    }
  }
  throw new Error('Could not get a mail.tm token on any domain');
}

async function waitForOtp(request: APIRequestContext, token: string): Promise<string> {
  const headers = { Authorization: `Bearer ${token}` };
  const deadline = Date.now() + 120_000;
  let lastStatus = 'no response yet';

  while (Date.now() < deadline) {
    try {
      const listRes = await request.get(`${MAIL_API}/messages`, { headers });
      lastStatus = `GET /messages -> ${listRes.status()}`;

      if (listRes.ok()) {
        const list = JSON.parse((await listRes.text()) || '{}');
        const first = list['hydra:member']?.[0];

        if (first) {
          const msgRes = await request.get(`${MAIL_API}/messages/${first.id}`, { headers });
          lastStatus = `GET /messages/id -> ${msgRes.status()}`;

          if (msgRes.ok()) {
            const msg = JSON.parse((await msgRes.text()) || '{}');
            const match = `${msg.subject ?? ''} ${msg.text ?? ''} ${msg.intro ?? ''}`.match(/\b\d{6}\b/);
            if (match) return match[0];
            lastStatus = `email arrived but no 6 digit code found: ${msg.subject}`;
          }
        } else {
          lastStatus = 'inbox empty, waiting for email';
        }
      }
    } catch (err) {
      lastStatus = `request error: ${(err as Error).message}`;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`OTP not received in 120s. Last status: ${lastStatus}`);
}

test('agency signup flow, fully automated', async ({ page, request }) => {
  const run = Date.now().toString().slice(-6);
  const inbox = await createInbox(request);
  const user = {
    first: 'Test',
    last: `User${run}`,
    email: inbox.address,
    phone: `98${Math.floor(10000000 + Math.random() * 89999999)}`,
    password: `Qa@${run}Pass1`,
  };

  await test.step('Open site and start signup', async () => {
    await page.goto('/');
    await page.locator('button').filter({ hasText: /^Join Us Now$/ }).click();

    const terms = page.getByRole('checkbox', { name: /agree to the Terms/i });
    await terms.waitFor({ state: 'visible', timeout: 5000 }).catch(async () => {
      await page.getByRole('button', { name: 'Continue' }).click();
    });
    await terms.check();
    await page.getByRole('button', { name: 'Continue' }).click();
  });

  await test.step('Step 1: account details', async () => {
    await page.getByRole('textbox', { name: 'First Name' }).fill(user.first);
    await page.getByRole('textbox', { name: 'Last Name' }).fill(user.last);
    await page.getByRole('textbox', { name: 'Email Address' }).fill(user.email);
    await page.getByRole('textbox', { name: 'Phone Number' }).fill(user.phone);
    await page.locator('input[name="password"]').fill(user.password);
    await page.locator('input[name="confirmPassword"]').fill(user.password);
    await page.getByRole('button', { name: 'Next' }).click();
  });

  await test.step('Step 2: email OTP', async () => {
    const verifyBtn = page.getByRole('button', { name: 'Verify Code' });

    try {
      await expect(verifyBtn).toBeVisible({ timeout: 30_000 });
    } catch (e) {
      const msgs = await page
        .locator('[role="alert"], [id$="-form-item-message"], .text-destructive')
        .allInnerTexts();
      console.log('Form messages on screen:', msgs);
      throw e;
    }

    const otp = await waitForOtp(request, inbox.token);
    await page.getByRole('textbox').first().fill(otp);
    await verifyBtn.click();
    await expect(page.getByRole('textbox', { name: 'Role in Agency' })).toBeVisible({ timeout: 15_000 });
  });

  await test.step('Step 3: agency details', async () => {
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`Demo Agency ${run}`);
    await page.getByRole('textbox', { name: 'Role in Agency' }).fill('Project Manager');
    await page.getByRole('textbox', { name: 'Email Address' }).fill(`demoagency${run}@gmail.com`);

    await page.getByRole('combobox').first().click();
    await page
      .getByRole('option', { name: 'Nepal' })
      .or(page.getByText('Nepal', { exact: true }))
      .first()
      .click({ timeout: 10_000 });

    await page.getByRole('textbox', { name: 'Address', exact: true }).fill('Kathmandu');
        await page.getByRole('textbox', { name: 'Website' }).fill('www.google.com');
    await page.getByRole('button', { name: 'Next' }).click();

    const nextField = page.getByRole('spinbutton', { name: 'Number of Students Recruited' });
    try {
      await expect(nextField).toBeVisible({ timeout: 15_000 });
    } catch (e) {
      const msgs = await page
        .locator('[role="alert"], [id$="-form-item-message"], .text-destructive')
        .allInnerTexts();
      console.log('Step 3 did not advance. Validation messages:', msgs);
      throw e;
    }
  });

  await test.step('Step 4: experience', async () => {
    await page.getByRole('combobox').first().click();
    const items = page.getByRole('option');
    await items.first().waitFor({ state: 'visible', timeout: 10_000 });
    console.log('Step 4 options:', await items.allInnerTexts());
    await items.first().click();

    await page.getByRole('spinbutton', { name: 'Number of Students Recruited' }).fill('5000');
    await page.getByRole('textbox', { name: 'Focus Area' }).fill('Undergraduate admissions in Australia');
    await page.getByRole('spinbutton', { name: 'Success Metrics' }).fill('67');
    await page.getByRole('checkbox', { name: 'Admission Applications' }).check();
    await page.getByRole('checkbox', { name: 'Career Counseling' }).check();
    await page.getByRole('checkbox', { name: 'Visa Processing' }).check();
    await page.getByRole('button', { name: 'Next' }).click();
  });
    
  await test.step('Step 5: preferences and documents', async () => {
    await expect(page.getByRole('textbox', { name: 'Business Registration Number' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Preferred Countries' }).click();
        await page.getByText('New Zealand', { exact: true }).first().click({ timeout: 10_000 });
    await page.getByText('United Kingdom', { exact: true }).first().click({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await page.getByRole('checkbox', { name: 'Universities' }).check();
    await page.getByRole('checkbox', { name: 'Colleges' }).check();
    await page.getByRole('textbox', { name: 'Business Registration Number' }).fill('555555555');
    await page.getByRole('button', { name: 'Choose File' }).first().setInputFiles(file('registration.png'));
    await page.getByRole('button', { name: 'Choose File' }).nth(1).setInputFiles(file('tax-document.png'));
  });

  await test.step('Submit and verify', async () => {
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByRole('button', { name: 'Submit' })).toBeHidden({ timeout: 15_000 });
    await page.screenshot({ path: 'test-results/final-state.png', fullPage: true });
  });
});