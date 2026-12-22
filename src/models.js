export const models = {
  small: {
    name: 'Small US English 0.15',
    archive: 'models/vosk-model-small-en-us-0.15.tar.gz',
    vocabulary: 'vocabulary-report.json'
  },
  lgraph: {
    name: 'US English 0.22 dynamic graph',
    archive: 'models/vosk-model-en-us-0.22-lgraph.tar.gz',
    vocabulary: 'vocabulary-report-lgraph.json'
  }
};

export const lgraphParts = [1, 2, 3].map(number => models.lgraph.archive + '.' + number);
