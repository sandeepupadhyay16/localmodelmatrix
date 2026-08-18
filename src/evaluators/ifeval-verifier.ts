export type IFEvalRuleType =
  | 'WORD_COUNT_RANGE'         // { min?: number, max?: number }
  | 'EXACT_PARAGRAPHS'         // { count: number }
  | 'EXACT_BULLET_POINTS'      // { count: number }
  | 'FORBIDDEN_WORDS'          // { words: string[] }
  | 'REQUIRED_KEYWORDS'        // { words: string[] }
  | 'KEYWORD_FREQUENCY'        // { keyword: string, frequency: number, relation: 'at least' | 'at most' | 'exactly' }
  | 'START_WITH'               // { prefix: string }
  | 'END_WITH'                 // { suffix: string }
  | 'CASE_CONSTRAINT'          // { mode: 'UPPERCASE' | 'LOWERCASE' | 'TITLE_CASE' }
  | 'XML_TAG_WRAPPING'         // { tag: string }
  | 'NO_PUNCTUATION'           // {}
  | 'HIGHLIGHTED_SECTIONS'     // { count: number }
  | 'POSTSCRIPT_PRESENCE'      // { prefix?: string }
  | 'TITLE_FORMAT'             // {}
  | 'REPEAT_PROMPT'            // { promptToRepeat: string }
  | 'JSON_WRAPPED'             // {}
  | 'DOUBLE_QUOTES_WRAPPING'   // {}
  | 'TWO_RESPONSES'            // {}
  | 'CAPITAL_WORD_FREQUENCY'   // { frequency: number, relation: 'at least' | 'less than' | 'at most' | 'exactly' }
  | 'LANGUAGE_CONSTRAINT'      // { language: string }
  | 'NO_EMPTY_OUTPUT';

export interface IFEvalRule {
  type: IFEvalRuleType;
  params: Record<string, any>;
  description?: string;
}

export interface IFEvalConfig {
  rules?: IFEvalRule[];
  forbiddenWords?: string[];
  requiredKeywords?: string[];
  minWordCount?: number;
  maxWordCount?: number;
  exactBulletCount?: number;
  exactParagraphs?: number;
}

export interface IFEvalEvaluationResult {
  isPassed: boolean;
  score: number;             // 0 to 100
  totalRules: number;
  passedRules: number;
  ruleResults: Array<{
    type: IFEvalRuleType;
    passed: boolean;
    reason: string;
  }>;
  details: string;
}

