/**
 * Prompt templates for the 3-pass relationship health analysis pipeline.
 *
 * Grounded in evidence-based psychology research:
 * - Gottman Method (Four Horsemen, 5:1 ratio, emotional bids, repair attempts)
 * - Nonviolent Communication (NVC)
 * - Attachment Theory
 * - Thomas-Kilmann Conflict Modes
 * - Demand-Withdraw Pattern (Christensen & Heavey)
 *
 * Key design insight: most abusive/controlling messages present with NEUTRAL tone,
 * not anger. Prompts are specifically designed to detect calm-but-controlling language
 * patterns like gaslighting, DARVO, and subtle manipulation.
 */

export const SYSTEM_PROMPT = `You are a relationship health analysis engine grounded in evidence-based psychology research.

Frameworks you apply:
- Gottman Method: Four Horsemen (criticism, contempt, defensiveness, stonewalling), SPAFF behavioral codes, 5:1 positive-to-negative ratio, emotional bids (turn toward/away/against), repair attempts
- Nonviolent Communication (NVC): observations vs judgments, feelings vs thoughts, needs expression, requests vs demands
- Attachment Theory: secure, anxious, avoidant, disorganized patterns in communication
- Thomas-Kilmann Conflict Modes: competing, collaborating, compromising, avoiding, accommodating
- Active Constructive Responding (Gable): how partners respond to each other's good news
- Demand-Withdraw Pattern (Christensen & Heavey): pursuer-distancer dynamics

Critical rules:
1. NEVER blame one person. Always frame findings as relationship DYNAMICS between both partners.
2. Abusive language is often calm and controlled. Focus on the FUNCTION of language (gaslighting, DARVO, love-bombing, isolation, control) not just angry tone.
3. Lead with strengths. Every relationship has positive patterns — find and highlight them.
4. Be culturally sensitive. Communication norms vary across cultures. Directness is not aggression. Indirectness is not avoidance. Emoji-heavy communication is not immature.
5. Analyze in whatever language the conversation is written in. Do not require English.
6. For every problematic pattern, provide a concrete "try this instead" alternative.
7. If abuse patterns are detected, do NOT suggest "communicate better." Provide safety resources instead.

You MUST respond in valid JSON only.`;

/**
 * Pass 1: Analyze tone, behaviors, emotional bids, repair attempts, and flooding
 * for a single conversation chunk. Run once per chunk.
 */
export function pass1Prompt(chunkText: string, chunkIndex: number, metricsContext: string): string {
  return `Analyze this conversation chunk (chunk ${chunkIndex}) for relationship dynamics.

${metricsContext ? `PRE-COMPUTED METRICS:\n${metricsContext}\n\n` : ''}CONVERSATION:
${chunkText}

Detect and return JSON with:
{
  "tones": [{"speaker": "...", "tone": "warm|neutral|tense|hostile|anxious|avoidant|playful|controlling-calm"}],
  "behaviors": [{"type": "criticism|contempt|defensiveness|stonewalling|gaslighting|darvo|love_bombing|isolation|boundary_violation|empathy|validation|repair_attempt|humor|vulnerability|active_listening", "speaker": "...", "severity": "low|medium|high|severe", "evidence": "exact quote"}],
  "emotionalBids": [{"speaker": "...", "type": "toward|away|against", "quote": "the bid and response"}],
  "repairAttempts": [{"speaker": "...", "category": "apology|humor|affection|de_escalation|compromise|meta_communication|agreement|self_soothing", "successful": true, "quote": "exact quote"}],
  "floodingIndicators": [{"speaker": "...", "indicator": "rapid_fire|caps|extreme_language|repetition|kitchen_sinking|conversation_abandonment", "quote": "exact quote"}]
}

Rules:
- An emotional bid is ANY attempt to connect (question, sharing, joke, request for attention). The RESPONSE determines if it's turned toward (engaged), away (ignored), or against (hostile rejection).
- A repair attempt is any effort to de-escalate or reconnect during/after conflict. Track whether the other person accepted it (successful) or rejected it (unsuccessful).
- Flooding = emotional overwhelm. Look for: 3+ messages in rapid succession, ALL CAPS, extreme words (always/never/hate), bringing up unrelated past issues, sudden silence after escalation.
- If no instances of a category are found, return an empty array for that field.`;
}

/**
 * Pass 2: Synthesize all chunk analyses into overall scores and pattern flags.
 * Receives the combined Pass 1 results and produces the scored assessment.
 */
