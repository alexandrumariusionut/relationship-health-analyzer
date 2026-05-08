"""NLP microservice for relationship health analysis."""

import os
import ssl
import certifi
os.environ["SSL_CERT_FILE"] = certifi.where()
os.environ["REQUESTS_CA_BUNDLE"] = certifi.where()
ssl._create_default_https_context = ssl._create_unverified_context

import math
from collections import defaultdict
from contextlib import asynccontextmanager

from fastapi import FastAPI
from pydantic import BaseModel

# --- Globals for loaded models ---
vader_analyzer = None
go_emotions_pipe = None
detoxify_model = None
spacy_nlp = None
empath_lexicon = None
xlm_pipe = None

MAX_TRANSFORMER_CHARS = 512


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load all models at startup."""
    global vader_analyzer, go_emotions_pipe, detoxify_model, spacy_nlp, empath_lexicon, xlm_pipe

    print("[NLP] Loading models...")

    from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
    vader_analyzer = SentimentIntensityAnalyzer()
    print("[NLP] VADER loaded")

    from transformers import pipeline as hf_pipeline
    go_emotions_pipe = hf_pipeline(
        "text-classification",
        model="SamLowe/roberta-base-go_emotions",
        top_k=5,
        device=-1,
    )
    print("[NLP] GoEmotions loaded")

    from detoxify import Detoxify
    detoxify_model = Detoxify("original")
    print("[NLP] Detoxify loaded")

    import spacy
    spacy_nlp = spacy.load("en_core_web_sm")
    print("[NLP] spaCy loaded")

    from empath import Empath
    empath_lexicon = Empath()
    print("[NLP] Empath loaded")

    # XLM-RoBERTa: skip if tokenizer incompatible (known issue with transformers 5.x + tiktoken)
    try:
        xlm_pipe = hf_pipeline(
            "sentiment-analysis",
            model="cardiffnlp/twitter-xlm-roberta-base-sentiment",
            device=-1,
        )
        print("[NLP] XLM-RoBERTa loaded")
    except Exception as e:
        print(f"[NLP] XLM-RoBERTa skipped (will use VADER for multilingual): {e}")
        xlm_pipe = None

    print("[NLP] All models ready!")
    yield


app = FastAPI(lifespan=lifespan)


# --- Request/Response models ---
class MessageIn(BaseModel):
    speaker: str
    text: str
    timestamp: str | None = None


class AnalyzeRequest(BaseModel):
    messages: list[MessageIn]


# --- Helpers ---

def safe_vader(text: str) -> dict:
    try:
        scores = vader_analyzer.polarity_scores(text)
        return {k: scores[k] for k in ("neg", "neu", "pos", "compound")}
    except Exception:
        return {"neg": 0, "neu": 1, "pos": 0, "compound": 0}


def safe_empath(text: str) -> list[dict]:
    try:
        result = empath_lexicon.analyze(text, normalize=True)
        if not result:
            return []
        top = sorted(
            ((k, v) for k, v in result.items() if v and v > 0),
            key=lambda x: x[1],
            reverse=True,
        )[:5]
        return [{"category": k, "score": round(v, 4)} for k, v in top]
    except Exception:
        return []


def safe_linguistic(doc) -> dict:
    try:
        pronouns = {"I": 0, "you": 0, "we": 0}
        for token in doc:
            low = token.lower_
            if low in ("i", "me", "my", "mine", "myself"):
                pronouns["I"] += 1
            elif low in ("you", "your", "yours", "yourself", "yourselves"):
                pronouns["you"] += 1
            elif low in ("we", "us", "our", "ours", "ourselves"):
                pronouns["we"] += 1

        sents = list(doc.sents)
        sent_count = len(sents)
        avg_len = round(sum(len(s) for s in sents) / max(sent_count, 1), 1)
        is_question = doc.text.strip().endswith("?")

        return {
            "pronoun_counts": pronouns,
            "is_question": is_question,
            "sentence_count": sent_count,
            "avg_sentence_length": avg_len,
        }
    except Exception:
        return {
            "pronoun_counts": {"I": 0, "you": 0, "we": 0},
            "is_question": False,
            "sentence_count": 0,
            "avg_sentence_length": 0,
        }


def cosine_sim(a: dict, b: dict) -> float:
    """Cosine similarity between two dicts treated as sparse vectors."""
    keys = set(a) | set(b)
    dot = sum(a.get(k, 0) * b.get(k, 0) for k in keys)
    mag_a = math.sqrt(sum(v ** 2 for v in a.values())) or 1
    mag_b = math.sqrt(sum(v ** 2 for v in b.values())) or 1
    return round(dot / (mag_a * mag_b), 4)


# --- Endpoints ---

@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    messages = req.messages
    texts = [m.text for m in messages]
    truncated = [t[:MAX_TRANSFORMER_CHARS] for t in texts]

    # --- Batch processing ---
    # VADER + Empath: loop (fast enough)
    vader_results = [safe_vader(t) for t in texts]
    empath_results = [safe_empath(t) for t in texts]

    # GoEmotions: batch
    try:
        emo_results = go_emotions_pipe(truncated, batch_size=8)
    except Exception:
        emo_results = [[] for _ in texts]

    # Detoxify: batch
    try:
        tox_raw = detoxify_model.predict(truncated)
        tox_keys = ["toxicity", "severe_toxicity", "insult", "threat", "identity_attack"]
    except Exception:
        tox_raw = {k: [0] * len(texts) for k in ["toxicity", "severe_toxicity", "insult", "threat", "identity_attack"]}
        tox_keys = list(tox_raw.keys())

    # spaCy: batch
    try:
        docs = list(spacy_nlp.pipe(texts))
    except Exception:
        docs = [None] * len(texts)

    # XLM-RoBERTa: batch
    try:
        xlm_results = xlm_pipe(truncated, batch_size=8)
    except Exception:
        xlm_results = [{"label": "neutral", "score": 0}] * len(texts)

    # --- Build per-message features ---
    per_message = []
    for i, msg in enumerate(messages):
        # Toxicity for this message
        tox = {}
        for k in tox_keys:
            try:
                tox[k] = round(float(tox_raw[k][i]), 4)
            except Exception:
                tox[k] = 0

        # Emotions
        try:
            emos = [{"label": e["label"], "score": round(float(e["score"]), 4)} for e in emo_results[i]]
        except Exception:
            emos = []

        # Linguistic
        ling = safe_linguistic(docs[i]) if docs[i] is not None else safe_linguistic.__wrapped__ if False else {
            "pronoun_counts": {"I": 0, "you": 0, "we": 0},
            "is_question": False,
            "sentence_count": 0,
            "avg_sentence_length": 0,
        }
        if docs[i] is not None:
            ling = safe_linguistic(docs[i])

        # XLM
        try:
            xlm = {"label": xlm_results[i]["label"], "score": round(float(xlm_results[i]["score"]), 4)}
        except Exception:
            xlm = {"label": "neutral", "score": 0}

        per_message.append({
            "index": i,
            "speaker": msg.speaker,
            "vader": vader_results[i],
            "emotions": emos,
            "toxicity": tox,
            "linguistic": ling,
            "empath_top": empath_results[i],
            "xlm_sentiment": xlm,
        })

    # --- Per-speaker aggregation ---
    speaker_data = defaultdict(lambda: {
        "compounds": [],
        "emotions": defaultdict(list),
        "toxicities": [],
        "sent_lengths": [],
        "questions": 0,
        "msg_count": 0,
        "pronouns": {"I": 0, "you": 0, "we": 0},
        "empath": defaultdict(list),
        "xlm_labels": [],
    })

    for pm in per_message:
        s = pm["speaker"]
        d = speaker_data[s]
        d["msg_count"] += 1
        d["compounds"].append(pm["vader"]["compound"])
        for e in pm["emotions"]:
            d["emotions"][e["label"]].append(e["score"])
        d["toxicities"].append(pm["toxicity"].get("toxicity", 0))
        ling = pm["linguistic"]
        d["sent_lengths"].append(ling["avg_sentence_length"])
        if ling["is_question"]:
            d["questions"] += 1
        for k in ("I", "you", "we"):
            d["pronouns"][k] += ling["pronoun_counts"].get(k, 0)
        for emp in pm["empath_top"]:
            d["empath"][emp["category"]].append(emp["score"])
        d["xlm_labels"].append(pm["xlm_sentiment"]["label"])

    per_speaker = {}
    for speaker, d in speaker_data.items():
        mc = d["msg_count"]
        avg_compound = round(sum(d["compounds"]) / max(mc, 1), 4)

        # Dominant emotions: top 3 by average score
        emo_avgs = {k: sum(v) / len(v) for k, v in d["emotions"].items() if v}
        dom_emos = sorted(emo_avgs.items(), key=lambda x: x[1], reverse=True)[:3]

        # Pronoun ratios
        total_pron = sum(d["pronouns"].values()) or 1
        pron_ratios = {k: round(v / total_pron, 4) for k, v in d["pronouns"].items()}

        # Top empath categories
        emp_avgs = {k: sum(v) / len(v) for k, v in d["empath"].items() if v}
        top_emp = sorted(emp_avgs.items(), key=lambda x: x[1], reverse=True)[:5]

        # XLM sentiment distribution
        xlm_dist = {"positive": 0, "negative": 0, "neutral": 0}
        for lbl in d["xlm_labels"]:
            xlm_dist[lbl] = xlm_dist.get(lbl, 0) + 1
        xlm_dist = {k: round(v / max(mc, 1), 4) for k, v in xlm_dist.items()}

        per_speaker[speaker] = {
            "message_count": mc,
            "avg_vader_compound": avg_compound,
            "sentiment_arc": [round(c, 4) for c in d["compounds"]],
            "dominant_emotions": [{"label": k, "avg": round(v, 4)} for k, v in dom_emos],
            "max_toxicity": round(max(d["toxicities"]) if d["toxicities"] else 0, 4),
            "toxic_message_count": sum(1 for t in d["toxicities"] if t > 0.5),
            "avg_sentence_length": round(sum(d["sent_lengths"]) / max(mc, 1), 1),
            "question_ratio": round(d["questions"] / max(mc, 1), 4),
            "pronoun_ratios": pron_ratios,
            "top_empath": [{"category": k, "avg": round(v, 4)} for k, v in top_emp],
            "xlm_sentiment_distribution": xlm_dist,
        }

    # --- Conversation-level stats ---
    speakers = list(per_speaker.keys())
    if len(speakers) >= 2:
        s1, s2 = speakers[0], speakers[1]
        sent_div = round(abs(per_speaker[s1]["avg_vader_compound"] - per_speaker[s2]["avg_vader_compound"]), 4)

        avg_tox_1 = sum(speaker_data[s1]["toxicities"]) / max(len(speaker_data[s1]["toxicities"]), 1)
        avg_tox_2 = sum(speaker_data[s2]["toxicities"]) / max(len(speaker_data[s2]["toxicities"]), 1)
        tox_asym = round(abs(avg_tox_1 - avg_tox_2), 4)

        # Emotional reciprocity: cosine similarity of emotion distributions
        emo1 = {k: sum(v) / len(v) for k, v in speaker_data[s1]["emotions"].items() if v}
        emo2 = {k: sum(v) / len(v) for k, v in speaker_data[s2]["emotions"].items() if v}
        recip = cosine_sim(emo1, emo2)

        # We-language ratio
        total_all_pron = sum(
            sum(speaker_data[s]["pronouns"].values()) for s in speakers
        ) or 1
        total_we = sum(speaker_data[s]["pronouns"]["we"] for s in speakers)
        we_ratio = round(total_we / total_all_pron, 4)
    else:
        sent_div = 0
        tox_asym = 0
        recip = 0
        we_ratio = 0

    conversation_level = {
        "sentiment_divergence": sent_div,
        "toxicity_asymmetry": tox_asym,
        "emotional_reciprocity": recip,
        "we_language_ratio": we_ratio,
    }

    return {
        "per_message": per_message,
        "per_speaker": per_speaker,
        "conversation_level": conversation_level,
    }
