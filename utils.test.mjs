import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import utils from './utils.js';

test('sha256Hex matches Node crypto SHA-256 for empty, ASCII, PIN, and UTF-8 inputs', () => {
  for (const sample of ['', 'abc', 'marizon-pin-v1:260416', '수평선 너머의 서재 🌊']) {
    const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
    assert.equal(utils.sha256Hex(sample), expected);
  }
  assert.equal(
    utils.sha256Hex('marizon-pin-v1:260416'),
    'c1e2aa2709615856c1c69c742610049ffd1cca68e8f2ffb79e6cee7594499121'
  );
});

test('parseCustomDate handles 24h and Korean 오전/오후 legacy timestamps accurately', () => {
  const am = utils.parseCustomDate('2026. 6. 18. 오전 9:05:00');
  const pm = utils.parseCustomDate('2026. 6. 18. 오후 3:20:10');
  const midnight = utils.parseCustomDate('2026. 6. 18. 오전 12:00:00');
  const noon = utils.parseCustomDate('2026. 6. 18. 오후 12:30:00');
  const twentyFour = utils.parseCustomDate('2026. 6. 18. 24:10:00');

  assert.ok(am > midnight, '오전 9시 should be after 오전 12시');
  assert.ok(noon > am, '오후 12:30 should be after 오전 9:05');
  assert.ok(pm > noon, '오후 3:20 should be after 오후 12:30');
  assert.equal(new Date(pm).getHours(), 15);
  assert.equal(new Date(pm).getMinutes(), 20);
  assert.equal(new Date(twentyFour).getHours(), 0);
  assert.equal(new Date(twentyFour).getMinutes(), 10);
});

test('highlightSearchKeyword does not corrupt HTML entities when searching amp/quot/a', () => {
  const highlightedAmp = utils.highlightSearchKeyword('아시 & 하은 "바다"', 'amp');
  assert.equal(highlightedAmp, '아시 &amp; 하은 &quot;바다&quot;');

  const highlightedQuot = utils.highlightSearchKeyword('"노을"', 'quot');
  assert.equal(highlightedQuot, '&quot;노을&quot;');

  const highlightedReal = utils.highlightSearchKeyword('아시 & 하은 <바다>', '하은');
  assert.equal(
    highlightedReal,
    '아시 &amp; <mark class="search-highlight">하은</mark> &lt;바다&gt;'
  );

  const highlightedAngle = utils.highlightSearchKeyword('<script>alert(1)</script>', 'script');
  assert.ok(!highlightedAngle.includes('<script>'));
  assert.ok(highlightedAngle.includes('&lt;<mark class="search-highlight">script</mark>&gt;'));
});

test('clampVolume safely bounds invalid and out-of-range values', () => {
  assert.equal(utils.clampVolume('0.5', 0.65), 0.5);
  assert.equal(utils.clampVolume('NaN', 0.65), 0.65);
  assert.equal(utils.clampVolume(-0.4, 0.65), 0);
  assert.equal(utils.clampVolume(1.8, 0.65), 1);
  assert.equal(utils.clampVolume(null, 0.55), 0.55);
});

test('safeParseJsonArray gracefully recovers from corrupted localStorage', () => {
  assert.deepEqual(utils.safeParseJsonArray('["a","b"]'), ['a', 'b']);
  assert.deepEqual(utils.safeParseJsonArray('{corrupted'), []);
  assert.deepEqual(utils.safeParseJsonArray('{"not":"array"}'), []);
  assert.deepEqual(utils.safeParseJsonArray(null), []);
});

test('mapWeatherCode covers rain showers, snow showers, fog, and thunderstorms', () => {
  assert.deepEqual(utils.mapWeatherCode(0), { icon: '☀️', type: 'clear', label: '맑음' });
  assert.deepEqual(utils.mapWeatherCode(45), { icon: '🌫️', type: 'clear', label: '안개' });
  assert.deepEqual(utils.mapWeatherCode(81), { icon: '🌧️', type: 'rain', label: '비' });
  assert.deepEqual(utils.mapWeatherCode(85), { icon: '❄️', type: 'snow', label: '눈' });
  assert.deepEqual(utils.mapWeatherCode(95), { icon: '⛈️', type: 'rain', label: '뇌우' });
});

test('filterArchiveItems combines author, bookmark, and keyword filters', () => {
  const items = [
    { id: '1', title: '노을', content: '수평선 너머', author: '아시' },
    { id: '2', title: '별빛', content: '밤바다의 기억', author: '하은' },
    { id: '3', title: '파도', content: '수평선 위로', author: '기록자' }
  ];
  const bookmarks = new Set(['1', '2']);

  const haeunOnly = utils.filterArchiveItems(items, { view: 'posts', author: '하은' });
  assert.deepEqual(haeunOnly.map(x => x.id), ['2']);

  const ashiOnly = utils.filterArchiveItems(items, { view: 'posts', author: '아시' });
  assert.deepEqual(ashiOnly.map(x => x.id), ['1', '3']);

  const bookmarkedSearch = utils.filterArchiveItems(items, {
    view: 'posts',
    onlyBookmarked: true,
    bookmarkedIds: bookmarks,
    keyword: '밤바다'
  });
  assert.deepEqual(bookmarkedSearch.map(x => x.id), ['2']);
});

test('countTextStats calculates characters and reading time cleanly', () => {
  const short = utils.countTextStats('안녕 바다');
  assert.equal(short.withSpaces, 5);
  assert.equal(short.noSpaces, 4);
  assert.equal(short.readingMinutes, 1);

  const long = utils.countTextStats('가'.repeat(1000));
  assert.equal(long.readingMinutes, 3);
});

test('resolveTimeThemeMode maps automatic hours and manual overrides', () => {
  assert.equal(utils.resolveTimeThemeMode('auto', 6), 'morning');
  assert.equal(utils.resolveTimeThemeMode('auto', 12), 'day');
  assert.equal(utils.resolveTimeThemeMode('auto', 18), 'evening');
  assert.equal(utils.resolveTimeThemeMode('auto', 20), 'night');
  assert.equal(utils.resolveTimeThemeMode('auto', 2), 'night');
  assert.equal(utils.resolveTimeThemeMode('evening', 10), 'evening');
});

test('formatTo24Hour normalizes midnight 24h and Korean AM/PM edge formats', () => {
  assert.equal(utils.formatTo24Hour('2026. 06. 18. 24:05:00'), '2026. 06. 18. 00:05:00');
  assert.equal(utils.formatTo24Hour('2026. 06. 18. 오전 12:15:00'), '2026. 06. 18. 00:15:00');
  assert.equal(utils.formatTo24Hour('2026. 06. 18. 오후 12:30:00'), '2026. 06. 18. 12:30:00');
  assert.equal(utils.formatTo24Hour('2026. 06. 18. 오후 3:05:00'), '2026. 06. 18. 15:05:00');
  assert.equal(utils.formatTo24Hour(''), '');
});
