import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerNames, buildGrammar, createMatcher, createResolver, normalize } from '../src/answers.js';

const countries = JSON.parse(readFileSync(new URL('../public/countries.json', import.meta.url)));
const match = createMatcher(countries);
test('195 distinct country codes and local bundled flags', () => {
  assert.equal(countries.length, 195);
  assert.equal(new Set(countries.map(country => country.code)).size, 195);
  for (const { flag } of countries) assert.ok(existsSync(new URL('../public/' + flag, import.meta.url)), flag);
});
test('all canonical capital names and aliases are accepted for their country', () => {
  for (const country of countries) {
    for (const answer of [country.capital, ...country.aliases]) {
      assert.equal(match(answer, country.code).verdict, 'correct', country.name + ': ' + answer);
    }
  }
});
test('phrases, case, accents and whitespace', () => {
  assert.equal(normalize('  São Tomé!  '), 'sao tome');
  assert.equal(match('It is Tokyo', 'jp').verdict, 'correct');
  assert.equal(match('London', 'jp').verdict, 'wrong');
  assert.equal(match('Tokyo or London', 'jp').verdict, 'wrong');
  assert.equal(match('[unk]', 'jp').verdict, 'unknown');
  assert.equal(match('Colombo', 'lk').verdict, 'wrong');
  assert.equal(match('Kotte', 'lk').verdict, 'correct');
  assert.equal(match('Pretoria or Cape Town', 'za').verdict, 'wrong');
  assert.equal(match('New Delhi, Delhi', 'in').verdict, 'correct');
});
test('grammar contains all enabled accepted phrases and unknown token', () => {
  const grammar = buildGrammar(countries);
  assert.ok(grammar.includes('[unk]'));
  for (const country of countries) {
    for (const answer of [country.capital, ...country.aliases]) assert.ok(grammar.includes(normalize(answer)));
  }
});
test('vocabulary report covers the exact dataset', () => {
  const report = JSON.parse(readFileSync(new URL('../public/vocabulary-report.json', import.meta.url)));
  assert.equal(report.length, 195);
  assert.equal(report.find(country => country.code === 'lk').answers.every(answer => answer.missingWords.length > 0), true);
  assert.equal(report.find(country => country.code === 'jp').answers[0].missingWords.length, 0);
});
test('dynamic-graph vocabulary report covers all countries and supports Kotte', () => {
  const report = JSON.parse(readFileSync(new URL('../public/vocabulary-report-lgraph.json', import.meta.url)));
  assert.equal(report.length, 195);
  assert.deepEqual(report.map(country => country.code).sort(), countries.map(country => country.code).sort());
  const sriLanka = report.find(country => country.code === 'lk');
  assert.equal(sriLanka.answers.find(answer => answer.answer === 'Kotte').missingWords.length, 0);
  assert.ok(sriLanka.answers[0].missingWords.includes('jayawardenepura'));
  assert.equal(report.filter(country => country.answers.every(answer => answer.missingWords.length)).length, 5);
});
test('both lookup directions resolve all 195 canonical names and accepted aliases', () => {
  for (const kind of ['country', 'capital']) {
    const resolve = createResolver(countries, kind);
    for (const country of countries) {
      for (const name of answerNames(country, kind)) {
        const result = resolve(name);
        assert.equal(result.status, 'matched', name);
        assert.deepEqual(result.matches, [country.code], name);
      }
    }
  }
});
test('reverse quiz recognizes country aliases and rejects other or multiple countries', () => {
  const countryMatch = createMatcher(countries, 'country');
  assert.equal(countryMatch('Sri Lanka', 'lk').verdict, 'correct');
  assert.equal(countryMatch('It is the United States of America', 'us').verdict, 'correct');
  assert.equal(countryMatch('UK', 'gb').verdict, 'correct');
  assert.equal(countryMatch('India', 'lk').verdict, 'wrong');
  assert.equal(countryMatch('Sri Lanka or India', 'lk').verdict, 'wrong');
  assert.equal(createResolver(countries)('Tokyo and London').status, 'ambiguous');
  assert.equal(createResolver(countries)('Colombo').status, 'unmatched');
  assert.equal(createResolver(countries)('Kotte').matches[0], 'lk');
  assert.equal(createResolver(countries)('Cape Town and Pretoria').matches[0], 'za');
});
test('both models provide a country-name vocabulary report for every country', () => {
  for (const filename of ['vocabulary-report.json', 'vocabulary-report-lgraph.json']) {
    const report = JSON.parse(readFileSync(new URL('../public/' + filename, import.meta.url)));
    assert.equal(report.length, 195);
    assert.ok(report.every(country => country.countryAnswers.some(answer => !answer.missingWords.length)));
    assert.ok(buildGrammar(countries, 'country').includes('sri lanka'));
  }
});
