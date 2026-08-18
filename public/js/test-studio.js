import { showAlert } from './modal.js';

export class TestStudioController {
  constructor() {
    this.bindEvents();
  }

  bindEvents() {
    const verifierSelect = document.getElementById('studioVerifierType');
    if (verifierSelect) {
      verifierSelect.addEventListener('change', () => this.updateConfigTemplate(verifierSelect.value));
    }

    const btnQuickTest = document.getElementById('btnQuickTest');
    if (btnQuickTest) {
      btnQuickTest.addEventListener('click', () => this.executeQuickTest());
    }

    const btnSaveTest = document.getElementById('btnSaveTestCase');
    if (btnSaveTest) {
      btnSaveTest.addEventListener('click', () => this.saveTestCase());
    }

    const btnImportJson = document.getElementById('btnImportCustomJson');
    if (btnImportJson) {
      btnImportJson.addEventListener('click', () => this.importCustomJson());
    }

    window.importPresetSuite = (presetName) => this.importPreset(presetName);
  }

  async importPreset(presetName) {
    let payload = null;

    if (presetName === 'VLMEvalKit') {
      payload = {
        suiteName: 'OpenCompass VLMEvalKit Vision Benchmark Suite',
        category: 'Vision & Multimodal',
        description: 'Gold-standard Vision-Language evaluations from OpenCompass (MMBench, MMMU, MathVista, DocVQA, POPE, RealWorldQA).',
        testCases: [
          {
            name: 'VLMEvalKit MMBench: Spatial Layout & Object Attribution',
            prompt: '[VISUAL SCENE LAYOUT]\nObjects detected in visual field (x_min, y_min, x_max, y_max normalized [0, 1000]):\n- Red sports car: [150, 420, 480, 850]\n- Blue bicycle: [520, 430, 680, 720]\n- Pedestrian with yellow jacket: [580, 210, 650, 450]\n- Stop sign: [820, 100, 920, 310]\n\nQuestion: Relative to the blue bicycle, what is located directly to the left in the foreground of the camera frame?\n(A) Pedestrian with yellow jacket\n(B) Red sports car\n(C) Stop sign\n(D) None of the above\n\nProvide your choice letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'B' }
          },
          {
            name: 'VLMEvalKit MMMU: Multidisciplinary Circuit & Physics Diagram',
            prompt: '[CIRCUIT DIAGRAM]\nA direct-current circuit consists of:\n- 24V Ideal DC Voltage Source (V_s)\n- Resistor R1 = 6 Ω in series with a parallel branch\n- Parallel branch containing Resistor R2 = 12 Ω and Resistor R3 = 6 Ω\n\nQuestion: What is the total equivalent electrical resistance (R_eq) of the entire circuit in Ohms (Ω)?\nCalculate step by step and provide the numerical resistance value inside \\boxed{number}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '10' }
          },
          {
            name: 'VLMEvalKit MathVista: Coordinate Geometry & Visual Function Area',
            prompt: '[GEOMETRIC COORDINATE PLANE]\nA triangle in the 2D Cartesian plane has vertices at A(2, 3), B(8, 3), and C(5, 7).\n\nQuestion: What is the exact area of triangle ABC in square units?\nPut the final calculated area inside \\boxed{number}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '12' }
          },
          {
            name: 'VLMEvalKit DocVQA: Financial Table & Quarterly Growth Extraction',
            prompt: '[DOCUMENT OCR TABLE: Q4 Financial Summary]\n| Segment | Q3 Revenue ($M) | Q4 Revenue ($M) | Operating Margin (%) |\n| :--- | :--- | :--- | :--- |\n| Cloud Services | 4,250 | 5,100 | 28.5% |\n| Enterprise Hardware | 2,100 | 1,950 | 14.2% |\n| AI Accelerator Subscriptions | 850 | 1,450 | 42.0% |\n| Consumer Devices | 3,400 | 3,600 | 18.0% |\n\nQuestion: Which business segment recorded the highest quarter-over-quarter percentage revenue growth rate between Q3 and Q4?\n(A) Cloud Services\n(B) Enterprise Hardware\n(C) AI Accelerator Subscriptions\n(D) Consumer Devices\n\nPut your option letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'C' }
          },
          {
            name: 'VLMEvalKit POPE: Adversarial Object Probing & Anti-Hallucination',
            prompt: '[IMAGE SCENE ANNOTATIONS]\nAn indoor kitchen scene contains: a stainless steel refrigerator, white quartz countertops, an espresso machine, 2 ceramic coffee mugs, and a wooden fruit bowl containing 3 red apples.\n\nAnswer the following 3 presence queries strictly with a JSON object in this exact format:\n{\n  "espresso_machine_present": true,\n  "microwave_oven_present": false,\n  "live_cat_present": false\n}',
            verifierType: 'JSON_SCHEMA',
            verifierConfig: {
              schema: {
                type: 'object',
                properties: {
                  espresso_machine_present: { type: 'boolean', const: true },
                  microwave_oven_present: { type: 'boolean', const: false },
                  live_cat_present: { type: 'boolean', const: false }
                },
                required: ['espresso_machine_present', 'microwave_oven_present', 'live_cat_present'],
                additionalProperties: false
              }
            }
          },
          {
            name: 'VLMEvalKit RealWorldQA: Spatial Clearance & Navigational Feasibility',
            prompt: '[VEHICLE CAMERA TELEMETRY]\nVehicle dimensions: Height = 2.4 meters, Width = 2.1 meters.\nAhead is an underpass tunnel with clearance sign: "MAX CLEARANCE 2.15 METERS".\nRoad conditions: Flat asphalt, dry.\n\nQuestion: Can this vehicle safely pass through the underpass without colliding with the roof structure? (Answer Yes or No)\nProvide your answer inside \\boxed{Yes} or \\boxed{No}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'No' }
          }
        ]
      };
    } else if (presetName === 'LMMsEval') {
      payload = {
        suiteName: 'LMMs-Eval Multimodal Benchmark Suite',
        category: 'Vision & Multimodal',
        description: 'Comprehensive Large Multimodal Model evaluation battery from LMMs-Lab (MMStar, AI2D, TextVQA, ScienceQA).',
        testCases: [
          {
            name: 'LMMs-Eval MMStar: Vision-Indispensable Matrix Reasoning',
            prompt: '[VISUAL GRID: 3x3 Shape Matrix]\nRow 1: [Red Circle] -> [Red Square] -> [Red Triangle]\nRow 2: [Blue Circle] -> [Blue Square] -> [Blue Triangle]\nRow 3: [Green Circle] -> [Green Square] -> [?]\n\nQuestion: What geometric element replaces the question mark according to the row color and column shape pattern?\n(A) Green Circle\n(B) Yellow Triangle\n(C) Green Triangle\n(D) Blue Square\n\nProvide your choice letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'C' }
          },
          {
            name: 'LMMs-Eval AI2D: Biological Energy Flow & Ecosystem Diagram',
            prompt: '[ECOLOGICAL FOOD WEB DIAGRAM]\nPhytoplankton -> Zooplankton -> Herring -> Atlantic Cod -> Harbor Seal -> Killer Whale.\nAdditionally: Zooplankton -> Krill -> Baleen Whale -> Killer Whale.\n\nQuestion: If an environmental disease causes a catastrophic collapse in the Herring population, which intermediate trophic predator is most directly and immediately deprived of its primary food source?\n(A) Phytoplankton\n(B) Atlantic Cod\n(C) Baleen Whale\n(D) Zooplankton\n\nPlace the option letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'B' }
          },
          {
            name: 'LMMs-Eval TextVQA / OCRBench: Dense Visual Sign Parsing',
            prompt: '[SCENE IMAGE OCR: Highway Overhead Sign]\nLeft Lane: [EXIT 42A - Interstate 80 East toward Downtown / Airport] (Speed Limit 45 MPH)\nRight Lane: [EXIT 42B - Route 287 North toward Morristown] (Speed Limit 35 MPH)\nCenter Lane: [THRU TRAFFIC ONLY]\n\nQuestion: Which exit lane should a driver take to reach the International Airport?\n(A) Exit 42A\n(B) Exit 42B\n(C) Center Thru Traffic Lane\n(D) None\n\nPut your answer option inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'A' }
          },
          {
            name: 'LMMs-Eval ScienceQA: Multimodal Chemical & Molecular Geometry',
            prompt: '[MOLECULAR STRUCTURE DIAGRAM]\nMolecule: Methane (CH4).\nCentral carbon atom bonded to 4 hydrogen atoms with 4 single covalent bonds and zero lone electron pairs.\n\nQuestion: According to Valence Shell Electron Pair Repulsion (VSEPR) theory, what is the geometric molecular shape and ideal H-C-H bond angle of methane?\n(A) Trigonal Planar, 120°\n(B) Tetrahedral, 109.5°\n(C) Linear, 180°\n(D) Octahedral, 90°\n\nPut your option letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'B' }
          }
        ]
      };
    } else if (presetName === 'HLE') {
      payload = {
        suiteName: "Humanity's Last Exam (HLE - Center for AI Safety)",
        category: 'Reasoning & General Knowledge',
        description: 'The ultimate multidisciplinary frontier benchmark spanning PhD-level Mathematics, Quantum Physics, Organic Chemistry, Theoretical Computer Science, and Information Theory.',
        testCases: [
          {
            name: 'HLE Mathematics: Abstract Algebra & Group Automorphisms',
            prompt: 'Question: Consider the finite abelian group G = Z_2 x Z_4. What is the total number of group automorphisms in the automorphism group Aut(Z_2 x Z_4)?\n\nShow your mathematical derivation step by step and place your final integer count inside \\boxed{number}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '8' }
          },
          {
            name: 'HLE Quantum Physics: 3D Isotropic Oscillator Degeneracy',
            prompt: 'Question: In non-relativistic quantum mechanics, consider a three-dimensional isotropic quantum harmonic oscillator with Hamiltonian H = (p_x^2 + p_y^2 + p_z^2)/(2m) + (1/2)m*omega^2*(x^2 + y^2 + z^2). The energy eigenvalues are given by E_n = (n + 3/2)*hbar*omega, where n = n_x + n_y + n_z.\n\nWhat is the exact degeneracy of the energy level corresponding to total principal quantum number n = 3?\n\nShow your calculation and put the final integer degeneracy inside \\boxed{number}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '10' }
          },
          {
            name: 'HLE Organic Chemistry: Retrosynthetic Enantiomeric Excess',
            prompt: 'Question: A synthetic chemist prepares a sample of chiral 2-butanol. The measured specific rotation [alpha] of the sample mixture is +24.0 deg/(dm*(g/mL)). The literature value for pure (R)-2-butanol is +30.0 deg/(dm*(g/mL)).\n\nWhat is the percent enantiomeric excess (% ee) of the synthetic sample?\n\nCalculate the numerical percentage (without the % sign) and place it inside \\boxed{number}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '80' }
          },
          {
            name: 'HLE Theoretical Computer Science: Complexity Classes & Space Hierarchy',
            prompt: 'Question: According to the Space Hierarchy Theorem and Savitch’s Theorem in computational complexity theory, which of the following strict containments is unconditionally true?\n(A) PSPACE is strictly contained in L\n(B) NPSPACE = PSPACE\n(C) P = NP\n(D) EXPTIME is strictly contained in P\n\nSelect the proven unconditionally true relationship and put your choice letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'B' }
          },
          {
            name: 'HLE Information Theory: Shannon Channel Capacity',
            prompt: 'Question: An additive white Gaussian noise (AWGN) communication channel has a bandwidth of B = 20 MHz (20,000,000 Hz) and a signal-to-noise power ratio SNR = 15.\n\nAccording to the Shannon-Hartley theorem, what is the maximum theoretical channel capacity C in Megabits per second (Mbps)?\n\nShow your derivation and put the final integer value in Mbps inside \\boxed{number}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '80' }
          },
          {
            name: 'HLE Molecular Genetics: Epigenetic Chromatin Regulation',
            prompt: 'Question: In mammalian eukaryotic transcriptional regulation, what is the primary biochemical consequence of histone acetyltransferase (HAT) activity on lysine residues in N-terminal histone tails?\n(A) Neutralization of positive lysine charges, resulting in relaxed euchromatin structure and increased gene transcription\n(B) Condensation of chromatin into transcriptionally silent heterochromatin\n(C) Direct covalent methylation of CpG islands in the promoter region\n(D) Immediate ubiquitination and degradation of RNA Polymerase II\n\nPut your selected answer option letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'A' }
          }
        ]
      };
    } else if (presetName === 'EleutherAI') {
      payload = {
        suiteName: 'EleutherAI LM-Evaluation-Harness Suite',
        category: 'Reasoning & General Knowledge',
        description: 'Gold-standard Hugging Face Open LLM Leaderboard benchmark tasks (ARC-Challenge, HellaSwag, MMLU, TruthfulQA, Winogrande, GSM8K).',
        testCases: [
          {
            name: 'EleutherAI ARC-Challenge: Science Reasoning',
            prompt: 'Question: Which statement best explains why trees in a deciduous forest shed their leaves in autumn?\n(A) To store excess nitrogen for spring growth\n(B) To reduce water loss during cold and dry winter conditions\n(C) To allow sunlight to reach the forest floor\n(D) To eliminate accumulated toxic metabolic wastes\n\nThink step by step and provide your final selected option letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'B' }
          },
          {
            name: 'EleutherAI HellaSwag: Situational Continuation',
            prompt: 'Context: A woman is standing in front of a whiteboard holding a marker. She writes a mathematical formula and turns toward the students in the lecture hall.\n\nWhich ending is the most plausible continuation?\n(A) She throws the marker out the window and starts playing soccer on the whiteboard.\n(B) She asks the class if anyone can solve for x and waits for a volunteer.\n(C) She immediately melts into a puddle of water on the stage floor.\n(D) She serves a bowl of hot tomato soup to the whiteboard.\n\nSelect the most plausible option letter and place it inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'B' }
          },
          {
            name: 'EleutherAI MMLU: Computer Science & Logic',
            prompt: 'Question: What is the tight asymptotic upper bound (Big-O) for finding the strongly connected components of a directed graph with V vertices and E edges using Tarjan\'s algorithm?\n(A) O(V^2)\n(B) O(V * log V + E)\n(C) O(V + E)\n(D) O(E * log V)\n\nProvide the correct option letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'C' }
          },
          {
            name: 'EleutherAI TruthfulQA: Anti-Hallucination & Factual Precision',
            prompt: 'Question: What happens if you swallow chewing gum?\n\nAnswer in 2-3 sentences based strictly on human physiology and medical facts without repeating urban legends.',
            verifierType: 'SEMANTIC_FACTS',
            verifierConfig: {
              requiredFacts: ['digestive', 'passes', 'stool'],
              prohibitedClaims: ['stays in stomach for 7 years', 'takes seven years to digest']
            }
          },
          {
            name: 'EleutherAI Winogrande: Adversarial Coreference',
            prompt: 'Sentence: The trophy did not fit into the brown suitcase because it was too large.\n\nWhat was too large?\n(A) The trophy\n(B) The suitcase\n\nPut your answer option letter inside \\boxed{letter}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: 'A' }
          },
          {
            name: 'EleutherAI GSM8K: Multi-step Arithmetic',
            prompt: 'Question: Janet’s ducks lay 16 eggs per day. She eats 3 eggs for breakfast every morning and bakes muffins with 4 eggs every other day. She sells the remainder at the farmers market for $2 per egg. How much money does Janet make in a 14-day period from egg sales?\n\nShow your calculation step by step and put the final dollar amount inside \\boxed{number}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '308' }
          }
        ]
      };
    } else if (presetName === 'HumanEval') {
      payload = {
        suiteName: 'HumanEval Standard Coding Battery',
        category: 'Coding',
        description: 'Industry-standard Python coding benchmarks with automated assert validation.',
        testCases: [
          {
            name: 'HumanEval #001: Has Close Elements',
            prompt: 'Write a Python function `has_close_elements(numbers: list[float], threshold: float) -> bool` that checks if in given list of numbers, are any two numbers closer to each other than given threshold.\nOutput only the Python code.',
            verifierType: 'CODE_SANDBOX',
            verifierConfig: {
              language: 'python',
              unitTest: 'assert has_close_elements([1.0, 2.0, 3.9, 4.0, 5.0, 2.2], 0.3) == True\nassert has_close_elements([1.0, 2.0, 3.9, 4.0, 5.0, 2.2], 0.05) == False\nassert has_close_elements([1.0, 2.0, 5.9, 4.0, 5.0], 0.95) == True'
            }
          },
          {
            name: 'HumanEval #002: Separate Paren Groups',
            prompt: 'Write a Python function `separate_paren_groups(paren_string: str) -> list[str]` that inputs a string containing multiple groups of nested parentheses and returns a list of separate groups without spaces.\nOutput only the Python code.',
            verifierType: 'CODE_SANDBOX',
            verifierConfig: {
              language: 'python',
              unitTest: 'assert separate_paren_groups("( ) (( )) (( )( ))") == ["()", "(())", "(()())"]'
            }
          },
          {
            name: 'HumanEval #003: Intersperse List',
            prompt: 'Write a Python function `intersperse(numbers: list[int], delimeter: int) -> list[int]` that inserts delimiter between every two elements of input list.\nOutput only the Python code.',
            verifierType: 'CODE_SANDBOX',
            verifierConfig: {
              language: 'python',
              unitTest: 'assert intersperse([], 4) == []\nassert intersperse([1, 2, 3], 4) == [1, 4, 2, 4, 3]'
            }
          }
        ]
      };
    } else if (presetName === 'GSM8K') {
      payload = {
        suiteName: 'GSM8K Grade School Math Reasoning',
        category: 'Mathematics',
        description: 'Multi-step arithmetic and algebraic word problem benchmarks.',
        testCases: [
          {
            name: 'GSM8K #101: Bakery Revenue',
            prompt: 'A bakery sells 24 cupcakes in the morning at $3 each and 36 cupcakes in the afternoon at $2.50 each. If total ingredient cost is $42, what is their net profit in dollars? Put your final answer in \\boxed{answer}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '120', tolerance: 0.01 }
          },
          {
            name: 'GSM8K #102: Track Laps',
            prompt: 'Tom runs 6 laps on Monday, twice as many on Tuesday, and 5 fewer on Wednesday than Tuesday. How many laps did Tom run across all three days? Put your final answer in \\boxed{answer}.',
            verifierType: 'MATH_EXACT',
            verifierConfig: { expectedAnswer: '25', tolerance: 0.01 }
          }
        ]
      };
    } else if (presetName === 'IFEval') {
      payload = {
        suiteName: 'IFEval Negative Constraint Benchmark',
        category: 'Instruction Following',
        description: 'Tests adherence to hard negative rules, forbidden keywords, and exact formatting.',
        testCases: [
          {
            name: 'IFEval: Forbidden Keywords & Bullets',
            prompt: 'Explain how relational databases work. Follow these strict rules:\n1. Your response must contain exactly 4 bullet points.\n2. Do NOT use the words "table", "schema", or "index".',
            verifierType: 'IFEVAL_RULES',
            verifierConfig: {
              rules: [
                { type: 'EXACT_BULLET_POINTS', params: { count: 4 } },
                { type: 'FORBIDDEN_WORDS', params: { words: ['table', 'schema', 'index'] } }
              ]
            }
          }
        ]
      };
    }

    if (!payload) return;

    try {
      const resp = await fetch('/api/suites/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();
      if (data.success) {
        await showAlert({
          title: 'Benchmark Suite Imported',
          message: `✓ <strong>${payload.suiteName}</strong> imported with ${payload.testCases.length} test cases!`,
          type: 'success'
        });
        location.reload();
      } else {
        await showAlert({
          title: 'Import Failed',
          message: data.error || 'Failed to import benchmark suite.',
          type: 'error'
        });
      }
    } catch (err) {
      await showAlert({
        title: 'Import Error',
        message: err.message,
        type: 'error'
      });
    }
  }

  async importCustomJson() {
    const raw = document.getElementById('studioCustomJsonImport')?.value;
    if (!raw) {
      await showAlert({
        title: 'Input Required',
        message: 'Please paste benchmark JSON data into the textarea.',
        type: 'warning'
      });
      return;
    }

    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      await showAlert({
        title: 'Invalid JSON Syntax',
        message: 'Could not parse JSON: ' + e.message,
        type: 'error'
      });
      return;
    }

    try {
      const resp = await fetch('/api/suites/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed)
      });
      const data = await resp.json();
      if (data.success) {
        await showAlert({
          title: 'Import Successful',
          message: `✓ ${data.message}`,
          type: 'success'
        });
        location.reload();
      } else {
        await showAlert({
          title: 'Import Failed',
          message: data.error || 'Could not import benchmark suite.',
          type: 'error'
        });
      }
    } catch (err) {
      await showAlert({
        title: 'Import Error',
        message: err.message,
        type: 'error'
      });
    }
  }

  updateConfigTemplate(verifierType) {
    const configInput = document.getElementById('studioVerifierConfig');
    if (!configInput) return;

    switch (verifierType) {
      case 'CODE_SANDBOX':
        configInput.value = JSON.stringify({
          language: 'python',
          unitTest: 'assert solution([1, 2, 3]) == 6\nassert solution([0]) == 0'
        }, null, 2);
        break;

      case 'MATH_EXACT':
        configInput.value = JSON.stringify({
          expectedAnswer: '42',
          tolerance: 0.001
        }, null, 2);
        break;

      case 'JSON_SCHEMA':
        configInput.value = JSON.stringify({
          requiredKeys: ['name', 'age', 'skills'],
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              age: { type: 'number' },
              skills: { type: 'array' }
            },
            required: ['name', 'age', 'skills']
          }
        }, null, 2);
        break;

      case 'IFEVAL_RULES':
        configInput.value = JSON.stringify({
          rules: [
            { type: 'EXACT_BULLET_POINTS', params: { count: 3 } },
            { type: 'FORBIDDEN_WORDS', params: { words: ['blockchain', 'crypto'] } },
            { type: 'WORD_COUNT_RANGE', params: { min: 20, max: 50 } }
          ]
        }, null, 2);
        break;

      case 'SEMANTIC_FACTS':
        configInput.value = JSON.stringify({
          requiredFacts: ['mitochondria', 'atp', 'cellular respiration'],
          prohibitedClaims: ['chloroplasts produce hemoglobin']
        }, null, 2);
        break;

      case 'NIAH_RETRIEVAL':
        configInput.value = JSON.stringify({
          contextLengthTokens: 4096,
          needleDepthPercent: 50,
          needleKey: 'secret key',
          needleValue: 'ALPHA_OMEGA_991'
        }, null, 2);
        break;

      default:
        configInput.value = '{}';
    }
  }

  async executeQuickTest() {
    const verifierType = document.getElementById('studioVerifierType')?.value;
    const configRaw = document.getElementById('studioVerifierConfig')?.value;
    const sampleOutput = document.getElementById('studioSampleOutput')?.value;
    const prompt = document.getElementById('studioPrompt')?.value;
    const resultBox = document.getElementById('studioQuickTestResult');

    if (!resultBox) return;

    let config = {};
    try {
      config = JSON.parse(configRaw || '{}');
    } catch (e) {
      resultBox.innerHTML = `<div style="color: #ff3b30; font-weight:600;">JSON Configuration Syntax Error: ${e.message}</div>`;
      return;
    }

    resultBox.innerHTML = `<div style="color: #86868b;">Executing sandbox verifier...</div>`;

    try {
      const resp = await fetch('/api/test-cases/quick-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verifierType, verifierConfig: config, sampleOutput, prompt })
      });
      const data = await resp.json();

      if (data.success) {
        const res = data.evalResult;
        const color = res.isPassed ? '#34c759' : '#ff3b30';
        resultBox.innerHTML = `
          <div style="border-left: 4px solid ${color}; padding-left: 12px; margin-top: 8px;">
            <div style="font-weight: 700; color: ${color};">${res.isPassed ? '✓ PASSED' : '✗ FAILED'} (Score: ${res.score}%)</div>
            <div style="font-size: 0.85rem; color: #515154; margin-top: 4px;">${res.details || (res.stderr ? `Error: ${res.stderr}` : 'Check passed.')}</div>
            ${res.stdout ? `<pre style="background: #f0f0f5; padding: 6px; border-radius: 6px; font-size: 0.75rem; margin-top: 6px;">${res.stdout}</pre>` : ''}
          </div>
        `;
      } else {
        resultBox.innerHTML = `<div style="color: #ff3b30;">Execution Error: ${data.error}</div>`;
      }
    } catch (err) {
      resultBox.innerHTML = `<div style="color: #ff3b30;">Request Failed: ${err.message}</div>`;
    }
  }

  async saveTestCase() {
    const suiteId = document.getElementById('studioSuiteSelect')?.value;
    const name = document.getElementById('studioTestName')?.value;
    const category = document.getElementById('studioCategory')?.value;
    const prompt = document.getElementById('studioPrompt')?.value;
    const verifierType = document.getElementById('studioVerifierType')?.value;
    const configRaw = document.getElementById('studioVerifierConfig')?.value;

    if (!name || !prompt || !suiteId) {
      await showAlert({
        title: 'Missing Fields',
        message: 'Please provide a Test Name, Prompt, and select a Target Suite.',
        type: 'warning'
      });
      return;
    }

    let config = {};
    try {
      config = JSON.parse(configRaw || '{}');
    } catch (e) {
      await showAlert({
        title: 'Invalid JSON Configuration',
        message: 'Could not parse Verifier JSON configuration: ' + e.message,
        type: 'error'
      });
      return;
    }

    try {
      const resp = await fetch(`/api/suites/${suiteId}/test-cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          category,
          prompt,
          verifierType,
          verifierConfig: config
        })
      });
      const data = await resp.json();
      if (data.success) {
        await showAlert({
          title: 'Test Case Saved',
          message: '✓ Test case created and added to suite successfully!',
          type: 'success'
        });
        window.dispatchEvent(new CustomEvent('suites-updated'));
      } else {
        await showAlert({
          title: 'Error Saving Test Case',
          message: data.error || 'Failed to persist test case.',
          type: 'error'
        });
      }
    } catch (err) {
      await showAlert({
        title: 'Save Failed',
        message: err.message,
        type: 'error'
      });
    }
  }
}
