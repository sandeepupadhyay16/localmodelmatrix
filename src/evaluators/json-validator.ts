import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const AjvConstructor = (Ajv as any).default || Ajv;
const addFormatsModule = (addFormats as any).default || addFormats;

const ajv = new AjvConstructor({ allErrors: true, strict: false });
addFormatsModule(ajv);

export interface JsonValidatorConfig {
  schema?: Record<string, any>;        // JSON Schema definition
  requiredKeys?: string[];             // Explicit required top-level keys
  expectedValues?: Record<string, any>;// Exact key-value pairs that must match
  isToolCall?: boolean;                // Whether testing function calling format: { name: string, arguments: object }
}

export interface JsonEvaluationResult {
  isPassed: boolean;
  score: number;                       // 0 to 100
  parsedJson: any;
  syntaxValid: boolean;
  schemaValid: boolean;
  validationErrors: string[];
  details: string;
}

export function extractJsonString(text: string): string {
  if (!text) return '';

  // 1. Look for <tool_call> ... </tool_call>
  const toolCallMatch = text.match(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/i);
  if (toolCallMatch && toolCallMatch[1]) {
    return toolCallMatch[1].trim();
  }

  // 2. Look for ```json ... ```
  const jsonFenceMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/i);
  if (jsonFenceMatch && jsonFenceMatch[1]) {
    return jsonFenceMatch[1].trim();
  }

  // 3. Look for outermost { ... } or [ ... ]
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return text.substring(firstBrace, lastBrace + 1).trim();
  }

  const firstBracket = text.indexOf('[');
  const lastBracket = text.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
    return text.substring(firstBracket, lastBracket + 1).trim();
  }

  return text.trim();
}

export function evaluateJson(
  generatedResponse: string,
  config: JsonValidatorConfig
): JsonEvaluationResult {
  const jsonString = extractJsonString(generatedResponse);
  const validationErrors: string[] = [];

  if (!jsonString) {
    return {
      isPassed: false,
      score: 0,
      parsedJson: null,
      syntaxValid: false,
      schemaValid: false,
      validationErrors: ['No JSON object or array could be found in the response.'],
      details: 'Missing JSON structure.'
    };
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err: any) {
    return {
      isPassed: false,
      score: 0,
      parsedJson: null,
      syntaxValid: false,
      schemaValid: false,
      validationErrors: [`JSON Syntax Error: ${err.message}`],
      details: `Invalid JSON syntax: ${err.message}`
    };
  }

  // Check required keys
  if (config.requiredKeys && typeof parsed === 'object' && parsed !== null) {
    for (const key of config.requiredKeys) {
      if (!(key in parsed)) {
        validationErrors.push(`Missing required key: '${key}'`);
      }
    }
  }

  // Check expected values
  if (config.expectedValues && typeof parsed === 'object' && parsed !== null) {
    for (const [key, expectedVal] of Object.entries(config.expectedValues)) {
      if (JSON.stringify(parsed[key]) !== JSON.stringify(expectedVal)) {
        validationErrors.push(`Value mismatch for '${key}': expected ${JSON.stringify(expectedVal)}, got ${JSON.stringify(parsed[key])}`);
      }
    }
  }

  // Check BFCL / Tool Call groundTruth validation
  const gt = (config as any).groundTruth;
  if (gt && (config.isToolCall || Array.isArray(gt))) {
    const candidateName = parsed.name || parsed.function?.name || (typeof parsed === 'object' && Object.keys(parsed).length === 1 ? Object.keys(parsed)[0] : undefined);
    const candidateArgs = parsed.arguments || parsed.parameters || (candidateName && parsed[candidateName] ? parsed[candidateName] : parsed);

    // BFCL ground truth is typically an array: [{"function_name": {"arg1": [val1], "arg2": [val2]}}]
    const gtArray = Array.isArray(gt) ? gt : [gt];
    let matchedAnyGt = false;
    const gtMismatchReasons: string[] = [];

    for (const gtItem of gtArray) {
      if (typeof gtItem === 'object' && gtItem !== null) {
        const expectedFnNames = Object.keys(gtItem);
        for (const expectedFn of expectedFnNames) {
          if (candidateName !== expectedFn) {
            gtMismatchReasons.push(`Tool name '${candidateName}' does not match expected '${expectedFn}'`);
            continue;
          }

          const expectedParams = gtItem[expectedFn];
          if (typeof expectedParams !== 'object' || expectedParams === null) {
            matchedAnyGt = true;
            break;
          }

          let paramsOk = true;
          for (const [paramKey, acceptableVals] of Object.entries(expectedParams)) {
            const actualVal = candidateArgs?.[paramKey];
            const allowed = Array.isArray(acceptableVals) ? acceptableVals : [acceptableVals];

            // If empty string is allowed and actualVal is undefined, it's acceptable
            if (actualVal === undefined && allowed.includes('')) {
              continue;
            }

            // Check if actualVal matches any of the acceptable values (with numeric tolerance)
            const matches = allowed.some((allowedVal: any) => {
              if (actualVal === allowedVal) return true;
              if (typeof actualVal === 'number' && typeof allowedVal === 'number') {
                return Math.abs(actualVal - allowedVal) < 1e-4;
              }
              if (typeof actualVal === 'string' && typeof allowedVal === 'number') {
                return parseFloat(actualVal) === allowedVal;
              }
              if (typeof actualVal === 'number' && typeof allowedVal === 'string') {
                return actualVal === parseFloat(allowedVal);
              }
              if (String(actualVal).trim().toLowerCase() === String(allowedVal).trim().toLowerCase()) {
                return true;
              }
              return false;
            });

            if (!matches) {
              paramsOk = false;
              gtMismatchReasons.push(`Parameter '${paramKey}': got ${JSON.stringify(actualVal)}, expected one of ${JSON.stringify(allowed)}`);
            }
          }

          if (paramsOk) {
            matchedAnyGt = true;
            break;
          }
        }
      }
    }

    if (!matchedAnyGt && gtArray.length > 0) {
      validationErrors.push(`Tool call ground truth mismatch: ${gtMismatchReasons.join('; ')}`);
    }
  }

  // Check schema validation if provided
  let schemaValid = true;
  if (config.schema) {
    try {
      const validate = ajv.compile(config.schema);
      const valid = validate(parsed);
      if (!valid && validate.errors) {
        schemaValid = false;
        for (const err of validate.errors) {
          validationErrors.push(`Schema Error at ${err.instancePath || '/'}: ${err.message}`);
        }
      }
    } catch (schemaErr: any) {
      validationErrors.push(`Internal Schema Compilation Warning: ${schemaErr.message}`);
    }
  }

  const isPassed = validationErrors.length === 0;
  const score = isPassed ? 100 : 0;

  return {
    isPassed,
    score,
    parsedJson: parsed,
    syntaxValid: true,
    schemaValid,
    validationErrors,
    details: isPassed ? 'JSON perfectly conforms to schema and expectations.' : `Validation issues: ${validationErrors.join('; ')}`
  };
}
