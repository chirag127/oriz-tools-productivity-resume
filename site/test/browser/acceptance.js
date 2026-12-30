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

  // The fixture holds each AI response until explicitly released, without making network requests.
  let draftNumber = 0;
  const importAiDraft = async () => {
    const draftName = `AI draft ${++draftNumber}`;
    const draft = { basics: { name: draftName }, experience: [
      { id: 'role-a', role: 'Role A', bullets: ['Same source', 'Same source', 'Later bullet'] },
      { id: 'role-b', role: 'Role B', bullets: ['Second role'] },
    ] };
    await page.locator('input[type=file]').setInputFiles({ name: 'ai-draft.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(draft)) });
    await page.waitForFunction(expected => Array.from(document.querySelectorAll('input')).some(input => input.value === expected), draftName);
  };
  const bullets = () => page.locator('.bullet-row textarea');
  const values = () => bullets().evaluateAll(nodes => nodes.map(node => node.value));
  const startAi = async (index, kind = 'rewrite') => {
    const button = kind === 'tailor'
      ? page.locator('.bullet-row').nth(index).getByRole('button', { name: 'Tailor', exact: true })
      : page.locator('.bullet-row').nth(index).getByTitle('Rewrite stronger with AI');
    await button.click();
    await page.waitForFunction(() => typeof window.__resumeAiResolve === 'function');
  };
  const finishAi = async () => {
    await page.evaluate(() => {
      const resolve = window.__resumeAiResolve;
      delete window.__resumeAiResolve;
      resolve('AI improved');
    });
    // All rewrite buttons are disabled until the pending request settles.
    await page.waitForFunction(() => document.querySelector('[title="Rewrite stronger with AI"]:not(:disabled)'));
  };
  const expectBullets = async (expected, message) => {
    assert(JSON.stringify(await values()) === JSON.stringify(expected), message);
  };

  await importAiDraft();
  await startAi(0);
  await finishAi();
  await expectBullets(['AI improved', 'Same source', 'Later bullet', 'Second role'], 'Unchanged target did not receive rewrite');

  await importAiDraft();
  await startAi(0, 'tailor');
  await finishAi();
  await expectBullets(['AI improved', 'Same source', 'Later bullet', 'Second role'], 'Unchanged target did not receive tailored result');

  await importAiDraft();
  await startAi(0);
  await bullets().nth(0).fill('Newer edit');
  await finishAi();
  await expectBullets(['Newer edit', 'Same source', 'Later bullet', 'Second role'], 'AI overwrote newer bullet text');

  await importAiDraft();
  await startAi(0);
  await bullets().nth(1).fill('Different edit');
  await finishAi();
  await expectBullets(['AI improved', 'Different edit', 'Later bullet', 'Second role'], 'Editing another bullet discarded a valid result');

  await importAiDraft();
  await startAi(0);
  await bullets().nth(0).fill('Newer edit');
  await bullets().nth(0).fill('Same source');
  await finishAi();
  await expectBullets(['Same source', 'Same source', 'Later bullet', 'Second role'], 'AI overwrote an edit restored to its original text');

  await importAiDraft();
  await startAi(0);
  await page.getByRole('button', { name: 'Remove bullet', exact: true }).nth(0).click();
  await finishAi();
  await expectBullets(['Same source', 'Later bullet', 'Second role'], 'AI overwrote a duplicate after its target was removed');

  await importAiDraft();
  await startAi(1);
  await page.getByRole('button', { name: 'Remove bullet', exact: true }).nth(0).click();
  await finishAi();
  await expectBullets(['Same source', 'Later bullet', 'Second role'], 'AI overwrote a bullet after an earlier deletion shifted indices');

  await importAiDraft();
  await startAi(0);
  await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await finishAi();
  await expectBullets(['Second role'], 'AI changed another role after its target role was removed');

  await importAiDraft();
  await startAi(0);
  await page.getByRole('button', { name: 'Move down', exact: true }).first().click();
  await finishAi();
  await expectBullets(['Second role', 'AI improved', 'Same source', 'Later bullet'], 'Reordering roles sent AI output to the wrong target');

  await importAiDraft();
  await startAi(0);
  await page.getByRole('button', { name: 'Remove bullet', exact: true }).nth(2).click();
  await finishAi();
  await expectBullets(['AI improved', 'Same source', 'Second role'], 'Removing a later bullet discarded a valid result');

  // Imported roles can share IDs and text; each visible role must remain independently editable.
  const duplicateRoles = { basics: { name: 'Duplicate roles' }, experience: [
    { id: 'duplicate', role: 'First role', bullets: ['Same source'] },
    { id: 'duplicate', role: 'Second role', bullets: ['Same source'] },
  ] };
  await page.locator('input[type=file]').setInputFiles({ name: 'duplicates.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(duplicateRoles)) });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('input')).some(input => input.value === 'Duplicate roles'));
  await startAi(1);
  await finishAi();
  await expectBullets(['Same source', 'AI improved'], 'AI targeted the wrong imported role with a duplicate ID');

  await importAiDraft();
  await startAi(0);
  await importAiDraft(); // Same IDs and source text, but a different draft.
  await finishAi();
  await expectBullets(['Same source', 'Same source', 'Later bullet', 'Second role'], 'AI overwrote an imported draft with matching IDs and text');

  await importAiDraft();
  await startAi(0);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await importAiDraft();
  await finishAi();
  await expectBullets(['Same source', 'Same source', 'Later bullet', 'Second role'], 'AI overwrote a draft after reset');

  await importAiDraft();
  await startAi(0);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Load sample', exact: true }).click();
  const sampleBullets = await values();
  await finishAi();
  await expectBullets(sampleBullets, 'AI changed the replacement sample draft');

  await name().fill('Synthetic Person');
  await exportDraft();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('oriz-resume:v1')).basics.name === 'Synthetic Person');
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
  return { passed: ['invalid import preserves memory and persistence', 'optional fields accepted', 'JD immediate enable/disable and reload', 'delayed AI preserves edited, deleted, reordered and replaced drafts', 'quota warning and export', 'denied getter/read warning and export', 'external AI disclosure'], blockedExternalRequests: blocked.length, pageErrors: errors };
}
