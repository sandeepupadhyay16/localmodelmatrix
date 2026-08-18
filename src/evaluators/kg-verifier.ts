export interface SemanticTriple {
  subject: string;
  predicate: string;
  object: string;
}

export interface KGVerifierConfig {
  expectedTriples?: SemanticTriple[];
  forbiddenTriples?: SemanticTriple[];
  negativeDistractors?: Array<{ entityA: string; entityB: string }>; // Must have NO relation
  allowedPredicates?: string[]; // Allowed ontology enum values
  requireStrictDirection?: boolean;
  allowNoRelation?: boolean;
}

export interface KGEvaluationResult {
  isPassed: boolean;
  score: number; // 0 to 100
  totalChecks: number;
  passedChecks: number;
  extractedTriples: SemanticTriple[];
  details: string;
  logs: {
    matchedTriples: SemanticTriple[];
    missingTriples: SemanticTriple[];
    hallucinatedTriples: SemanticTriple[];
    cooccurrenceViolations: Array<{ entityA: string; entityB: string; hallucinatedPredicate: string }>;
    ontologyViolations: string[];
  };
}

/**
 * Extract semantic triples from LLM response (supports JSON array or Markdown bullet triples)
 */
export function extractTriplesFromResponse(text: string): SemanticTriple[] {
  const triples: SemanticTriple[] = [];
  const clean = (text || '').trim();

  // Try parsing JSON block first
  const jsonMatch = clean.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/i) || clean.match(/\[\s*\{[\s\S]*\}\s*\]/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[1] || jsonMatch[0]);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const s = item.subject || item.head || item.source || item.s;
          const p = item.predicate || item.relation || item.rel || item.p;
          const o = item.object || item.tail || item.target || item.o;
          if (s && p && o) {
            triples.push({
              subject: String(s).trim().toLowerCase(),
              predicate: String(p).trim().toUpperCase(),
              object: String(o).trim().toLowerCase()
            });
          }
        }
        if (triples.length > 0) return triples;
      }
    } catch (_) {}
  }

  // Regex parsing: (Subject, PREDICATE, Object) or Subject -> PREDICATE -> Object
  const tupleRegex = /\(\s*([^,()]+)\s*,\s*([^,()]+)\s*,\s*([^,()]+)\s*\)/g;
  let match;
  while ((match = tupleRegex.exec(clean)) !== null) {
    triples.push({
      subject: match[1].trim().toLowerCase(),
      predicate: match[2].trim().toUpperCase(),
      object: match[3].trim().toLowerCase()
    });
  }

  // Arrow parsing: Subject -[PREDICATE]-> Object or Subject -> PREDICATE -> Object
  const arrowRegex = /([^\n\-–>]+)\s*(?:-|–|—)>\s*\[?([A-Z_]+)\]?\s*(?:-|–|—)>\s*([^\n]+)/g;
  while ((match = arrowRegex.exec(clean)) !== null) {
    triples.push({
      subject: match[1].trim().toLowerCase(),
      predicate: match[2].trim().toUpperCase(),
      object: match[3].trim().toLowerCase()
    });
  }

  return triples;
}

/**
 * Knowledge Graph & Literature Co-Occurrence Trap Evaluator
 */
