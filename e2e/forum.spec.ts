import { test, expect } from './fixtures';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test.beforeEach(async ({ page }) => {
  await page.goto('/forum/index.html');
  await expect(page.locator('#editor [data-command=spoiler]')).toBeVisible();
});

test('suggestions open at the caret, and the keys go to the list first', async ({ page, errors }) => {
  const reply = page.locator('#reply');
  const list = page.getByRole('listbox', { name: 'Suggestions' });
  await reply.focus();
  await page.keyboard.type('- one\nask @so');
  await expect(list.getByRole('option')).toHaveText(['socrates', 'sophroniscus', 'solon']);
  // Just below the second line, starting where the @ is.
  const [box, at] = [(await list.boundingBox())!, (await page.locator('.ar-md__line').nth(1).boundingBox())!];
  expect(Math.abs(box.y - (at.y + at.height))).toBeLessThan(12);
  expect(box.x).toBeGreaterThan(at.x + 30);
  expect(box.x).toBeLessThan(at.x + 120);
  // Enter picks, rather than continuing the Markdown list.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(reply).toHaveValue('- one\n- ask @sophroniscus ');
  await expect(list).toBeHidden();
  await page.keyboard.type(':bl');
  await expect(list.getByRole('option')).toHaveText(['😊 blush']);
  // Escape closes the list and nothing else.
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(reply).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(reply).not.toHaveValue(/:bl$/);
  void errors;
});

test('custom commands wrap the selection, and the preview renders them', async ({ page, errors }) => {
  const reply = page.locator('#reply');
  await reply.focus();
  await page.keyboard.type('the ending');
  await page.keyboard.press('Control+Shift+S');
  await expect(reply).toHaveValue(':::spoiler\nthe ending\n:::');
  await expect(page.locator('.ar-md__preview details')).toContainText('the ending');
  await page.getByRole('button', { name: 'Spoiler', exact: true }).click();
  await expect(reply).toHaveValue('the ending');
  await expect(page.locator('.ar-md__counter')).toContainText('10 / 2,000');
  void errors;
});

test('an upload follows its placeholder while the text around it changes', async ({ page, errors }) => {
  const reply = page.locator('#reply');
  await reply.focus();
  await page.keyboard.type('Look: ');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Attach images' }).click();
  await (await chooser).setFiles({ name: 'river.png', mimeType: 'image/png', buffer: PNG });
  await expect(reply).toHaveValue('Look: ![Uploading river.png…]()');
  await expect(reply).toBeFocused();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('Hey! ');
  await expect(reply).toHaveValue('Hey! Look: ![river.png](attachment:1)');
  expect(await reply.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(5);
  await expect(page.locator('.ar-md__preview img')).toHaveAttribute('src', /^blob:/);
  void errors;
});

test('dropping a file on the source uploads it', async ({ page, errors }) => {
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['x'], 'a.png', { type: 'image/png' }));
    return transfer;
  });
  await page.locator('#reply').dispatchEvent('dragover', { dataTransfer: data });
  await expect(page.locator('.ar-md__source')).toHaveClass(/is-dropping/);
  await page.locator('#reply').dispatchEvent('drop', { dataTransfer: data });
  await expect(page.locator('#reply')).toHaveValue('![a.png](attachment:1)');
  void errors;
});

test('page links navigate without a reload, and work as links', async ({ page, errors }) => {
  await page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
  const pager = page.getByRole('navigation', { name: 'Topic pages' });
  await pager.getByRole('link', { name: 'Next page' }).click();
  await expect(page).toHaveURL(/\?page=2$/);
  await expect(pager.locator('[aria-current=page]')).toHaveText('2');
  await expect(pager.getByRole('link', { name: 'Next page' })).toBeFocused();
  await pager.getByLabel('Go to page').fill('12');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\?page=12$/);
  await expect(page.locator('[data-post="24"]')).toBeVisible();
  await page.goBack();
  await expect(pager.locator('[aria-current=page]')).toHaveText('2');
  expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
  void errors;
});

test('the countdown enables the button, and confirming needs the checkbox', async ({ page, errors }) => {
  const change = page.locator('#change-handle');
  await expect(change).toBeDisabled();
  await expect(change).toBeEnabled({ timeout: 12_000 });
  await expect(page.locator('#countdown .ar-countdown__value')).toHaveText('00:00:00');
  await change.click();
  const dialog = page.getByRole('alertdialog');
  const ok = dialog.getByRole('button', { name: 'Change it' });
  await expect(dialog.getByRole('checkbox')).toBeFocused();
  await expect(ok).toBeDisabled();
  // Enter in the checkbox must not press Cancel.
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Space');
  await ok.click();
  await expect(page.locator('#handle-result')).toHaveText('You’re hypatia now.');
  void errors;
});

test('selected text is quoted with its author', async ({ page, errors }) => {
  await page.locator('[data-post="1"] p').selectText();
  await page.getByRole('toolbar', { name: 'Selection actions' }).getByRole('button', { name: 'Quote' }).click();
  await expect(page.locator('#reply')).toHaveValue(/^> \*\*heraclitus\*\* wrote \(#1\):\n> On those who step/);
  void errors;
});