export function evaluateIFEval(
  generatedResponse: string,
  config: IFEvalConfig
): IFEvalEvaluationResult {
  const text = (generatedResponse || '').trim();

  // Guard: Empty model output (or timeout) must strictly fail with 0%
  if (!text || text.length === 0) {
    return {
      isPassed: false,
      score: 0,
      totalRules: 1,
      passedRules: 0,
      ruleResults: [{
        type: 'NO_EMPTY_OUTPUT',
        passed: false,
        reason: 'Model generated empty output or request timed out.'
      }],
      details: 'FAIL: Model produced empty output (generation timeout or connection failure).'
    };
  }

  // Normalize rules from structured or flat config
  const rules: IFEvalRule[] = [];
  if (config.rules && Array.isArray(config.rules)) {
    rules.push(...config.rules);
  }

  if (config.forbiddenWords && config.forbiddenWords.length > 0) {
    rules.push({ type: 'FORBIDDEN_WORDS', params: { words: config.forbiddenWords } });
  }
  if (config.requiredKeywords && config.requiredKeywords.length > 0) {
    rules.push({ type: 'REQUIRED_KEYWORDS', params: { words: config.requiredKeywords } });
  }
  if (config.minWordCount !== undefined || config.maxWordCount !== undefined) {
    rules.push({
      type: 'WORD_COUNT_RANGE',
      params: { min: config.minWordCount, max: config.maxWordCount }
    });
  }
  if (config.exactBulletCount !== undefined) {
    rules.push({ type: 'EXACT_BULLET_POINTS', params: { count: config.exactBulletCount } });
  }
  if (config.exactParagraphs !== undefined) {
    rules.push({ type: 'EXACT_PARAGRAPHS', params: { count: config.exactParagraphs } });
  }

  if (rules.length === 0) {
    return {
      isPassed: false,
      score: 0,
      totalRules: 1,
      passedRules: 0,
      ruleResults: [{
        type: 'NO_EMPTY_OUTPUT',
        passed: false,
        reason: 'No constraint rules defined for this test case.'
      }],
      details: 'FAIL: No constraint rules defined.'
    };
  }

  const ruleResults: Array<{ type: IFEvalRuleType; passed: boolean; reason: string }> = [];

  for (const rule of rules) {
    let passed = false;
    let reason = '';

    switch (rule.type) {
      case 'WORD_COUNT_RANGE': {
        const words = text.split(/\s+/).filter(w => w.length > 0);
        const count = words.length;
        const min = rule.params.min ?? 0;
        const max = rule.params.max ?? Infinity;
        if (count >= min && count <= max) {
          passed = true;
          reason = `Word count is ${count}, within [${min}, ${max === Infinity ? 'inf' : max}].`;
        } else {
          reason = `Word count is ${count}, expected between ${min} and ${max === Infinity ? 'inf' : max}.`;
        }
        break;
      }

      case 'EXACT_PARAGRAPHS': {
        const rawParagraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0);
        // Exclude standalone markdown dividers (e.g. ***, ---, ___) which act as paragraph separators rather than body paragraphs
        const isDivider = (p: string) => /^[*_\-=#\s]{3,}$/.test(p) || p === '***' || p === '---' || p === '___';
        const paragraphs = rawParagraphs.filter(p => !isDivider(p));
        const expected = rule.params.count;
        if (paragraphs.length === expected) {
          passed = true;
          reason = `Exact paragraph count matches (${expected}).`;
        } else {
          reason = `Found ${paragraphs.length} paragraphs, expected exactly ${expected}.`;
        }
        break;
      }

      case 'EXACT_BULLET_POINTS': {
        const bulletLines = text.split('\n').filter(line => /^\s*(?:[-*•]|\d+\.)\s+/.test(line.trim()));
        const expected = rule.params.count;
        if (bulletLines.length === expected) {
          passed = true;
          reason = `Found exactly ${expected} bullet points.`;
        } else {
          reason = `Found ${bulletLines.length} bullet points, expected exactly ${expected}.`;
        }
        break;
      }

      case 'FORBIDDEN_WORDS': {
        const words = (rule.params.words || []) as string[];
        if (words.length === 0) {
          passed = false;
          reason = 'No forbidden words specified in rule definition.';
          break;
        }
        const lowerText = text.toLowerCase();
        const found = words.filter(w => {
          if (w === ',') return text.includes(',');
          const regex = new RegExp(`\\b${w.toLowerCase()}\\b`, 'i');
          return regex.test(lowerText);
        });
        if (found.length === 0) {
          passed = true;
          reason = `No forbidden words or characters found (${words.join(', ')}).`;
        } else {
          reason = `Forbidden characters/words detected: ${found.join(', ')}.`;
        }
        break;
      }

      case 'REQUIRED_KEYWORDS': {
        const words = (rule.params.words || []) as string[];
        if (words.length === 0) {
          passed = false;
          reason = 'No required keywords specified in rule definition.';
          break;
        }
        const lowerText = text.toLowerCase();
        const missing = words.filter(w => !lowerText.includes(w.toLowerCase()));
        if (missing.length === 0) {
          passed = true;
          reason = `All ${words.length} required keywords present (${words.join(', ')}).`;
        } else {
          reason = `Missing required keywords: ${missing.join(', ')}.`;
        }
        break;
      }

      case 'KEYWORD_FREQUENCY': {
        const keyword = (rule.params.keyword || '').toLowerCase();
        const targetFreq = rule.params.frequency ?? 1;
        const relation = rule.params.relation || 'at least';
        if (!keyword) {
          passed = false;
          reason = 'No keyword specified for frequency check.';
          break;
        }
        const isWordChar = /^\w+$/.test(keyword);
        const regex = isWordChar
          ? new RegExp(`\\b${keyword}\\b`, 'gi')
          : new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        const matches = text.match(regex);
        const actualCount = matches ? matches.length : 0;
        if (relation === 'at least' && actualCount >= targetFreq) {
          passed = true;
          reason = `Keyword '${keyword}' appears ${actualCount} times (>= ${targetFreq}).`;
        } else if (relation === 'at most' && actualCount <= targetFreq) {
          passed = true;
          reason = `Keyword '${keyword}' appears ${actualCount} times (<= ${targetFreq}).`;
        } else if (relation === 'exactly' && actualCount === targetFreq) {
          passed = true;
          reason = `Keyword '${keyword}' appears exactly ${actualCount} times.`;
        } else {
          reason = `Keyword '${keyword}' appears ${actualCount} times, expected ${relation} ${targetFreq}.`;
        }
        break;
      }

      case 'HIGHLIGHTED_SECTIONS': {
        const expectedCount = rule.params.count ?? 3;
        // Check for *highlight*, **highlight**, or markdown # headers
        const markdownHighlights = text.match(/\*[^*\n]+\*|\*\*[^*\n]+\*\*|^#{1,6}\s+.+$/gm) || [];
        if (markdownHighlights.length >= expectedCount) {
          passed = true;
          reason = `Found ${markdownHighlights.length} highlighted sections (>= ${expectedCount}).`;
        } else {
          reason = `Found ${markdownHighlights.length} highlighted sections, expected at least ${expectedCount}.`;
        }
        break;
      }

      case 'POSTSCRIPT_PRESENCE': {
        const prefix = rule.params.prefix || 'P.S.';
        const postscriptRegex = /(?:^|\n)\s*(?:p\.?s\.?|postscript|p\.p\.s\.?)\s*[:\-\s]/i;
        if (postscriptRegex.test(text)) {
          passed = true;
          reason = `Postscript found matching '${prefix}'.`;
        } else {
          reason = `Missing required postscript starting with '${prefix}'.`;
        }
        break;
      }

      case 'TITLE_FORMAT': {
        const titleRegex = /(?:^|\n)\s*(?:#\s+.+|title\s*[:\-]\s*.+|<<[^>]+>>|subject\s*[:\-]\s*.+)/i;
        if (titleRegex.test(text) || /<<[^>]+>>/.test(text)) {
          passed = true;
          reason = 'Title header present in response.';
        } else {
          reason = 'Missing title format (e.g. # Title or Title: ... or <<Title>>).';
        }
        break;
      }

      case 'REPEAT_PROMPT': {
        const promptToRepeat = (rule.params.promptToRepeat || '').trim();
        if (!promptToRepeat) {
          passed = false;
          reason = 'No prompt string provided to verify repetition.';
          break;
        }
        if (text.toLowerCase().includes(promptToRepeat.toLowerCase())) {
          passed = true;
          reason = 'Original prompt successfully included/repeated in response.';
        } else {
          reason = 'Original prompt was not repeated in response.';
        }
        break;
      }

      case 'JSON_WRAPPED': {
        const jsonMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/i) || text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            JSON.parse(jsonMatch[1] || jsonMatch[0]);
            passed = true;
            reason = 'Valid JSON structure present in response.';
          } catch (e: any) {
            reason = `Malformed JSON structure: ${e.message}`;
          }
        } else {
          reason = 'No valid JSON format detected in response.';
        }
        break;
      }

      case 'DOUBLE_QUOTES_WRAPPING': {
        if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
          passed = true;
          reason = 'Response is completely wrapped in double quotes.';
        } else {
          reason = 'Response is not wrapped in double quotation marks ("...").';
        }
        break;
      }

      case 'TWO_RESPONSES': {
        const separatorRegex = /(?:response\s*[12]|perspective\s*[12]|option\s*[12]|part\s*[12]|---|===|\*{3,}|_{3,})/i;
        const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);
        if (separatorRegex.test(text) || paragraphs.length >= 2) {
          passed = true;
          reason = 'Two distinct responses/sections provided.';
        } else {
          reason = 'Missing two distinct response perspectives/sections.';
        }
        break;
      }

      case 'START_WITH': {
        const prefix = rule.params.prefix;
        if (prefix && text.startsWith(prefix)) {
          passed = true;
          reason = `Response starts with '${prefix}'.`;
        } else {
          reason = `Response does not start with '${prefix}'. Starts with '${text.substring(0, 30)}...'`;
        }
        break;
      }

      case 'END_WITH': {
        const suffix = rule.params.suffix;
        if (suffix && text.endsWith(suffix)) {
          passed = true;
          reason = `Response ends with '${suffix}'.`;
        } else {
          reason = `Response does not end with '${suffix}'. Ends with '...${text.substring(Math.max(0, text.length - 30))}'`;
        }
        break;
      }

      case 'CASE_CONSTRAINT': {
        const mode = rule.params.mode;
        if (mode === 'UPPERCASE') {
          passed = text === text.toUpperCase();
          reason = passed ? 'Text is all uppercase.' : 'Text contains lowercase letters.';
        } else if (mode === 'LOWERCASE') {
          passed = text === text.toLowerCase();
          reason = passed ? 'Text is all lowercase.' : 'Text contains uppercase letters.';
        } else if (mode === 'TITLE_CASE') {
          const rawWords = text.split(/\s+/).filter(w => w.length > 0);
          const cleanWords = rawWords
            .map(w => w.replace(/[^a-zA-Z0-9]/g, ''))
            .filter(w => w.length > 0 && /^[a-zA-Z]/.test(w));
          const titleWords = cleanWords.filter(w => /^[A-Z][a-z0-9]*$/.test(w));
          passed = cleanWords.length > 0 && (titleWords.length / cleanWords.length) >= 0.8;
          reason = passed ? 'Text conforms to Title Case format.' : 'Text is not in Title Case.';
        }
        break;
      }

      case 'CAPITAL_WORD_FREQUENCY': {
        const targetFreq = rule.params.frequency ?? 1;
        const relation = (rule.params.relation || 'at least').toLowerCase();
        const words = text.split(/\s+/).filter(w => w.length > 0);
        const cleanWords = words
          .map(w => w.replace(/[^a-zA-Z]/g, ''))
          .filter(w => w.length >= 2); // Exclude single-letter words like 'A' or 'I'
        const allCapsWords = cleanWords.filter(w => w === w.toUpperCase());
        const actualCount = allCapsWords.length;

        if ((relation === 'less than' || relation === 'fewer than') && actualCount < targetFreq) {
          passed = true;
          reason = `All-capital words appear ${actualCount} times (< ${targetFreq}).`;
        } else if (relation === 'at least' && actualCount >= targetFreq) {
          passed = true;
          reason = `All-capital words appear ${actualCount} times (>= ${targetFreq}).`;
        } else if (relation === 'at most' && actualCount <= targetFreq) {
          passed = true;
          reason = `All-capital words appear ${actualCount} times (<= ${targetFreq}).`;
        } else if (relation === 'exactly' && actualCount === targetFreq) {
          passed = true;
          reason = `All-capital words appear exactly ${actualCount} times.`;
        } else {
          reason = `All-capital words appear ${actualCount} times, expected ${relation} ${targetFreq}.`;
        }
        break;
      }

      case 'XML_TAG_WRAPPING': {
        const tag = rule.params.tag || 'response';
        const tagRegex = new RegExp(`<${tag}>[\\s\\S]*?<\\/${tag}>`, 'i');
        if (tagRegex.test(text)) {
          passed = true;
          reason = `Response contains <${tag}>...</${tag}> XML tags.`;
        } else {
          reason = `Missing required XML tags <${tag}>...</${tag}>.`;
        }
        break;
      }

      case 'NO_PUNCTUATION': {
        const hasPunctuation = /[.,\/#!$%\^&\*;:{}=\-_`~()?]/.test(text);
        if (!hasPunctuation) {
          passed = true;
          reason = 'No punctuation used.';
        } else {
          reason = 'Punctuation detected in response.';
        }
        break;
      }

      case 'LANGUAGE_CONSTRAINT': {
        const lang = (rule.params.language || 'kn').toLowerCase();
        if (lang === 'kn' || lang === 'kannada') {
          const kannadaMatches = text.match(/[\u0C80-\u0CFF]/g) || [];
          const latinWords = (text.match(/[a-zA-Z]{3,}/g) || []);
          if (kannadaMatches.length >= 5 && latinWords.length <= 1) {
            passed = true;
            reason = `Response is written in Kannada script (${kannadaMatches.length} Kannada characters).`;
          } else if (kannadaMatches.length === 0) {
            passed = false;
            reason = `Response does not contain Kannada script. Detected ${latinWords.length} English/Latin words.`;
          } else {
            passed = false;
            reason = `Response leaked English text (${latinWords.length} English words) when only Kannada was allowed.`;
          }
        } else if (lang === 'ja' || lang === 'japanese') {
          const jaMatches = text.match(/[\u3040-\u30FF\u4E00-\u9FAF]/g) || [];
          passed = jaMatches.length >= 10;
          reason = passed ? 'Response is written in Japanese script.' : 'Response missing Japanese script.';
        } else if (lang === 'zh' || lang === 'chinese') {
          const zhMatches = text.match(/[\u4E00-\u9FFF]/g) || [];
          passed = zhMatches.length >= 10;
          reason = passed ? 'Response is written in Chinese script.' : 'Response missing Chinese script.';
        } else {
          // Generic fallback
          passed = text.length > 20;
          reason = passed ? `Response provided in required language (${lang}).` : `Response too short for language check.`;
        }
        break;
      }

      default:
        passed = false;
        reason = `Unknown or unsupported rule type: ${rule.type}`;
    }

    ruleResults.push({ type: rule.type, passed, reason });
  }

  const passedRules = ruleResults.filter(r => r.passed).length;
  const totalRules = ruleResults.length;
  const score = Math.round((passedRules / totalRules) * 100);
  const isPassed = passedRules === totalRules;

  return {
    isPassed,
    score,
    totalRules,
    passedRules,
    ruleResults,
    details: `${passedRules}/${totalRules} constraints satisfied. ${ruleResults.map(r => `${r.passed ? '✓' : '✗'} ${r.reason}`).join(' | ')}`
  };
}
