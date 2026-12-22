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

export function buildGrammar(countries, kind = 'capital') {
  const answers = countries.filter(country => country.enabled)
    .flatMap(country => answerNames(country, kind))
    .map(normalize);
  const phrases = [...new Set(answers)];
  return [...phrases, 'it is', kind === 'country' ? 'the country is' : 'the capital is', 'i think it is', 'and', 'or', '[unk]'];
}

const additionalCapitals = {
  bo: ['La Paz'],
  sz: ['Lobamba'],
  za: ['Cape Town', 'Bloemfontein']
};

export function createResolver(countries, kind = 'capital') {
  const entries = countries.flatMap(country => answerNames(country, kind)
    .map(answer => ({
      code: country.code,
      answer: normalize(answer),
      entity: kind === 'capital' && additionalCapitals[country.code]?.includes(answer) ? normalize(answer) : country.code
    })));
  entries.sort((a, b) => b.answer.length - a.answer.length);
  return text => {
    const normalized = normalize(text.replace(/\[unk\]/gi, ' '));
    if (!normalized) return { status: 'unknown', matches: [], entities: 0 };
    let remaining = ' ' + normalized + ' ';
    const matches = new Set();
    const entities = new Set();
    for (const entry of entries) {
      const phrase = ' ' + entry.answer + ' ';
      if (remaining.includes(phrase)) {
        matches.add(entry.code);
        entities.add(entry.code + ':' + entry.entity);
        remaining = remaining.replaceAll(phrase, ' ');
      }
    }
    return {
      status: matches.size === 1 ? 'matched' : matches.size > 1 ? 'ambiguous' : 'unmatched',
      matches: [...matches],
      entities: entities.size
    };
  };
}

export function createMatcher(countries, kind = 'capital') {
  const resolve = createResolver(countries, kind);
  return (text, code) => {
    const { status, matches, entities } = resolve(text);
    return {
      verdict: status === 'unknown' ? 'unknown' : entities === 1 && matches.includes(code) ? 'correct' : 'wrong',
      matches
    };
  };
}
