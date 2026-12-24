async page => {
  const origin = 'http://127.0.0.1:4425';
  const context = page.context();
  const errors = [];
  const blocked = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    blocked.push(route.request().url());
    return route.abort();
  });
  await context.addInitScript(() => {
    const mode = new URL(location.href).searchParams.get('storage');
    if (mode === 'getter') Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } });
    if (mode === 'read') Storage.prototype.getItem = function () { throw new DOMException('Denied', 'SecurityError'); };
    if (mode === 'write') Storage.prototype.setItem = function () { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const name = () => page.getByRole('textbox', { name: 'Full name', exact: true });
  const ready = async () => { await name().waitFor(); await page.waitForFunction(() => document.querySelector('[data-saved]')?.textContent !== 'Saving…'); };
  const exportDraft = async () => {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON', exact: true }).click();
    const download = await downloadPromise;
    assert(download.suggestedFilename() === 'synthetic-person.json', 'Export must retain in-memory name');
    assert(await download.failure() === null, 'Export must succeed');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const exported = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    assert(exported.basics.name === 'Synthetic Person', 'Downloaded JSON must retain in-memory draft');
  };
  await page.goto(origin);
  await ready();
  await name().fill('Synthetic Person');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('oriz-resume:v1')).basics.name === 'Synthetic Person');
  for (const input of [null, [], {}, { unrelated: true }]) {
    const dialogPromise = page.waitForEvent('dialog');
    await page.locator('input[type=file]').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(input)) });
    const dialog = await dialogPromise;
    assert(dialog.message().includes('resume JSON export'), 'Import error must be actionable');
    await dialog.accept();
    assert(await name().inputValue() === 'Synthetic Person', 'Invalid import erased in-memory draft');
    assert(await page.evaluate(() => JSON.parse(localStorage.getItem('oriz-resume:v1')).basics.name) === 'Synthetic Person', 'Invalid import erased stored draft');
  }
  await page.locator('input[type=file]').setInputFiles({ name: 'optional.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ basics: { name: 'Synthetic Person' }, experience: [{ role: 'Engineer', bullets: ['Built synthetic software'] }] })) });
  const tailor = page.getByRole('button', { name: 'Tailor', exact: true });
  await tailor.waitFor();
  assert(await tailor.isDisabled(), 'Tailor enabled without JD');
  const jd = page.getByRole('textbox', { name: 'Job description', exact: true });
  await jd.fill('Software engineer builds reliable software');
  assert(await tailor.isEnabled(), 'Tailor did not enable after JD edit');
  await jd.fill('');
  assert(await tailor.isDisabled(), 'Tailor did not disable after clearing JD');
  await jd.fill('Software engineer builds reliable software');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('oriz-resume:v1')).experience.length === 1);
  await page.reload();
  await ready();
  assert(await jd.inputValue() === 'Software engineer builds reliable software', 'Visible JD was not restored');
  assert(await tailor.isEnabled(), 'Restored JD did not enable Tailor');
  assert((await page.locator('.form-pane').innerText()).includes('Optional AI actions send the selected bullet'), 'Missing external AI disclosure');
  await exportDraft();
  const stored = await page.evaluate(() => localStorage.getItem('oriz-resume:v1'));
  await page.goto(origin + '/?storage=write');
  await ready();
  await name().fill('Synthetic Person');
  await page.getByRole('alert').filter({ hasText: 'Could not save this draft' }).waitFor();
  assert(await page.locator('[data-saved]').getAttribute('data-saved') === 'false', 'Failed autosave claimed success');
  assert(await name().inputValue() === 'Synthetic Person', 'Failed save lost memory');
  assert(await page.evaluate(() => localStorage.getItem('oriz-resume:v1')) === stored, 'Failed save changed persisted draft');
  await exportDraft();
  for (const mode of ['getter', 'read']) {
    await page.goto(origin + '/?storage=' + mode);
    await ready();
    await page.getByRole('alert').filter({ hasText: 'Autosave is paused' }).waitFor();
    await name().fill('Synthetic Person');
    assert(await page.locator('[data-saved]').getAttribute('data-saved') === 'false', 'Denied storage claimed success');
    await exportDraft();
  }
  assert(errors.length === 0, 'Page errors: ' + errors.join('; '));
  return { passed: ['invalid import preserves memory and persistence', 'optional fields accepted', 'JD immediate enable/disable and reload', 'quota warning and export', 'denied getter/read warning and export', 'external AI disclosure'], blockedExternalRequests: blocked.length, pageErrors: errors };
}
