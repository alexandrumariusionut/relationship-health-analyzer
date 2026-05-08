#!/bin/bash
set -e
cd "$(dirname "$0")"

if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
    source venv/bin/activate
    echo "Installing dependencies (this may take a few minutes)..."
    pip install --upgrade pip
    pip install -r requirements.txt
    python -m spacy download en_core_web_sm
    echo "Setup complete!"
else
    source venv/bin/activate
fi

echo "Starting NLP service on port 5000..."
echo "Models will be loaded on first request (may take 30-60s)..."
uvicorn app:app --host 0.0.0.0 --port 5000
