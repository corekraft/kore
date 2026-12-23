import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, expect, test } from 'vitest';

const FRONTEND = join(import.meta.dirname, '..');
const PHONE = { width: 390, height: 844 };
const START_MS = 60_000;
const BLOCKS = {
  'top line cells': '.top-cell',
  'summary bar': '.summary-bar',
  'product rows': '.mandate-row',
  'lane rows': '.lane-row',
  'service card': '.cockpit-card',
  'card readouts': '.readout',
  'timeline steps': '.plan-step',
};

function read(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(FRONTEND, path), 'utf8')) as Record<string, unknown>;
}

const LONG_NAME = 'undercurrent-cockpit-lane-publish-with-one-very-long-unbroken-name-x';

function snapshot(): unknown {
  const plan = read('src/fixtures/answer-plan-undercurrent.json');
  const [service] = read('src/fixtures/all-well.json').services as { ideas: { title: string }[] }[];
  service.ideas[0].title = LONG_NAME;
  const [first, ...others] = read('src/fixtures/mandates-section.json') as unknown as { name: string }[];
  return {
    ...plan,
    services: [service],
    factory: read('../schema/fixtures/snapshot-with-factory.json').factory,
    mandates: [{ ...first, name: LONG_NAME }, ...others],
    lanes: read('src/fixtures/lanes-section.json'),
  };
}

const ANSWERS: Record<string, unknown> = {
  '/api/whoami': {},
  '/api/flags': {
    'undercurrent.cockpit-screen': true,
    'undercurrent.cockpit-lanes': true,
    'undercurrent.cockpit-factory': true,
    'undercurrent.cockpit-availability': true,
  },
  '/api/cockpit/snapshot': snapshot(),
  '/api/cockpit/availability': {
    state: 'up',
    checkedAt: '2026-12-21T18:45:00Z',
    parts: [{ name: 'undercurrent-bff', availableReplicas: 1, specReplicas: 1 }],
  },
};

let server: ViteDevServer;
let browser: Browser;
let address: string;
let page: Page;

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch (cause) {
    if (!(cause instanceof Error) || !cause.message.includes("Executable doesn't exist")) throw cause;
    throw new Error(
      'No Chromium is installed for the layout test. Run `mise run test-undercurrent-layout`, which runs it in the pinned browser image, or run `npm exec -- playwright-core install chromium-headless-shell` in apps/undercurrent/frontend and then `npm run test:layout`.',
      { cause },
    );
  }
}

async function openPhone(address: string, answers: Record<string, unknown>): Promise<Page> {
  const context = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true });
  const opened = await context.newPage();
  await opened.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const answer = answers[new URL(route.request().url()).pathname];
      await (answer === undefined ? route.fulfill({ status: 404 }) : route.fulfill({ json: answer }));
    },
  );
  await opened.goto(address);
  return opened;
}

async function openCockpit(address: string): Promise<Page> {
  const opened = await openPhone(address, ANSWERS);
  await opened.locator('.plan-step').first().waitFor();
  await opened.locator('.summary-bar[data-availability="up"]').waitFor();
  const textWidth = await opened.evaluate(() => {
    const text = document.createRange();
    text.selectNodeContents(document.querySelector('.lane-name') ?? document.body);
    return text.getBoundingClientRect().width;
  });
  if (textWidth === 0) {
    throw new Error(
      'The browser drew no text, so no width it reports is true. Run `mise run test-undercurrent-layout`, whose browser image has fonts, or install a font, on Debian the package fonts-dejavu-core.',
    );
  }
  return opened;
}

beforeAll(async () => {
  server = await createServer({ root: FRONTEND, logLevel: 'silent', server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await launch();
  address = server.resolvedUrls?.local[0] ?? '';
  page = await openCockpit(address);
}, START_MS);

afterAll(async () => {
  await browser.close();
  await server.close();
});

test('a phone 390 pixels wide lays the screen out at 390 pixels and has nothing to scroll sideways', async () => {
  const widths = await page.evaluate(() => ({
    layout: window.innerWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(widths).toEqual({ layout: PHONE.width, content: PHONE.width });
});

test('each block of the screen is inside the width of a 390 pixel phone', async () => {
  const counts = await page.evaluate(
    (blocks) => Object.entries(blocks).map(([name, selector]) => [name, document.querySelectorAll(selector).length]),
    BLOCKS,
  );
  const cut = await page.evaluate((width) => {
    const shown = [...document.querySelectorAll('body *')].filter((element) => element.getClientRects().length > 0);
    const past = shown
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return box.left < -0.5 || box.right > width + 0.5;
      })
      .map((element) => `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}`);
    return [...new Set(past)];
  }, PHONE.width);
  expect(counts.filter(([, count]) => count === 0)).toEqual([]);
  expect(cut).toEqual([]);
});

test('a 390 pixel phone keeps each row label and table heading on one line', async () => {
  const split = await page.evaluate(() =>
    [...document.querySelectorAll('.lane-fact-name, .mandate-fact-name, .lane-bench th, .lane-silent')]
      .filter((label) => {
        const text = document.createRange();
        text.selectNodeContents(label);
        return new Set([...text.getClientRects()].map((line) => Math.round(line.top))).size > 1;
      })
      .map((label) => label.textContent),
  );
  expect([...new Set(split)]).toEqual([]);
});

test('with the cockpit flag off, a phone still lays the board page out at its own default width', async () => {
  const board = await openPhone(address, { '/api/whoami': {}, '/api/flags': {} });
  await board.locator('#board').waitFor();
  expect(await board.evaluate(() => window.innerWidth)).toBe(980);
  await board.context().close();
});
