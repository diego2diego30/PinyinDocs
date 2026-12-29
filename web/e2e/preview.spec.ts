import { expect, test } from '@playwright/test';

// iMessage reads the page without running the program, so these tests read the plain HTML.
const content = (html: string, name: string) =>
  new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(html)?.[1];

for (const address of ['/', '/s/AAAAAAAAAAAAAAAAAAAAAA']) {
  test(`a link to ${address} has a title and a picture for iMessage`, async ({ request }) => {
    const html = await (await request.get(address)).text();
    expect(content(html, 'og:title')).toBe('PinyinDocs: highlight a word, see how to say it');
    expect(content(html, 'og:description')).toContain('Chinese, Italian or French');
    // A shared link must stay a link to that script.
    expect(content(html, 'og:url')).toBeUndefined();

    const image = await request.get(content(html, 'og:image')!);
    expect(image.headers()['content-type']).toBe('image/png');
    const png = await image.body();
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    // The width and the height stand at the start of a PNG file.
    expect([String(png.readUInt32BE(16)), String(png.readUInt32BE(20))]).toEqual([
      content(html, 'og:image:width'),
      content(html, 'og:image:height'),
    ]);
  });
}
