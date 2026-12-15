import { assertEquals, assertNotEquals } from 'jsr:@std/assert@1';
import { canonicalUrl, containsPhrase, htmlToText, normCompany, textDomains, titleKey } from './text.ts';

Deno.test('containsPhrase: "Benelux" does not match "ux"', () => {
  assertEquals(containsPhrase('Commercial Account Executive, Benelux', 'ux'), false);
});

Deno.test('containsPhrase: slash variants match', () => {
  assertEquals(containsPhrase('Senior UX/UI Designer', 'ux/ui designer'), true);
});

Deno.test('containsPhrase: Cyrillic with hyphen matches whole words', () => {
  assertEquals(containsPhrase('Ищем UX/UI-дизайнера? Нет: UX/UI-дизайнер', 'ux/ui-дизайнер'), true);
});

Deno.test('containsPhrase: Cyrillic inflected form does not match', () => {
  assertEquals(containsPhrase('Ищем UX/UI-дизайнера', 'ux/ui-дизайнер'), false);
});

Deno.test('containsPhrase: Russian phrase in parentheses context', () => {
  assertEquals(containsPhrase('Продуктовый дизайнер (Senior)', 'продуктовый дизайнер'), true);
});

Deno.test('containsPhrase: plural is not singular', () => {
  assertEquals(containsPhrase('Product Designers wanted', 'product designer'), false);
});

Deno.test('canonicalUrl strips www, tracking params, fragment, trailing slash', () => {
  assertEquals(
    canonicalUrl('https://www.Boards.greenhouse.io/x/jobs/1/?utm_source=a&gh_src=b#top'),
    'https://boards.greenhouse.io/x/jobs/1',
  );
});

Deno.test('canonicalUrl keeps meaningful params', () => {
  assertEquals(canonicalUrl('https://example.com/job?id=5&utm_medium=x'), 'https://example.com/job?id=5');
});

Deno.test('normCompany drops legal suffixes', () => {
  assertEquals(normCompany('Mercury, Inc.'), 'mercury');
  assertEquals(normCompany('Acme GmbH'), 'acme');
});

Deno.test('titleKey ignores seniority and parentheticals', () => {
  assertEquals(
    titleKey('Mercury, Inc.', 'Senior Product Designer (Remote)'),
    titleKey('mercury', 'Product Designer'),
  );
});

Deno.test('titleKey keeps team suffixes distinct', () => {
  assertNotEquals(
    titleKey('Mercury', 'Senior Product Designer - Invoicing'),
    titleKey('Mercury', 'Senior Product Designer - Personal Banking'),
  );
});

Deno.test('htmlToText decodes escaped HTML', () => {
  assertEquals(htmlToText('&lt;p&gt;Hello &amp;amp; bye&lt;/p&gt;'), 'Hello & bye');
});

Deno.test('htmlToText turns block tags into line breaks', () => {
  assertEquals(htmlToText('<p>One</p><p>Two<br>Three</p>'), 'One\nTwo\nThree');
});

Deno.test('textDomains finds hosts without www', () => {
  assertEquals(textDomains('Apply at https://www.hh.ru/vacancy/1 or http://djinni.co/x.'), [
    'hh.ru',
    'djinni.co',
  ]);
});
