import fs from 'node:fs';
import { normalize, answerNames } from '../src/answers.js';
import { capitalPronunciations } from '../src/pronunciations.js';

const graphPath = process.argv[2];
const outputPath = process.argv[3] || new URL('../public/vocabulary-report.json', import.meta.url);
if (!graphPath) throw new Error('Usage: node scripts/audit-vocabulary.mjs path/to/graph/Gr.fst [output.json]');
const graph = fs.readFileSync(graphPath);
const countries = JSON.parse(fs.readFileSync(new URL('../public/countries.json', import.meta.url), 'utf8'));

// The compiled OpenFst graph contains length-prefixed UTF-8 symbol table entries.
function containsWord(word) {
  const bytes = Buffer.from(word, 'utf8');
  const length = Buffer.alloc(4);
  length.writeInt32LE(bytes.length);
  return graph.includes(Buffer.concat([length, bytes]));
}

const audit = names => names.map(answer => ({
  answer,
  phrase: normalize(answer),
  missingWords: normalize(answer).split(' ').filter(word => !containsWord(word)),
}));

const report = countries.map(country => ({
  code: country.code,
  name: country.name,
  answers: audit(answerNames(country)),
  countryAnswers: audit(answerNames(country, 'country')),
  speechPronunciations: audit(capitalPronunciations[country.code] ?? []),
}));
fs.writeFileSync(outputPath, JSON.stringify(report, null, 2) + '\n');
const unsupported = report.filter(country => country.answers.every(answer => answer.missingWords.length));
console.log(report.length + ' countries checked; ' + unsupported.length + ' have no complete answer in the graph vocabulary.');
console.log(unsupported.map(country => country.name + ': ' + country.answers[0].missingWords.join(', ')).join('\n'));
const unsupportedCountries = report.filter(country => country.countryAnswers.every(answer => answer.missingWords.length));
console.log(unsupportedCountries.length + ' countries have no complete country-name answer in the graph vocabulary.');
