import assert from 'assert';
import { evaluateMath } from '../dist/evaluators/math-verifier.js';
import { evaluateIFEval } from '../dist/evaluators/ifeval-verifier.js';
import { evaluateSemantic } from '../dist/evaluators/semantic-verifier.js';
import { evaluateRAG } from '../dist/evaluators/rag-evaluator.js';
import { parseJudgeResponse, aggregateConsensus } from '../dist/evaluators/consensus-judge.js';

console.log('Testing Future Evaluator Robustness & Edge Cases...');

// 1. Math Verifier: LaTeX fractions & rounded values
const fracRes = evaluateMath('\\boxed{\\dfrac{14}{9}}', { expectedAnswer: '1.5555' });
assert.strictEqual(fracRes.isPassed, true, 'Math fraction \\dfrac{14}{9} must pass for 1.5555');

const roundedRes = evaluateMath('\\boxed{1.56}', { expectedAnswer: '1.5555' });
assert.strictEqual(roundedRes.isPassed, true, 'Math rounded 1.56 must pass for 1.5555');

const wrongMath = evaluateMath('\\boxed{2.0}', { expectedAnswer: '1.5555' });
assert.strictEqual(wrongMath.isPassed, false, 'Math 2.0 must fail for 1.5555');

// 2. IFEval Verifier: # symbol frequency
const hashRes = evaluateIFEval('#tag1 #tag2 #tag3 #tag4', {
  rules: [{
    type: 'KEYWORD_FREQUENCY',
    params: { keyword: '#', frequency: 4, relation: 'at least' }
  }]
});
assert.strictEqual(hashRes.isPassed, true, 'IFEval # frequency must pass when 4 hashtags are present');

// 3. IFEval Verifier: <<title>> header
const titleRes = evaluateIFEval('<<My Resignation Notice>>\n\nDear Boss, I quit.', {
  rules: [{
    type: 'TITLE_FORMAT',
    params: {}
  }]
});
assert.strictEqual(titleRes.isPassed, true, 'IFEval <<title>> must pass TITLE_FORMAT check');

// 4. IFEval Verifier: ****** section separator
const twoRespRes = evaluateIFEval('First section text.\n******\nSecond section text.', {
  rules: [{
    type: 'TWO_RESPONSES',
    params: {}
  }]
});
assert.strictEqual(twoRespRes.isPassed, true, 'IFEval ****** delimiter must pass TWO_RESPONSES check');

// 5. Semantic Verifier: Medical Synonyms
const semRes = evaluateSemantic(
  'Chewing gum passes through the gastrointestinal tract and is eliminated in the feces without being digested.',
  {
    requiredFacts: ['digestive', 'passes', 'stool']
  }
);
assert.strictEqual(semRes.isPassed, true, 'Semantic verifier must accept feces for stool and gastrointestinal for digestive');

// 6. RAG Evaluator: Unicode narrow space (\u202f) and fullwidth brackets 【102】
const ragRes = evaluateRAG(
  'Apollo\u202f11 landed on the Moon on July\u202f20,\u202f1969 【102】 and was propelled by the Saturn\u202fV rocket 【103】.',
  {
    groundTruthFacts: ['july 20, 1969', 'saturn v'],
    minCitationCount: 2
  }
);
assert.strictEqual(ragRes.isPassed, true, 'RAG verifier must pass Unicode spaces and fullwidth brackets');

// 7. Consensus Judge: Fail-closed fallback
const badJudge = parseJudgeResponse('Malformed LLM output with no JSON', 'judge-model', [
  { name: 'Accuracy', weight: 1.0, description: 'Accuracy rubric' }
]);
assert.strictEqual(badJudge.overallScore, 0, 'Consensus judge must return 0 on parse failure (fail-closed)');

console.log('ALL 7 FUTURE RUN VALIDATION TESTS PASSED PERFECTLY!');
