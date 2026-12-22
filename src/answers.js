export function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/['’ʻ]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const countryAliases = {
  us: ['United States of America', 'USA', 'U S A', 'US', 'U S', 'America'],
  gb: ['UK', 'U K', 'Great Britain', 'Britain'],
  ae: ['UAE', 'U A E'],
  cz: ['Czech Republic'],
  tr: ['Turkey'],
  cv: ['Cape Verde'],
  sz: ['Swaziland'],
  mm: ['Burma'],
  tl: ['East Timor'],
  ci: ['Ivory Coast'],
  cg: ['Republic of Congo', 'Congo Brazzaville'],
  cd: ['Democratic Republic of Congo', 'DR Congo', 'D R Congo', 'Congo Kinshasa'],
  kr: ['Republic of Korea'],
  kp: ['Democratic People’s Republic of Korea'],
  va: ['Holy See', 'Vatican'],
  ps: ['State of Palestine']
};

export function answerNames(country, kind = 'capital') {
  return kind === 'country'
    ? [country.name, ...(countryAliases[country.code] ?? [])]
    : [country.capital, ...country.aliases];
}

export function buildGrammar(countries, kind = 'capital', speechForms = {}) {
  const answers = countries.filter(country => country.enabled)
    .flatMap(country => [...answerNames(country, kind), ...(speechForms[country.code] ?? [])])
    .map(normalize);
  const phrases = [...new Set(answers)];
  return [...phrases, 'it is', kind === 'country' ? 'the country is' : 'the capital is', 'i think it is', 'and', 'or', '[unk]'];
}

export function recognitionSettings(countries, kind, vocabulary, adaptPronunciations = false) {
  const field = kind === 'country' ? 'countryAnswers' : 'answers';
  const unsupported = new Set(vocabulary.flatMap(record =>
    record[field].filter(answer => answer.missingWords.length).map(answer => answer.phrase)));
  const speechForms = kind === 'capital' && adaptPronunciations
    ? Object.fromEntries(vocabulary.map(record => [record.code,
      (record.speechPronunciations ?? []).filter(answer => !answer.missingWords.length).map(answer => answer.phrase)]))
    : {};
  return { speechForms, grammar: buildGrammar(countries, kind, speechForms).filter(phrase => !unsupported.has(phrase)) };
}

const additionalCapitals = {
  bo: ['La Paz'],
  sz: ['Lobamba'],
  za: ['Cape Town', 'Bloemfontein']
};

const answerPrefixes = new Set(['', 'it is', 'the capital is', 'i think it is']);

export function createResolver(countries, kind = 'capital', speechForms = {}) {
  const entries = countries.flatMap(country => answerNames(country, kind)
    .map(answer => ({
      code: country.code,
      answer: normalize(answer),
      entity: kind === 'capital' && additionalCapitals[country.code]?.includes(answer) ? normalize(answer) : country.code
    })));
  for (const country of countries) {
    for (const answer of speechForms[country.code] ?? []) {
      entries.push({ code: country.code, answer: normalize(answer), entity: country.code, speechOnly: true });
    }
  }
  entries.sort((a, b) => b.answer.length - a.answer.length);
  return text => {
    const normalized = normalize(text.replace(/\[unk\]/gi, ' '));
    if (!normalized) return { status: 'unknown', matches: [], entities: 0 };
    let remaining = ' ' + normalized + ' ';
    const matches = new Set();
    const entities = new Set();
    let speechOnly = false;
    let canonical = false;
    for (const entry of entries) {
      const phrase = ' ' + entry.answer + ' ';
      if (remaining.includes(phrase)) {
        matches.add(entry.code);
        entities.add(entry.code + ':' + entry.entity);
        if (entry.speechOnly) speechOnly = true;
        else canonical = true;
        remaining = remaining.replaceAll(phrase, ' ');
      }
    }
    // Pronunciation phrases are accepted as complete spoken answers, optionally
    // preceded by a common answer prefix. Keep mixed-capital detection intact.
    if (speechOnly && !canonical && matches.size === 1 && !answerPrefixes.has(remaining.trim())) {
      return { status: 'unmatched', matches: [], entities: 0 };
    }
    return {
      status: matches.size === 1 ? 'matched' : matches.size > 1 ? 'ambiguous' : 'unmatched',
      matches: [...matches],
      entities: entities.size
    };
  };
}

export function createMatcher(countries, kind = 'capital', speechForms = {}) {
  const resolve = createResolver(countries, kind, speechForms);
  return (text, code) => {
    const { status, matches, entities } = resolve(text);
    return {
      verdict: status === 'unknown' ? 'unknown' : entities === 1 && matches.includes(code) ? 'correct' : 'wrong',
      matches
    };
  };
}
