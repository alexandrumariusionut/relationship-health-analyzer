# Relationship Health Analyzer

<p align="center">
  <img src="screenshots/01-key-metrics.png" alt="Relationship Health Analyzer - Key Metrics" width="800">
</p>

**Relationship Health Analyzer** is an AI-powered application that analyzes chat conversations between partners to provide deep insights into relationship dynamics. It combines GPT-4 with 5 specialized NLP models to score relationship health, detect communication patterns, identify attachment styles, and provide research-backed suggestions for improvement.

This isn't a toy sentiment analyzer — it implements concepts from Gottman's research (emotional bids, the 5:1 ratio, repair attempts), attachment theory, the Thomas-Kilmann Conflict Mode Instrument, and Nonviolent Communication (NVC) frameworks.

---

## What It Does

Upload a conversation (WhatsApp export, text messages, any chat format) and get a comprehensive analysis covering:

### 📊 Key Metrics & Score Breakdown

Three headline metrics at a glance:
- **Overall Score** (0-100) — composite relationship health rating
- **5:1 Ratio** — positive-to-negative interaction ratio (Gottman's research shows ≥5:1 predicts relationship stability)
- **NVC Score** — alignment with Nonviolent Communication principles

Plus individual dimension scores: Communication, Respect, Balance, Conflict Resolution, and Emotional Safety.

<p align="center">
  <img src="screenshots/01-key-metrics.png" alt="Key Metrics and Score Breakdown" width="700">
</p>

### ✅ Positive Patterns

Identifies healthy communication behaviors with strength levels (Strong, Moderate, Emerging) — including humor, empathy, vulnerability, and affection. Shows actual quotes from the conversation as evidence.

<p align="center">
  <img src="screenshots/02-positive-patterns.png" alt="Positive Patterns Detection" width="500">
</p>

### ⚖️ Communication Balance

Visualizes how evenly communication is distributed: messages sent, conversation initiation, and questions asked — per person. Imbalances here often signal deeper dynamics.

<p align="center">
  <img src="screenshots/03-communication-balance.png" alt="Communication Balance" width="500">
</p>

### 💕 Emotional Bids & Repair Attempts

Based on Gottman Institute research:
- **Emotional Bids** — attempts to connect (turned toward, away, or against)
- **Repair Attempts** — efforts to de-escalate during conflict (total count, success rate, failures)

Research shows healthy couples turn toward each other's bids 86% of the time.

<p align="center">
  <img src="screenshots/04-emotional-bids-repair.png" alt="Emotional Bids and Repair Attempts" width="500">
</p>

### ⚔️ Conflict Styles & Attachment Indicators

- **Conflict Styles** — Thomas-Kilmann model (Avoiding, Competing, Collaborating, Accommodating, Compromising)
- **Attachment Indicators** — Anxious, Avoidant, Secure, or Disorganized tendencies with behavioral evidence

<p align="center">
  <img src="screenshots/05-conflict-attachment.png" alt="Conflict Styles and Attachment Indicators" width="500">
</p>

### 💡 Suggestions & Educational Notes

Actionable recommendations prioritized by urgency (high/medium/low), plus expandable educational content explaining the psychology behind detected patterns — with links to learn more.

<p align="center">
  <img src="screenshots/07-suggestions-expanded.png" alt="Suggestions and Educational Notes" width="500">
</p>

### 🧠 Deep Communication Analysis (NLP-Powered)

Powered by 5 specialized AI models analyzing sentiment, emotions, toxicity, linguistics, and themes:

- **Emotional Temperature** — per-person sentiment timeline with message-by-message charts
- **Emotion Profile** — breakdown of detected emotions (Neutral, Amusement, Curiosity, Love, etc.)
- **Toxicity Check** — max toxicity scores per person with flagged message counts
- **Conversation Dynamics** — Sentiment Alignment, Emotional Reciprocity, We-Language usage, Toxicity Balance
- **Communication Themes** — topic tags extracted from each person's messages
- **Language Patterns** — sentence length, question ratio, pronoun usage (I/you/we)

<p align="center">
  <img src="screenshots/08-deep-analysis.png" alt="Deep Communication Analysis" width="500">
</p>

<p align="center">
  <img src="screenshots/09-toxicity-dynamics.png" alt="Toxicity and Conversation Dynamics" width="500">
</p>

### 📈 Dashboard & Pattern History

Track relationship health over time:
- **Dashboard** — average score with trend line chart across all analyzed conversations
- **Pattern History** — recurring patterns with frequency and severity tracking (e.g., "criticism-defensiveness cycle: 4x, severity 2")

<p align="center">
  <img src="screenshots/10-dashboard.png" alt="Dashboard with Score Trend" width="400">
</p>

<p align="center">
  <img src="screenshots/11-pattern-history.png" alt="Pattern History" width="500">
</p>

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Frontend (SPA)                            │
│              Single-file HTML + Vanilla JS                    │
└──────────────────────────┬──────────────────────────────────┘
                           │ REST API
┌──────────────────────────▼──────────────────────────────────┐
│              Express 5 + TypeScript API                       │
│                                                              │
│  ┌─────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │  Auth   │  │  Encryption  │  │   3-Pass AI Pipeline    │ │
│  │  (JWT)  │  │  (AES-256)   │  │                        │ │
│  └─────────┘  └──────────────┘  │  Pass 1: Detection     │ │
│                                  │  Pass 2: Scoring       │ │
│  ┌─────────┐  ┌──────────────┐  │  Pass 3: Suggestions   │ │
│  │  Prisma │  │  PII Sanitize│  └───────────┬────────────┘ │
│  │  (ORM)  │  │  (pre-LLM)  │              │              │
│  └────┬────┘  └──────────────┘              │              │
│       │                                      │              │
└───────┼──────────────────────────────────────┼──────────────┘
        │                                      │
   ┌────▼────┐                    ┌────────────▼───────────┐
   │PostgreSQL│                    │    OpenAI GPT-4        │
   │(encrypted│                    │    (3-pass analysis)   │
   │ at rest) │                    └────────────────────────┘
   └──────────┘
        │                          ┌────────────────────────┐
        │                          │  Python NLP Service     │
        │                          │  (FastAPI)             │
        │                          │                        │
        │                          │  • VADER Sentiment     │
        │                          │  • GoEmotions          │
        │                          │  • Detoxify            │
        │                          │  • spaCy Linguistics   │
        │                          │  • Empath Themes       │
        │                          └────────────────────────┘
```

### The 3-Pass Analysis Pipeline

1. **Pass 1 — Detection**: Chunks the conversation and runs local NLP (sentiment, toxicity, emotions) + GPT analysis for tone, behaviors, and communication patterns per chunk
2. **Pass 2 — Scoring**: Synthesizes chunk results into overall scores, identifies attachment styles, conflict modes, emotional bids, and repair attempts
3. **Pass 3 — Suggestions**: Generates prioritized recommendations and educational content based on detected patterns

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **API** | Express 5 + TypeScript |
| **Database** | PostgreSQL + Prisma ORM |
| **NLP Service** | Python FastAPI |
| **AI Models** | GPT-4 (analysis), VADER (sentiment), GoEmotions (emotions), Detoxify (toxicity), spaCy (linguistics), Empath (themes) |
| **Auth** | JWT (HS256, 7-day expiry) |
| **Security** | AES-256 encryption at rest, PII sanitization before LLM calls, Helmet, CORS, rate limiting |
| **Frontend** | Single-file HTML/CSS/JS SPA |

---

## Security & Privacy

This app handles sensitive relationship data. Security is not an afterthought:

- **Encryption at rest** — All conversations are AES-256 encrypted before database storage
- **PII sanitization** — Personal information is stripped from text before sending to external AI models
- **Ownership scoping** — Users can only access their own data (enforced at query level)
- **Auto-delete** — Conversations can have a TTL for automatic deletion
- **Rate limiting** — Separate limits for upload and analysis endpoints
- **Anti-enumeration** — Same error message for wrong email/password

---

## API Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/health` | No | Health check |
| `POST` | `/auth/register` | No | Create account |
| `POST` | `/auth/login` | No | Get JWT token |
| `GET` | `/conversations` | Yes | List conversations |
| `POST` | `/conversations` | Yes | Upload conversation |
| `GET` | `/conversations/:id` | Yes | Get conversation (decrypted) |
| `DELETE` | `/conversations/:id` | Yes | Delete conversation + analyses |
| `POST` | `/conversations/:id/analyze` | Yes | Run 3-pass analysis |
| `GET` | `/dashboard` | Yes | Dashboard summary |

---

## Running Locally

### Prerequisites
- Node.js 20+
- PostgreSQL 15+
- Python 3.11+
- OpenAI API key

### Setup

```bash
# Clone and install
git clone https://github.com/alexandrumariusionut/relationship-health-analyzer.git
cd relationship-health-analyzer

# Configure environment
cp .env.example .env
# Edit .env with your DATABASE_URL, JWT_SECRET, ENCRYPTION_KEY, OPENAI_API_KEY

# Database
createdb relationship_health
npx prisma migrate dev

# Start API
npm run dev  # → http://localhost:3001

# Start NLP service
cd nlp-service
source venv/bin/activate
pip install -r requirements.txt
python -m spacy download en_core_web_sm
uvicorn app:app --reload  # → http://localhost:8000

# Frontend
cd frontend
python3 -m http.server 3000  # → http://localhost:3000
```

---

## Research Foundations

The analysis is grounded in established relationship psychology:

- **Gottman Institute** — 5:1 ratio, emotional bids (turning toward/away/against), repair attempts, Four Horsemen
- **Attachment Theory** (Bowlby/Ainsworth) — Anxious, Avoidant, Secure, Disorganized styles
- **Thomas-Kilmann Conflict Mode Instrument** — Avoiding, Competing, Collaborating, Accommodating, Compromising
- **Nonviolent Communication** (Rosenberg) — Observations, Feelings, Needs, Requests framework
- **Demand-Withdraw Pattern** (Christensen & Heavey) — One partner pushes while the other withdraws

---

## License

Built as a personal project to explore AI-powered relationship insights.