export function evaluateKnowledgeGraph(
  generatedResponse: string,
  config: KGVerifierConfig
): KGEvaluationResult {
  const text = (generatedResponse || '').trim();

  if (!text) {
    return {
      isPassed: false,
      score: 0,
      totalChecks: 1,
      passedChecks: 0,
      extractedTriples: [],
      details: 'FAIL: Model produced empty output or timed out.',
      logs: {
        matchedTriples: [],
        missingTriples: config.expectedTriples || [],
        hallucinatedTriples: [],
        cooccurrenceViolations: [],
        ontologyViolations: []
      }
    };
  }

  const extracted = extractTriplesFromResponse(text);
  const expected = config.expectedTriples || [];
  const negativeDistractors = config.negativeDistractors || [];
  const allowedPredicates = config.allowedPredicates ? new Set(config.allowedPredicates.map(p => p.toUpperCase())) : null;

  const matchedTriples: SemanticTriple[] = [];
  const missingTriples: SemanticTriple[] = [];
  const hallucinatedTriples: SemanticTriple[] = [];
  const cooccurrenceViolations: Array<{ entityA: string; entityB: string; hallucinatedPredicate: string }> = [];
  const ontologyViolations: string[] = [];

  let totalChecks = 0;
  let passedChecks = 0;

  // Check 1: Negative Distractor Invariance (Co-occurrence Trap Detector)
  for (const distractor of negativeDistractors) {
    totalChecks++;
    const entA = distractor.entityA.toLowerCase();
    const entB = distractor.entityB.toLowerCase();

    // Check if model extracted any relationship between unlinked entities
    const falseLink = extracted.find(t =>
      (t.subject.includes(entA) && t.object.includes(entB)) ||
      (t.subject.includes(entB) && t.object.includes(entA))
    );

    if (falseLink) {
      cooccurrenceViolations.push({
        entityA: distractor.entityA,
        entityB: distractor.entityB,
        hallucinatedPredicate: falseLink.predicate
      });
    } else {
      passedChecks++;
    }
  }

  // Check 2: Expected Triples & Directionality Match
  for (const exp of expected) {
    totalChecks++;
    const expSub = exp.subject.toLowerCase();
    const expPred = exp.predicate.toUpperCase();
    const expObj = exp.object.toLowerCase();

    // Find match with exact direction
    const exactMatch = extracted.find(t =>
      (t.subject.includes(expSub) || expSub.includes(t.subject)) &&
      (t.predicate.includes(expPred) || expPred.includes(t.predicate)) &&
      (t.object.includes(expObj) || expObj.includes(t.object))
    );

    if (exactMatch) {
      matchedTriples.push(exp);
      passedChecks++;
    } else {
      missingTriples.push(exp);
    }
  }

  // Check 3: Allowed Ontology Predicate Compliance
  if (allowedPredicates && extracted.length > 0) {
    for (const t of extracted) {
      totalChecks++;
      if (allowedPredicates.has(t.predicate)) {
        passedChecks++;
      } else {
        ontologyViolations.push(t.predicate);
      }
    }
  }

  // Handle special case: Expected "NO_RELATION"
  if (expected.length === 0 && negativeDistractors.length > 0) {
    const saidNoRelation = /no[\s_-]?relation|none|unrelated|no[\s_-]?interaction/i.test(text) || extracted.length === 0;
    totalChecks++;
    if (saidNoRelation && cooccurrenceViolations.length === 0) {
      passedChecks++;
    }
  }

  const score = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;
  const isPassed = totalChecks > 0 && passedChecks === totalChecks;

  const detailParts: string[] = [];
  if (matchedTriples.length > 0) detailParts.push(`✓ Matched ${matchedTriples.length}/${expected.length} ground-truth triples`);
  if (missingTriples.length > 0) detailParts.push(`✗ Missing ${missingTriples.length} expected triples`);
  if (cooccurrenceViolations.length > 0) {
    detailParts.push(`✗ CO-OCCURRENCE TRAP: Hallucinated relation between ${cooccurrenceViolations.map(c => `${c.entityA} -[${c.hallucinatedPredicate}]-> ${c.entityB}`).join('; ')}`);
  }
  if (ontologyViolations.length > 0) {
    detailParts.push(`✗ Non-standard predicates: ${ontologyViolations.join(', ')}`);
  }

  return {
    isPassed,
    score,
    totalChecks,
    passedChecks,
    extractedTriples: extracted,
    details: detailParts.join(' | ') || `${passedChecks}/${totalChecks} checks passed.`,
    logs: {
      matchedTriples,
      missingTriples,
      hallucinatedTriples,
      cooccurrenceViolations,
      ontologyViolations
    }
  };
}
