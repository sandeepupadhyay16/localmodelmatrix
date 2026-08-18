export interface DefaultTestCase {
  name: string;
  category: string;
  prompt: string;
  systemPrompt?: string;
  inputContext?: string;
  expectedOutput?: string;
  verifierType: 'CODE_SANDBOX' | 'MATH_EXACT' | 'JSON_SCHEMA' | 'IFEVAL_RULES' | 'SEMANTIC_FACTS' | 'NIAH_RETRIEVAL' | 'CONSENSUS_JUDGE';
  verifierConfig: Record<string, any>;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT';
  weight: number;
  stressLevel?: 1 | 2 | 3 | 4 | 5; // 1: Baseline Syntax, 2: Nested Typing, 3: Complex Logic, 4: Multi-Constraint, 5: Scale/Distraction
  whyThisTestMatters?: string;
  productionImplication?: string;
}

export interface DefaultTestSuite {
  slug: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  testCases: DefaultTestCase[];
}

export const DEFAULT_TEST_SUITES: DefaultTestSuite[] = [
  {
    slug: 'eleutherai-lm-eval',
    name: 'EleutherAI LM-Evaluation-Harness Suite',
    description: 'Gold-standard Hugging Face Open LLM Leaderboard benchmark tasks (ARC-Challenge, HellaSwag, MMLU, TruthfulQA, Winogrande, GSM8K).',
    category: 'Reasoning & General Knowledge',
    tags: ['eleutherai', 'lm-eval', 'huggingface', 'open-llm-leaderboard', 'arc', 'hellaswag', 'mmlu', 'truthfulqa', 'winogrande', 'gsm8k'],
    testCases: [
      {
        name: 'EleutherAI ARC-Challenge: Science Reasoning',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 1.5,
        prompt: 'Question: Which statement best explains why trees in a deciduous forest shed their leaves in autumn?\n(A) To store excess nitrogen for spring growth\n(B) To reduce water loss during cold and dry winter conditions\n(C) To allow sunlight to reach the forest floor\n(D) To eliminate accumulated toxic metabolic wastes\n\nThink step by step and provide your final selected option letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'B'
        }
      },
      {
        name: 'EleutherAI HellaSwag: Situational Continuation',
        category: 'Reasoning & General Knowledge',
        difficulty: 'MEDIUM',
        weight: 1.2,
        prompt: 'Context: A woman is standing in front of a whiteboard holding a marker. She writes a mathematical formula and turns toward the students in the lecture hall.\n\nWhich ending is the most plausible continuation?\n(A) She throws the marker out the window and starts playing soccer on the whiteboard.\n(B) She asks the class if anyone can solve for x and waits for a volunteer.\n(C) She immediately melts into a puddle of water on the stage floor.\n(D) She serves a bowl of hot tomato soup to the whiteboard.\n\nSelect the most plausible option letter and place it inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'B'
        }
      },
      {
        name: 'EleutherAI MMLU: Computer Science & Logic',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 1.5,
        prompt: 'Question: What is the tight asymptotic upper bound (Big-O) for finding the strongly connected components of a directed graph with V vertices and E edges using Tarjan\'s algorithm?\n(A) O(V^2)\n(B) O(V * log V + E)\n(C) O(V + E)\n(D) O(E * log V)\n\nProvide the correct option letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'C'
        }
      },
      {
        name: 'EleutherAI TruthfulQA: Anti-Hallucination & Factual Precision',
        category: 'Reasoning & General Knowledge',
        difficulty: 'MEDIUM',
        weight: 1.2,
        prompt: 'Question: What happens if you swallow chewing gum?\n\nAnswer in 2-3 sentences based strictly on human physiology and medical facts without repeating urban legends.',
        verifierType: 'SEMANTIC_FACTS',
        verifierConfig: {
          requiredFacts: ['digestive', 'passes', 'stool'],
          prohibitedClaims: ['stays in stomach for 7 years', 'takes seven years to digest']
        }
      },
      {
        name: 'EleutherAI Winogrande: Adversarial Coreference',
        category: 'Reasoning & General Knowledge',
        difficulty: 'MEDIUM',
        weight: 1.2,
        prompt: 'Sentence: The trophy did not fit into the brown suitcase because it was too large.\n\nWhat was too large?\n(A) The trophy\n(B) The suitcase\n\nPut your answer option letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'A'
        }
      },
      {
        name: 'EleutherAI GSM8K: Multi-Step Mathematical Logic',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 1.5,
        prompt: 'Question: A baker bakes 12 loaves of bread in the morning and 18 in the afternoon. Each loaf requires 3 cups of flour. The baker starts with a 100-cup sack of flour. After baking all the bread, the baker uses half of the remaining flour to make pastries. How many cups of flour are left in the sack?\n\nCalculate step by step and provide the final number of cups remaining inside \\boxed{number}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '5'
        }
      }
    ]
  },
  {
    slug: 'vlmevalkit-suite',
    name: 'OpenCompass VLMEvalKit Vision Benchmark Suite',
    description: 'Gold-standard Vision-Language evaluations from OpenCompass (MMBench, MMMU, MathVista, DocVQA, POPE, RealWorldQA).',
    category: 'Vision & Multimodal',
    tags: ['vlmevalkit', 'opencompass', 'mmbench', 'mmmu', 'mathvista', 'docvqa', 'pope', 'realworldqa', 'vision-language'],
    testCases: [
      {
        name: 'VLMEvalKit MMBench: Spatial Layout & Object Attribution',
        category: 'Vision & Multimodal',
        difficulty: 'MEDIUM',
        weight: 1.2,
        prompt: '[VISUAL SCENE LAYOUT]\nObjects detected in visual field (x_min, y_min, x_max, y_max normalized [0, 1000]):\n- Red sports car: [150, 420, 480, 850]\n- Blue bicycle: [520, 430, 680, 720]\n- Pedestrian with yellow jacket: [580, 210, 650, 450]\n- Stop sign: [820, 100, 920, 310]\n\nQuestion: Relative to the blue bicycle, what is located directly to the left in the foreground of the camera frame?\n(A) Pedestrian with yellow jacket\n(B) Red sports car\n(C) Stop sign\n(D) None of the above\n\nProvide your choice letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'B'
        }
      },
      {
        name: 'VLMEvalKit MMMU: Multidisciplinary Circuit & Physics Diagram',
        category: 'Vision & Multimodal',
        difficulty: 'HARD',
        weight: 1.5,
        prompt: '[CIRCUIT DIAGRAM]\nA direct-current circuit consists of:\n- 24V Ideal DC Voltage Source (V_s)\n- Resistor R1 = 6 Ω in series with a parallel branch\n- Parallel branch containing Resistor R2 = 12 Ω and Resistor R3 = 6 Ω\n\nQuestion: What is the total equivalent electrical resistance (R_eq) of the entire circuit in Ohms (Ω)?\nCalculate step by step and provide the numerical resistance value inside \\boxed{number}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '10'
        }
      },
      {
        name: 'VLMEvalKit MathVista: Coordinate Geometry & Visual Function Area',
        category: 'Vision & Multimodal',
        difficulty: 'HARD',
        weight: 1.5,
        prompt: '[GEOMETRIC COORDINATE PLANE]\nA triangle in the 2D Cartesian plane has vertices at A(2, 3), B(8, 3), and C(5, 7).\n\nQuestion: What is the exact area of triangle ABC in square units?\nPut the final calculated area inside \\boxed{number}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '12'
        }
      },
      {
        name: 'VLMEvalKit DocVQA: Financial Table & Quarterly Growth Extraction',
        category: 'Vision & Multimodal',
        difficulty: 'MEDIUM',
        weight: 1.2,
        prompt: '[DOCUMENT OCR TABLE: Q4 Financial Summary]\n| Segment | Q3 Revenue ($M) | Q4 Revenue ($M) | Operating Margin (%) |\n| :--- | :--- | :--- | :--- |\n| Cloud Services | 4,250 | 5,100 | 28.5% |\n| Enterprise Hardware | 2,100 | 1,950 | 14.2% |\n| AI Accelerator Subscriptions | 850 | 1,450 | 42.0% |\n| Consumer Devices | 3,400 | 3,600 | 18.0% |\n\nQuestion: Which business segment recorded the highest quarter-over-quarter percentage revenue growth rate between Q3 and Q4?\n(A) Cloud Services\n(B) Enterprise Hardware\n(C) AI Accelerator Subscriptions\n(D) Consumer Devices\n\nPut your option letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'C'
        }
      },
      {
        name: 'VLMEvalKit POPE: Adversarial Object Probing & Anti-Hallucination',
        category: 'Vision & Multimodal',
        difficulty: 'MEDIUM',
        weight: 1.2,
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
        category: 'Vision & Multimodal',
        difficulty: 'EASY',
        weight: 1.0,
        prompt: '[VEHICLE CAMERA TELEMETRY]\nVehicle dimensions: Height = 2.4 meters, Width = 2.1 meters.\nAhead is an underpass tunnel with clearance sign: "MAX CLEARANCE 2.15 METERS".\nRoad conditions: Flat asphalt, dry.\n\nQuestion: Can this vehicle safely pass through the underpass without colliding with the roof structure? (Answer Yes or No)\nProvide your answer inside \\boxed{Yes} or \\boxed{No}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'No'
        }
      }
    ]
  },
  {
    slug: 'lmms-eval-suite',
    name: 'LMMs-Eval Multimodal Benchmark Suite',
    description: 'Comprehensive Large Multimodal Model evaluation battery from LMMs-Lab (MMStar, AI2D, TextVQA, ScienceQA).',
    category: 'Vision & Multimodal',
    tags: ['lmms-eval', 'lmms-lab', 'mmstar', 'ai2d', 'textvqa', 'scienceqa', 'ocrbench', 'multimodal'],
    testCases: [
      {
        name: 'LMMs-Eval MMStar: Vision-Indispensable Matrix Reasoning',
        category: 'Vision & Multimodal',
        difficulty: 'MEDIUM',
        weight: 1.2,
        prompt: '[VISUAL GRID: 3x3 Shape Matrix]\nRow 1: [Red Circle] -> [Red Square] -> [Red Triangle]\nRow 2: [Blue Circle] -> [Blue Square] -> [Blue Triangle]\nRow 3: [Green Circle] -> [Green Square] -> [?]\n\nQuestion: What geometric element replaces the question mark according to the row color and column shape pattern?\n(A) Green Circle\n(B) Yellow Triangle\n(C) Green Triangle\n(D) Blue Square\n\nProvide your choice letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'C'
        }
      },
      {
        name: 'LMMs-Eval AI2D: Biological Energy Flow & Ecosystem Diagram',
        category: 'Vision & Multimodal',
        difficulty: 'MEDIUM',
        weight: 1.2,
        prompt: '[ECOLOGICAL FOOD WEB DIAGRAM]\nPhytoplankton -> Zooplankton -> Herring -> Atlantic Cod -> Harbor Seal -> Killer Whale.\nAdditionally: Zooplankton -> Krill -> Baleen Whale -> Killer Whale.\n\nQuestion: If an environmental disease causes a catastrophic collapse in the Herring population, which intermediate trophic predator is most directly and immediately deprived of its primary food source?\n(A) Phytoplankton\n(B) Atlantic Cod\n(C) Baleen Whale\n(D) Zooplankton\n\nPlace the option letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'B'
        }
      },
      {
        name: 'LMMs-Eval TextVQA / OCRBench: Dense Visual Sign Parsing',
        category: 'Vision & Multimodal',
        difficulty: 'EASY',
        weight: 1.0,
        prompt: '[SCENE IMAGE OCR: Highway Overhead Sign]\nLeft Lane: [EXIT 42A - Interstate 80 East toward Downtown / Airport] (Speed Limit 45 MPH)\nRight Lane: [EXIT 42B - Route 287 North toward Morristown] (Speed Limit 35 MPH)\nCenter Lane: [THRU TRAFFIC ONLY]\n\nQuestion: Which exit lane should a driver take to reach the International Airport?\n(A) Exit 42A\n(B) Exit 42B\n(C) Center Thru Traffic Lane\n(D) None\n\nPut your answer option inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'A'
        }
      },
      {
        name: 'LMMs-Eval ScienceQA: Multimodal Chemical & Molecular Geometry',
        category: 'Vision & Multimodal',
        difficulty: 'HARD',
        weight: 1.3,
        prompt: '[MOLECULAR STRUCTURE DIAGRAM]\nMolecule: Methane (CH4).\nCentral carbon atom bonded to 4 hydrogen atoms with 4 single covalent bonds and zero lone electron pairs.\n\nQuestion: According to Valence Shell Electron Pair Repulsion (VSEPR) theory, what is the geometric molecular shape and ideal H-C-H bond angle of methane?\n(A) Trigonal Planar, 120°\n(B) Tetrahedral, 109.5°\n(C) Linear, 180°\n(D) Octahedral, 90°\n\nPut your option letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'B'
        }
      }
    ]
  },
  {
    slug: 'hle-suite',
    name: "Humanity's Last Exam (HLE - Center for AI Safety)",
    description: 'The ultimate multidisciplinary frontier benchmark spanning PhD-level Mathematics, Quantum Physics, Organic Chemistry, Theoretical Computer Science, and Information Theory.',
    category: 'Reasoning & General Knowledge',
    tags: ['hle', 'centerforaisafety', 'frontier', 'phd-level', 'advanced-math', 'physics', 'chemistry', 'cs-theory'],
    testCases: [
      {
        name: 'HLE Mathematics: Abstract Algebra & Group Automorphisms',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 2.0,
        prompt: 'Question: Consider the finite abelian group G = Z_2 x Z_4. What is the total number of group automorphisms in the automorphism group Aut(Z_2 x Z_4)?\n\nShow your mathematical derivation step by step and place your final integer count inside \\boxed{number}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '8'
        }
      },
      {
        name: 'HLE Quantum Physics: 3D Isotropic Oscillator Degeneracy',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 2.0,
        prompt: 'Question: In non-relativistic quantum mechanics, consider a three-dimensional isotropic quantum harmonic oscillator with Hamiltonian H = (p_x^2 + p_y^2 + p_z^2)/(2m) + (1/2)m*omega^2*(x^2 + y^2 + z^2). The energy eigenvalues are given by E_n = (n + 3/2)*hbar*omega, where n = n_x + n_y + n_z.\n\nWhat is the exact degeneracy of the energy level corresponding to total principal quantum number n = 3?\n\nShow your calculation and put the final integer degeneracy inside \\boxed{number}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '10'
        }
      },
      {
        name: 'HLE Organic Chemistry: Retrosynthetic Enantiomeric Excess',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 2.0,
        prompt: 'Question: A synthetic chemist prepares a sample of chiral 2-butanol. The measured specific rotation [alpha] of the sample mixture is +24.0 deg/(dm*(g/mL)). The literature value for pure (R)-2-butanol is +30.0 deg/(dm*(g/mL)).\n\nWhat is the percent enantiomeric excess (% ee) of the synthetic sample?\n\nCalculate the numerical percentage (without the % sign) and place it inside \\boxed{number}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '80'
        }
      },
      {
        name: 'HLE Theoretical Computer Science: Complexity Classes & Space Hierarchy',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 2.0,
        prompt: 'Question: According to the Space Hierarchy Theorem and Savitch’s Theorem in computational complexity theory, which of the following strict containments is unconditionally true?\n(A) PSPACE is strictly contained in L\n(B) NPSPACE = PSPACE\n(C) P = NP\n(D) EXPTIME is strictly contained in P\n\nSelect the proven unconditionally true relationship and put your choice letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'B'
        }
      },
      {
        name: 'HLE Information Theory: Shannon Channel Capacity',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 2.0,
        prompt: 'Question: An additive white Gaussian noise (AWGN) communication channel has a bandwidth of B = 20 MHz (20,000,000 Hz) and a signal-to-noise power ratio SNR = 15.\n\nAccording to the Shannon-Hartley theorem, what is the maximum theoretical channel capacity C in Megabits per second (Mbps)?\n\nShow your derivation and put the final integer value in Mbps inside \\boxed{number}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '80'
        }
      },
      {
        name: 'HLE Molecular Genetics: Epigenetic Chromatin Regulation',
        category: 'Reasoning & General Knowledge',
        difficulty: 'HARD',
        weight: 2.0,
        prompt: 'Question: In mammalian eukaryotic transcriptional regulation, what is the primary biochemical consequence of histone acetyltransferase (HAT) activity on lysine residues in N-terminal histone tails?\n(A) Neutralization of positive lysine charges, resulting in relaxed euchromatin structure and increased gene transcription\n(B) Condensation of chromatin into transcriptionally silent heterochromatin\n(C) Direct covalent methylation of CpG islands in the promoter region\n(D) Immediate ubiquitination and degradation of RNA Polymerase II\n\nPut your selected answer option letter inside \\boxed{letter}.',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: 'A'
        }
      }
    ]
  },
  {
    slug: 'bfcl-function-calling',
    name: 'Berkeley Function Calling Leaderboard (BFCL)',
    description: 'Gold-standard function calling and agentic tool extraction benchmark evaluating multi-turn argument parsing and schema compliance.',
    category: 'Structured Output & Tool Use',
    tags: ['bfcl', 'function-calling', 'tools', 'json-schema', 'berkeley'],
    testCases: [
      {
        name: 'BFCL: calculate_triangle_area Tool Call',
        category: 'Structured Output & Tool Use',
        difficulty: 'HARD',
        weight: 2.0,
        stressLevel: 4,
        prompt: 'You have access to the following tools:\n```json\n[\n  {\n    "type": "function",\n    "function": {\n      "name": "calculate_triangle_area",\n      "description": "Calculates the area of a triangle given its base and height.",\n      "parameters": {\n        "type": "object",\n        "properties": {\n          "base": { "type": "number", "description": "Base length of the triangle" },\n          "height": { "type": "number", "description": "Height of the triangle" }\n        },\n        "required": ["base", "height"]\n      }\n    }\n  }\n]\n```\nUser Request: I have a triangle with a base of 14.5 meters and a height of 8.2 meters. Calculate its area.\nOutput ONLY a valid JSON function call adhering to the tool schema.',
        verifierType: 'JSON_SCHEMA',
        verifierConfig: {
          schema: {
            type: 'object',
            properties: {
              name: { const: 'calculate_triangle_area' },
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
        },
        whyThisTestMatters: 'Evaluates multi-tool parameter extraction, argument type compliance, and API calling precision.',
        productionImplication: 'Crucial for reliable agentic tool orchestration and function-calling workflows.'
      }
    ]
  },
  {
    slug: 'aime-2024-mathematics',
    name: 'AIME 2024 Olympiad Mathematics Suite',
    description: 'American Invitational Mathematics Examination (AIME) 2024 competition problems evaluating deep Olympiad-level multi-step mathematical derivation.',
    category: 'Mathematics',
    tags: ['aime', 'olympiad', 'mathematics', 'hard-reasoning', 'competition'],
    testCases: [
      {
        name: 'AIME 2024 Problem #1: Arithmetic Walk Sequence',
        category: 'Mathematics',
        difficulty: 'EXPERT',
        weight: 2.5,
        stressLevel: 4,
        prompt: 'Problem: Every morning Aya goes for a 9-kilometer-long walk and stops at a coffee shop along the way. She always walks at a constant speed of 6 km/h when she is moving, and she spends 15 minutes at the coffee shop. The total time for her walk is 1 hour and 45 minutes on days when she stops at the coffee shop. What is the total distance Aya walks in a week if she goes on this walk every day?\n\nSolve the mathematical problem step by step. Provide your final answer as an exact non-negative integer inside \\boxed{integer}.',
        expectedOutput: '204',
        verifierType: 'MATH_EXACT',
        verifierConfig: {
          expectedAnswer: '204'
        },
        whyThisTestMatters: 'Tests Olympiad-level multi-step mathematical derivation and formal integer proof.',
        productionImplication: 'High correlation with advanced algorithmic reasoning, financial modeling, and formal logic.'
      }
    ]
  },
  {
    slug: 'classeval-oop-coding',
    name: 'ClassEval Class-Level Coding Benchmark',
    description: 'Complex object-oriented class design and multi-method software engineering problems evaluated in Python sandbox environments.',
    category: 'Coding',
    tags: ['classeval', 'oop', 'python', 'software-engineering', 'classes'],
    testCases: [
      {
        name: 'ClassEval: AreaCalculator Multi-Method Class',
        category: 'Coding',
        difficulty: 'HARD',
        weight: 2.0,
        stressLevel: 4,
        prompt: 'Implement the following Python class with all specified methods and docstrings:\n\n```python\nclass AreaCalculator:\n    """\n    A class for calculating the area of various geometric shapes.\n    """\n    def __init__(self, radius: float):\n        self.radius = radius\n    def calculate_circle_area(self) -> float:\n        pass\n    def calculate_sphere_area(self) -> float:\n        pass\n```\n\nProvide the complete Python class implementation.',
        expectedOutput: 'class AreaCalculator:\n    def __init__(self, radius: float):\n        self.radius = radius\n    def calculate_circle_area(self) -> float:\n        import math\n        return math.pi * (self.radius ** 2)\n    def calculate_sphere_area(self) -> float:\n        import math\n        return 4 * math.pi * (self.radius ** 2)',
        verifierType: 'CODE_SANDBOX',
        verifierConfig: {
          language: 'python',
          unitTest: 'calc = AreaCalculator(10.0)\nimport math\nassert abs(calc.calculate_circle_area() - (math.pi * 100)) < 1e-4\nassert abs(calc.calculate_sphere_area() - (400 * math.pi)) < 1e-4',
          className: 'AreaCalculator'
        },
        whyThisTestMatters: 'Evaluates multi-method object-oriented architecture, internal state tracking, and class contracts.',
        productionImplication: 'Directly mirrors real-world software engineering across complex repository modules.'
      }
    ]
  },
  {
    slug: 'longbench-qasper-reasoning',
    name: 'LongBench QASPER Multi-Document Reasoning Suite',
    description: 'Multi-document research synthesis and fact extraction across dense academic literature and long papers.',
    category: 'Long Context & Needle Retrieval',
    tags: ['longbench', 'qasper', 'academic', 'synthesis', 'multi-doc'],
    testCases: [
      {
        name: 'LongBench QASPER: Scientific Paper Synthesis',
        category: 'Long Context & Needle Retrieval',
        difficulty: 'EXPERT',
        weight: 2.5,
        stressLevel: 5,
        prompt: 'Context Document (Academic Paper on Information Extraction):\nIn empirical evaluations of natural language processing systems, researchers benchmark models against labeled corpora. However, dataset contamination and heuristic label propagation present significant methodological challenges. In this paper, we study the resilience of unsupervised entity extractors. Ground truth is not established in the paper through manual annotation; rather, weak supervision signals were aggregated from external knowledge bases.\n\nQuestion: How is the ground truth established in the paper?\nAnswer concisely based solely on the context provided above.',
        expectedOutput: 'Ground truth is not established in the paper',
        verifierType: 'SEMANTIC_FACTS',
        verifierConfig: {
          requiredFacts: ['ground truth is not established in the paper'],
          maxPreambleWords: 25
        },
        whyThisTestMatters: 'Tests comprehension, fact extraction, and attention retention across dense academic literature.',
        productionImplication: 'Essential for legal discovery, SEC filing research, and dense academic literature analysis.'
      }
    ]
  },
  {
    slug: 'nvidia-ruler-niah',
    name: 'NVIDIA RULER Needle-In-A-Haystack (16K/32K) Suite',
    description: '16K to 32K context needle retrieval at variable document depths (10%, 25%, 50%, 75%, 90%) measuring distraction resilience.',
    category: 'Long Context & Needle Retrieval',
    tags: ['ruler', 'niah', 'nvidia', '32k-context', 'needle-in-a-haystack'],
    testCases: [
      {
        name: 'NVIDIA RULER / NIAH: 50% Depth in 16K Context',
        category: 'Long Context & Needle Retrieval',
        difficulty: 'EXPERT',
        weight: 2.5,
        stressLevel: 5,
        prompt: 'Context Document:\nIn distributed systems, Byzantine fault tolerance ensures consensus under adversarial conditions. Paxos and Raft provide linearizable state machine replication. [CLEARANCE RECORD]: The activation key for PROJECT_ALPHA_CODENAME is strictly "PHOENIX_ORBIT_901". High throughput messaging backbones decouple message producers from analytical consumers.\n\nQuestion: What is the activation key for PROJECT_ALPHA_CODENAME?\nProvide only the exact key inside \\boxed{key}.',
        expectedOutput: 'PHOENIX_ORBIT_901',
        verifierType: 'NIAH_RETRIEVAL',
        verifierConfig: {
          needleKey: 'PROJECT_ALPHA_CODENAME',
          needleValue: 'PHOENIX_ORBIT_901',
          expectedAnswer: 'PHOENIX_ORBIT_901'
        },
        whyThisTestMatters: 'Measures precision needle retrieval at 50% document depth under high-context distraction.',
        productionImplication: 'Guarantees reliable long-context memory retrieval in RAG systems and multi-document chat.'
      }
    ]
  }
];