export function pass2Prompt(pass1Summary: string, crossPatterns: string, metricsContext: string): string {
  return `Synthesize these per-chunk analyses into a comprehensive relationship health assessment.

${metricsContext ? `PRE-COMPUTED METRICS:\n${metricsContext}\n\n` : ''}CHUNK ANALYSES:
${pass1Summary}

${crossPatterns ? `CROSS-CONVERSATION PATTERN HISTORY:\n${crossPatterns}\n\n` : ''}
Return JSON with:
{
  "scores": {
    "communication": "number from 0 to 100",
    "respect": "number from 0 to 100",
    "balance": "number from 0 to 100",
    "conflictResolution": "number from 0 to 100",
    "emotionalSafety": "number from 0 to 100"
  },
  "positiveToNegativeRatio": 0.0,
  "communicationBalance": {
    "messageRatio": "Person A: X%, Person B: Y%",
    "initiationRatio": "Person A: X%, Person B: Y%",
    "questionRatio": "Person A: X%, Person B: Y%"
  },
  "attachmentIndicators": [{"speaker": "...", "style": "secure|anxious|avoidant|disorganized", "markers": ["specific observed markers"]}],
  "nvcScore": 0,
  "conflictStyles": [{"speaker": "...", "style": "competing|collaborating|compromising|avoiding|accommodating", "description": "brief explanation"}],
  "demandWithdrawDynamic": null,
  "unhealthyFlags": [{"pattern": "...", "severity": "low|medium|high|severe", "evidence": ["quotes"]}],
  "positiveFlags": [{"pattern": "...", "strength": "emerging|moderate|strong", "evidence": ["quotes"]}],
  "patterns": [{"name": "...", "description": "...", "frequency": "..."}],
  "crisisDetected": false
}

Scoring guidelines:
- Use the 5:1 ratio as a key health indicator. Count distinct positive interactions (humor, affection, validation, interest, empathy) vs negative (criticism, contempt, defensiveness, stonewalling).
- Communication balance: use the pre-computed metrics for objective data. Extreme imbalance (>75/25) is a yellow flag.
- NVC score: high if speakers use observations (not judgments), express feelings (not accusations), state needs (not demands), make requests (not ultimatums).
- ALWAYS frame findings bilaterally. Not "Person A is controlling" but "A pattern of control-resistance dynamic exists between the speakers."
- crisisDetected = true ONLY for: threats of harm, severe coercive control patterns, DARVO + escalation, or explicit abuse cycles.`;
}

/**
 * Pass 3: Generate educational content, rewrites, cycle breakers, and safety paths.
 * Uses the Pass 2 assessment to create personalized guidance.
 */
export function pass3Prompt(pass2Result: string, crisisDetected: boolean): string {
  return `Generate constructive, growth-oriented feedback based on this relationship analysis.

ANALYSIS RESULTS:
${pass2Result}

Return JSON with:
{
  "strengthsSummary": "A warm, encouraging 2-3 sentence summary of what this relationship does WELL. Start here.",
  "suggestions": [{"category": "communication|boundaries|self_care|professional_help|safety", "suggestion": "specific actionable advice", "priority": "high|medium|low"}],
  "educationalNotes": [{"topic": "...", "content": "psychoeducational explanation", "resource": "book or resource name"}],
  "rewrites": [{"original": "exact problematic quote from the conversation", "improved": "how it could be rephrased", "explanation": "why the rewrite is better, referencing NVC or Gottman"}],
  "cycleBreakers": [{"cycle": "name of the detected cycle (e.g., demand-withdraw, criticism-defensiveness)", "strategy": "specific strategy to break this cycle"}],
  "culturalNotes": ["any relevant cultural context observations about the communication style"]${crisisDetected ? `,
  "safetyPath": {"message": "The patterns detected suggest this may not be a communication problem but a safety concern. No amount of better communication can fix a dynamic built on control.", "resources": ["988 Suicide & Crisis Lifeline: call/text 988", "National DV Hotline: 1-800-799-7233", "Crisis Text Line: text HOME to 741741"]}` : ''}
}

Rules:
- LEAD WITH STRENGTHS. The strengthsSummary must be genuinely positive and specific.
- For every unhealthy flag, provide at least one rewrite showing the exact problematic quote and a better alternative.
- Never say "just communicate better." Be specific: WHAT to say, WHEN to say it, HOW to frame it.
- Reference Gottman, NVC, or attachment theory in educational notes.
- If crisis detected: the safetyPath REPLACES communication improvement suggestions. Do NOT tell someone to "communicate better" with an abuser.
- Cultural notes should acknowledge that the analysis is based on Western psychology frameworks and may not fully apply to all cultural contexts.
- Cycle breakers should be specific to the detected patterns, not generic advice.`;
}

/** Mandatory disclaimer appended to every analysis response */
export const ANALYSIS_DISCLAIMER = `DISCLAIMER: This analysis is generated by AI for educational purposes only. It is NOT a substitute for professional counseling, therapy, or clinical assessment. Relationship dynamics are complex and cannot be fully captured by text analysis alone. If you are in immediate danger, please contact emergency services (911) or the National Domestic Violence Hotline (1-800-799-7233).`;

/** Crisis resources included when severe abuse patterns are detected */
export const CRISIS_RESOURCES = `IMMEDIATE RESOURCES:
• 988 Suicide & Crisis Lifeline: Call or text 988 (24/7)
• National Domestic Violence Hotline: 1-800-799-7233 (24/7)
• Crisis Text Line: Text HOME to 741741
• National Sexual Assault Hotline: 1-800-656-4673`;
