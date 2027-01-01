// What happened to a user: an employee needs a code on a page, the user types it, the page goes on, and nobody told the
// employee. Here it is told in the four ways there are. `hands` are those of the user in one of the two browsers.
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const until = async (test, ms = 20_000) => { for (const end = Date.now() + ms; Date.now() < end; await pause(80)) { const found = await test().catch(() => null); if (found) return found; } return null; };

/** Opens this chat as the user does, from the list. */
export async function openChat(page, id) {
  if (!(await page.locator('.composer').count())) { await page.locator('.enter').click(); await page.waitForSelector('.composer'); }
  await pause(600);
  if (!(await page.locator('.chats').count())) await page.keyboard.press('Control+b');
  await page.waitForSelector(`.chats [data-chat="${id}"]`, { state: 'attached' });
  await page.evaluate((chat) => document.querySelector(`.chats [data-chat="${chat}"]`).click(), id);
  await pause(300);
}

/** hands: { place, held(), type(text), go(), touch(), settled(view) } */
export async function codeStory({ page, check, address, person, hands, name, view = null, looks = null }) {
  const state = () => page.evaluate(() => window.desk.state());
  const strip = (kind) => page.locator(`.page-strip${kind ? `[data-state=${kind}]` : ''}`);
  const begin = async (more) => {
    const id = await page.evaluate(async ([who, text]) => { const { desk } = window; const chat = await desk.newConversation((await desk.state()).projects[0].id, 'The code'); await desk.send(chat.id, who, text); return chat.id; }, [person, `eyes ${JSON.stringify([['web_open', { address, why: 'I need the prices.', use: true }], ['web_act', { action: 'ask_ceo', why: 'Please type the code you were sent.' }], ['web_look', {}], ...more])} end`]);
    await openChat(page, id);
    const site = await until(async () => (await state()).approvals.find((one) => one.status === 'pending' && one.web?.type === 'site'));
    await page.evaluate(([card, where]) => window.desk.answerApproval(card, 'use', where), [site.id, hands.place]);
    await until(async () => (await state()).pages.find((one) => one.conversationId === id && one.state === 'asked'));
    return id;
  };
  const text = async (chat) => (await page.evaluate((id) => window.desk.events({ conversationId: id, limit: 200 }), chat)).filter((one) => one.type === 'message').map((one) => JSON.stringify(one.data)).join('\n');
  const ended = (chat) => until(async () => { const now = await state(); return !now.works.some((one) => one.conversationId === chat) && !now.queue.length; }, 60_000);
  const taken = (chat) => until(async () => (await state()).pages.find((one) => one.conversationId === chat && one.state === 'taken'));
  const back = (chat, ms) => until(async () => !(await state()).pages.some((one) => one.conversationId === chat), ms);
  const calls = async (chat) => (await state()).conversations.find((one) => one.id === chat).state;

  for (const size of ['talk', 'page']) {
    const where = `${name}, ${size === 'talk' ? 'the chat' : 'the browser'} fills the window`;
    // ---- the office notices it, then a click in passing
    let chat = await begin([['wait', 6000], ['web_look', {}]]);
    await view?.(size);
    if (size === 'talk') check(`${where}: the strip is above the message box while the card is open`, Boolean(await until(async () => await strip('asked').isVisible())));
    check(`${where}: the list of chats says that it waits`, await calls(chat) === 'waits', await calls(chat));
    await looks?.(size, 'asked');
    await hands.type('482913');
    check(`${where}: whoever begins in the page has gone there, and the card closes`, Boolean(await taken(chat)) && !(await state()).approvals.some((one) => one.status === 'pending'), (await state()).pages);
    await pause(7500);
    check(`${where}: with a code half typed it stays with the user`, (await state()).pages.some((one) => one.conversationId === chat && one.state === 'taken'));
    await looks?.(size, 'taken');
    let at = Date.now();
    await hands.go();
    check(`${where}: the office notices by itself that the page went on`, Boolean(await back(chat, 20_000)) && Date.now() - at > 4000, Date.now() - at);
    await until(async () => (await hands.held())?.held.state === 'works');
    await pause(700);
    at = Date.now();
    await hands.touch();
    check(`${where}: a click in passing takes it again, and the strip says so`, Boolean(await taken(chat)) && (size === 'page' || Boolean(await until(async () => await strip('taken').isVisible()))), (await state()).pages);
    check(`${where}: and it comes back by itself`, Boolean(await back(chat, 25_000)) && Date.now() - at > 8000, Date.now() - at);
    await ended(chat);
    let said = await text(chat);
    check(`${where}: the employee hears the truth and goes on`, /office noticed/.test(said) && said.includes('You are in') && !said.includes('482913'), said.slice(-1500));
    // ---- a message
    chat = await begin([]);
    await hands.type('482913');
    await taken(chat);
    at = Date.now();
    await page.evaluate(([id, who]) => window.desk.send(id, who, 'I did the code for you'), [chat, person]);
    check(`${where}: a message wakes them at once`, Boolean(await back(chat, 4000)), Date.now() - at);
    await ended(chat);
    said = await text(chat);
    check(`${where}: it went along, and nothing stands in line`, /The CEO wrote to you/.test(said) && !said.includes('482913') && !(await state()).queue.length, said.slice(-1500));
    // ---- the strip
    if (size === 'talk') {
      chat = await begin([]);
      await hands.type('482913');
      await taken(chat);
      await hands.go();
      await strip('taken').locator('button.main').click();
      check(`${where}: "Done, go on" of the strip`, Boolean(await back(chat, 3000)) && Boolean(await until(async () => await strip().count() === 0, 5000)));
      await ended(chat);
      said = await text(chat);
      check(`${where}: and the work went on`, /The CEO was at the page and gave it back/.test(said) && said.includes('You are in'), said.slice(-1500));
    }
  }
}
