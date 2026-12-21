export function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/['’ʻ]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function buildGrammar(countries) {
  const answers = countries.filter(country => country.enabled)
    .flatMap(({ capital, aliases }) => [capital, ...aliases])
    .map(normalize);
  const phrases = [...new Set(answers)];
  return [...phrases, 'it is', 'the capital is', 'i think it is', 'and', 'or', '[unk]'];
}

const additionalCapitals = {
  bo: ['La Paz'],
  sz: ['Lobamba'],
  za: ['Cape Town', 'Bloemfontein']
};

export function createMatcher(countries) {
  const entries = countries.flatMap(country => [country.capital, ...country.aliases]
        .map(answer => ({
      code: country.code,
      answer: normalize(answer),
      city: additionalCapitals[country.code]?.includes(answer) ? normalize(answer) : normalize(country.capital)
    })));
  entries.sort((a, b) => b.answer.length - a.answer.length);
  return (text, code) => {
    const normalized = normalize(text.replace(/\[unk\]/gi, ' '));
    if (!normalized) return { verdict: 'unknown', matches: [] };
    let remaining = ' ' + normalized + ' ';
    const matches = new Set();
    const cities = new Set();
    for (const entry of entries) {
      const phrase = ' ' + entry.answer + ' ';
      if (remaining.includes(phrase)) {
        matches.add(entry.code);
        cities.add(entry.code + ':' + entry.city);
        remaining = remaining.replaceAll(phrase, ' ');
      }
    }
    return {
      verdict: cities.size === 1 && matches.has(code) ? 'correct' : 'wrong',
      matches: [...matches]
    };
  };
}
