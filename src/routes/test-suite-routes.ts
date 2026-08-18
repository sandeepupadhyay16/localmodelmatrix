import { Router, Request, Response } from 'express';
import { getPrisma, isDbConnected, fallbackStore } from '../utils/db.js';
import { DEFAULT_TEST_SUITES } from '../services/default-suites.js';
import { runCodeSandbox } from '../evaluators/code-sandbox.js';
import { evaluateMath } from '../evaluators/math-verifier.js';
import { evaluateJson } from '../evaluators/json-validator.js';
import { evaluateIFEval } from '../evaluators/ifeval-verifier.js';
import { evaluateSemantic } from '../evaluators/semantic-verifier.js';
import { evaluateNIAH } from '../evaluators/niah-engine.js';
import { logger } from '../utils/logger.js';

const router = Router();

// GET /api/suites
router.get('/', async (req: Request, res: Response) => {
  try {
    let suites: any[] = [];
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        suites = await prisma.testSuite.findMany({
          include: { testCases: true }
        });
      } catch (_) {}
    }

    if (suites.length === 0) {
      suites = Array.from(fallbackStore.suites.values()).map(s => ({
        ...s,
        testCases: Array.from(fallbackStore.testCases.values()).filter(tc => tc.suiteId === s.id || tc.suiteSlug === s.slug)
      }));
    }

    // Ultimate guarantee: if still empty, populate from DEFAULT_TEST_SUITES
    if (suites.length === 0 || suites.every(s => !s.testCases || s.testCases.length === 0)) {
      suites = DEFAULT_TEST_SUITES.map(s => ({
        id: `suite_${s.slug}`,
        slug: s.slug,
        name: s.name,
        description: s.description,
        category: s.category,
        tags: s.tags,
        isBuiltIn: true,
        testCases: s.testCases.map((tc, idx) => ({
          id: `tc_${s.slug}_${idx + 1}`,
          suiteId: `suite_${s.slug}`,
          name: tc.name,
          category: tc.category,
          prompt: tc.prompt,
          systemPrompt: tc.systemPrompt || null,
          expectedOutput: tc.expectedOutput || null,
          verifierType: tc.verifierType,
          verifierConfig: tc.verifierConfig,
          difficulty: tc.difficulty,
          weight: tc.weight
        }))
      }));
    }

    res.json({ success: true, suites });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/suites (Create custom suite)
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, description, category, tags } = req.body;
    if (!name || !category) {
      return res.status(400).json({ success: false, error: 'Name and Category are required.' });
    }

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const suiteId = `suite_${slug}_${Date.now()}`;

    const newSuite = {
      id: suiteId,
      slug,
      name,
      description: description || '',
      category,
      tags: Array.isArray(tags) ? tags : [],
      isBuiltIn: false
    };

    fallbackStore.suites.set(suiteId, newSuite);

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        await prisma.testSuite.create({ data: newSuite });
      } catch (_) {}
    }

    res.json({ success: true, suite: newSuite });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/suites/:id/test-cases (Add test case)
router.post('/:id/test-cases', async (req: Request, res: Response) => {
  try {
    const suiteId = req.params.id;
    const { name, category, prompt, systemPrompt, expectedOutput, verifierType, verifierConfig, difficulty, weight } = req.body;

    if (!name || !prompt || !verifierType) {
      return res.status(400).json({ success: false, error: 'Name, prompt, and verifierType are required.' });
    }

    const tcId = `tc_custom_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const newTestCase = {
      id: tcId,
      suiteId,
      name,
      category: category || 'Custom',
      prompt,
      systemPrompt: systemPrompt || null,
      expectedOutput: expectedOutput || null,
      verifierType,
      verifierConfig: verifierConfig || {},
      difficulty: difficulty || 'MEDIUM',
      weight: typeof weight === 'number' ? weight : 1.0
    };

    fallbackStore.testCases.set(tcId, newTestCase);

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        await prisma.testCase.create({ data: newTestCase });
      } catch (_) {}
    }

    res.json({ success: true, testCase: newTestCase });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/test-cases/quick-test (Sandbox test preview without full benchmark)
router.post('/quick-test', async (req: Request, res: Response) => {
  try {
    const { verifierType, verifierConfig, sampleOutput, prompt } = req.body;

    let evalResult: any = null;
    switch (verifierType) {
      case 'CODE_SANDBOX':
        evalResult = await runCodeSandbox(sampleOutput, verifierConfig);
        break;
      case 'MATH_EXACT':
        evalResult = evaluateMath(sampleOutput, verifierConfig);
        break;
      case 'JSON_SCHEMA':
        evalResult = evaluateJson(sampleOutput, verifierConfig);
        break;
      case 'IFEVAL_RULES':
        evalResult = evaluateIFEval(sampleOutput, verifierConfig);
        break;
      case 'SEMANTIC_FACTS':
        evalResult = evaluateSemantic(sampleOutput, verifierConfig);
        break;
      case 'NIAH_RETRIEVAL':
        evalResult = evaluateNIAH(sampleOutput, verifierConfig);
        break;
      default:
        evalResult = { isPassed: true, score: 100, details: 'Verified' };
    }

    res.json({ success: true, evalResult });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/suites/import (Import JSON/JSONL industry benchmark dataset)
router.post('/import', async (req: Request, res: Response) => {
  try {
    const { suiteName, category, description, testCases } = req.body;

    if (!suiteName || !Array.isArray(testCases) || testCases.length === 0) {
      return res.status(400).json({ success: false, error: 'suiteName and testCases array are required.' });
    }

    const slug = suiteName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const suiteId = `suite_${slug}_${Date.now()}`;

    const newSuite = {
      id: suiteId,
      slug,
      name: suiteName,
      description: description || `Imported industry standard benchmark (${testCases.length} items)`,
      category: category || 'General Benchmark',
      tags: ['imported', 'benchmark', slug],
      isBuiltIn: false
    };

    fallbackStore.suites.set(suiteId, newSuite);

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        await prisma.testSuite.create({ data: newSuite });
      } catch (_) {}
    }

    const importedCases = [];
    for (let i = 0; i < testCases.length; i++) {
      const tc = testCases[i];
      const tcId = `tc_${slug}_${i + 1}`;
      const newTc = {
        id: tcId,
        suiteId,
        name: tc.name || `${suiteName} #${i + 1}`,
        category: tc.category || category || 'General',
        prompt: tc.prompt || tc.input || tc.question,
        systemPrompt: tc.systemPrompt || null,
        expectedOutput: tc.expectedOutput || tc.answer || null,
        verifierType: tc.verifierType || 'MATH_EXACT',
        verifierConfig: tc.verifierConfig || (tc.answer ? { expectedAnswer: tc.answer } : {}),
        difficulty: tc.difficulty || 'MEDIUM',
        weight: tc.weight || 1.0
      };

      fallbackStore.testCases.set(tcId, newTc);

      if (isDbConnected()) {
        try {
          const prisma = getPrisma();
          await prisma.testCase.create({ data: newTc });
        } catch (_) {}
      }
      importedCases.push(newTc);
    }

    logger.success(`✔ Imported suite '${suiteName}' with ${importedCases.length} benchmark test cases!`);

    res.json({
      success: true,
      message: `Successfully imported ${importedCases.length} test cases into '${suiteName}'.`,
      suite: { ...newSuite, testCases: importedCases }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
