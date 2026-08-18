import { runCodeSandbox } from './code-sandbox.js';
import { evaluateMath } from './math-verifier.js';
import { evaluateJson } from './json-validator.js';
import { evaluateIFEval } from './ifeval-verifier.js';
import { evaluateSemantic } from './semantic-verifier.js';
import { evaluateNIAH } from './niah-engine.js';
import { parseJudgeResponse, aggregateConsensus, DEFAULT_RUBRICS } from './consensus-judge.js';
import { diagnoseFailure } from './failure-diagnostics.js';
import { logger } from '../utils/logger.js';

async function runTests() {
  logger.info('=== Testing LocalModelMatrix Evaluators ===');

  let passed = 0;
  let failed = 0;

  // 1. Test Code Sandbox (Python)
  try {
    const pyResult = await runCodeSandbox(
      '```python\ndef is_palindrome(s: str) -> bool:\n    clean = "".join(c.lower() for c in s if c.isalnum())\n    return clean == clean[::-1]\n```',
      {
        language: 'python',
        unitTest: 'assert is_palindrome("A man a plan a canal Panama") == True\nassert is_palindrome("hello") == False'
      }
    );
    if (pyResult.isPassed && pyResult.score === 100) {
      logger.success('Code Sandbox (Python) passed!');
      passed++;
    } else {
      logger.error('Code Sandbox (Python) failed:', pyResult.stderr);
      failed++;
    }
  } catch (err: any) {
    logger.error('Code Sandbox error:', err.message);
    failed++;
  }

  // 2. Test Math Verifier
  try {
    const mathResult1 = evaluateMath(
      'Let us compute step by step. 15 * 12 = 180. \\boxed{180}',
      { expectedAnswer: '180' }
    );
    const mathResult2 = evaluateMath(
      'The one-loop beta function remains negative. This corresponds to option (A).\n\n$$\\boxed{\\text{(A)}}$$',
      { expectedAnswer: 'A' }
    );
    const mathResult3 = evaluateMath(
      'Therefore the answer is $$\\boxed{\\mathbf{A}}$$',
      { expectedAnswer: 'A' }
    );
    if (
      mathResult1.isPassed && mathResult1.score === 100 &&
      mathResult2.isPassed && mathResult2.score === 100 &&
      mathResult3.isPassed && mathResult3.score === 100
    ) {
      logger.success('Math Verifier passed (including LaTeX \\text{(A)} and \\mathbf{A} formats)!');
      passed++;
    } else {
      logger.error('Math Verifier failed:', { mathResult1, mathResult2, mathResult3 });
      failed++;
    }
  } catch (err: any) {
    logger.error('Math Verifier error:', err.message);
    failed++;
  }

  // 3. Test JSON Validator
  try {
    const jsonResult = evaluateJson(
      'Here is the requested output:\n```json\n{\n  "status": "success",\n  "code": 200,\n  "items": ["a", "b"]\n}\n```',
      {
        requiredKeys: ['status', 'code', 'items'],
        schema: {
          type: 'object',
          properties: {
            status: { type: 'string' },
            code: { type: 'number' },
            items: { type: 'array' }
          },
          required: ['status', 'code', 'items']
        }
      }
    );
    if (jsonResult.isPassed && jsonResult.score === 100) {
      logger.success('JSON Schema Validator passed!');
      passed++;
    } else {
      logger.error('JSON Validator failed:', jsonResult.details);
      failed++;
    }
  } catch (err: any) {
    logger.error('JSON Validator error:', err.message);
    failed++;
  }

  // 4. Test IFEval Verifier
  try {
    const ifevalResult = evaluateIFEval(
      'SUMMARY OF QUANTUM COMPUTING:\n- Superposition enables state exploration\n- Entanglement correlates qubit states\n- Error correction preserves coherence',
      {
        rules: [
          { type: 'START_WITH', params: { prefix: 'SUMMARY' } },
          { type: 'EXACT_BULLET_POINTS', params: { count: 3 } },
          { type: 'FORBIDDEN_WORDS', params: { words: ['blockchain', 'cryptocurrency'] } }
        ]
      }
    );
    if (ifevalResult.isPassed && ifevalResult.score === 100) {
      logger.success('IFEval Verifier passed!');
      passed++;
    } else {
      logger.error('IFEval Verifier failed:', ifevalResult.details);
      failed++;
    }
  } catch (err: any) {
    logger.error('IFEval Verifier error:', err.message);
    failed++;
  }

  // 5. Test Semantic Verifier
  try {
    const semanticResult = evaluateSemantic(
      'Mitochondria are double-membrane organelles often referred to as the powerhouse of the cell because they generate ATP via cellular respiration.',
      {
        requiredFacts: ['mitochondria', 'powerhouse', 'atp'],
        prohibitedClaims: ['chloroplasts generate hemoglobin'],
        referenceAnswer: 'Mitochondria are organelles that produce ATP energy in cells.'
      }
    );
    if (semanticResult.isPassed && semanticResult.score >= 80) {
      logger.success('Semantic Verifier passed!');
      passed++;
    } else {
      logger.error('Semantic Verifier failed:', semanticResult.details);
      failed++;
    }
  } catch (err: any) {
    logger.error('Semantic Verifier error:', err.message);
    failed++;
  }

  // 6. Test NIAH Evaluator
  try {
    const niahResult = evaluateNIAH(
      'Based on the document provided, the secret activation sequence is BLUE_PHOENIX_409 as indicated in section 4.',
      {
        contextLengthTokens: 4096,
        needleDepthPercent: 50,
        needleKey: 'secret activation sequence',
        needleValue: 'BLUE_PHOENIX_409'
      }
    );
    if (niahResult.isPassed && niahResult.score === 100) {
      logger.success('NIAH Long-Context Evaluator passed!');
      passed++;
    } else {
      logger.error('NIAH failed:', niahResult.details);
      failed++;
    }
  } catch (err: any) {
    logger.error('NIAH error:', err.message);
    failed++;
  }

  // 7. Test 7-Factor Failure Diagnostic Engine
  try {
    const diag1 = diagnoseFailure({
      verifierType: 'JSON_SCHEMA',
      prompt: 'Output JSON',
      rawOutput: '```json\n{"name": "test"}\n```',
      score: 0,
      isPassed: false,
      verifierLogs: { errors: [] }
    });

    const diag2 = diagnoseFailure({
      verifierType: 'MATH_EXACT',
      prompt: 'Calculate 1/2',
      expectedOutput: '0.5',
      rawOutput: 'The answer is 1/2.',
      score: 0,
      isPassed: false,
      verifierLogs: {}
    });

    const diag3 = diagnoseFailure({
      verifierType: 'MATH_EXACT',
      prompt: 'Finance calculation',
      rawOutput: '',
      executionTimeMs: 0,
      outputTokens: 0,
      score: 0,
      isPassed: false,
      verifierLogs: {}
    });

    const diag4 = diagnoseFailure({
      verifierType: 'IFEVAL_RULES',
      prompt: 'Write an email without commas',
      rawOutput: '<think>Let me think about not using commas...</think>',
      executionTimeMs: 45000,
      outputTokens: 8192,
      finishReason: 'length',
      score: 0,
      isPassed: false,
      verifierLogs: { finishReason: 'length' }
    });

    if (
      diag1?.category === 'FORMAT_SCHEMA_VIOLATION' &&
      diag2?.category === 'EVALUATOR_INFLEXIBILITY' &&
      diag3?.category === 'INFRASTRUCTURE_HARNESS_FAULT' &&
      diag4?.category === 'REASONING_BUDGET_EXHAUSTED'
    ) {
      logger.success('Failure Diagnostic Engine passed (including Reasoning Budget Exhaustion)!');
      passed++;
    } else {
      logger.error('Failure Diagnostic Engine unexpected results:', { diag1, diag2, diag3, diag4 });
      failed++;
    }
  } catch (err: any) {
    logger.error('Failure Diagnostic Engine error:', err.message);
    failed++;
  }

  // 8. Test Level 4: BFCL Function Calling with <tool_call> tags
  try {
    const bfclResult = evaluateJson(
      'To calculate the triangle area, I will call the appropriate tool:\n<tool_call>{"name": "calculate_triangle_area", "arguments": {"base": 10, "height": 5, "unit": "units"}}</tool_call>',
      {
        requiredKeys: ['name', 'arguments'],
        isToolCall: true,
        schema: {
          type: 'object',
          properties: {
            name: { type: 'string', enum: ['calculate_triangle_area'] },
            arguments: {
              type: 'object',
              properties: {
                base: { type: 'number' },
                height: { type: 'number' }
              },
              required: ['base', 'height']
            }
          },
          required: ['name', 'arguments']
        }
      }
    );
    if (bfclResult.isPassed && bfclResult.score === 100) {
      logger.success('Level 4: BFCL Tool Calling Evaluator passed!');
      passed++;
    } else {
      logger.error('Level 4 BFCL failed:', bfclResult.details);
      failed++;
    }
  } catch (err: any) {
    logger.error('Level 4 BFCL error:', err.message);
    failed++;
  }

  // 9. Test Level 4: AIME 2024 Olympiad Integer Extraction
  try {
    const aimeResult = evaluateMath(
      'After 25 steps of algebraic substitution and modular arithmetic reduction, we conclude:\n\nTherefore the answer is \\boxed{204}.',
      { expectedAnswer: '204' }
    );
    if (aimeResult.isPassed && aimeResult.score === 100) {
      logger.success('Level 4: AIME 2024 Integer Evaluator passed!');
      passed++;
    } else {
      logger.error('Level 4 AIME failed:', aimeResult.details);
      failed++;
    }
  } catch (err: any) {
    logger.error('Level 4 AIME error:', err.message);
    failed++;
  }

  // 10. Test Level 4: ClassEval Python OOP Execution
  try {
    const classEvalCode = `\`\`\`python
class AreaCalculator:
    def __init__(self, radius: float):
        self.radius = radius
    def calculate_circle_area(self) -> float:
        import math
        return math.pi * (self.radius ** 2)
\`\`\``;
    const classEvalHarness = `
calc = AreaCalculator(10.0)
import math
assert abs(calc.calculate_circle_area() - (math.pi * 100)) < 1e-4
`;
    const ceResult = await runCodeSandbox(classEvalCode, {
      language: 'python',
      unitTest: classEvalHarness
    });
    if (ceResult.isPassed && ceResult.score === 100) {
      logger.success('Level 4: ClassEval Sandbox Execution passed!');
      passed++;
    } else {
      logger.error('Level 4 ClassEval failed:', ceResult.stderr);
      failed++;
    }
  } catch (err: any) {
    logger.error('Level 4 ClassEval error:', err.message);
    failed++;
  }

  // 11. Test Level 5: LongBench Multi-Document Fact Extraction
  try {
    const lbResult = evaluateSemantic(
      'Based on the provided research paper, ground truth is not established in the paper because experimental labels were derived via heuristics.',
      {
        requiredFacts: ['ground truth is not established in the paper'],
        referenceAnswer: 'Ground truth is not established in the paper'
      }
    );
    if (lbResult.isPassed && lbResult.score === 100) {
      logger.success('Level 5: LongBench Fact Evaluator passed!');
      passed++;
    } else {
      logger.error('Level 5 LongBench failed:', lbResult.details);
      failed++;
    }
  } catch (err: any) {
    logger.error('Level 5 LongBench error:', err.message);
    failed++;
  }

  logger.info(`=== Test Summary: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

runTests();
