#!/bin/bash
# Double-click this file in Finder to start SocialBrain and open the map in your browser.
# Close the Terminal window (or press Ctrl+C in it) to stop the app.
cd "$(dirname "$0")" || exit 1

if [ ! -d .venv ]; then
  echo "First time only: setting up SocialBrain (this takes a minute)..."
  python3 -m venv .venv || { echo "Python 3 is needed. Install it from python.org, then try again."; read -r -p "Press Enter to close."; exit 1; }
  . .venv/bin/activate
  pip install -q -e ".[dev]" || { echo "Setup failed. Copy the messages above and send them to Claude."; read -r -p "Press Enter to close."; exit 1; }
else
  . .venv/bin/activate
fi

# Open the map once the server has started.
( for _ in $(seq 1 60); do
    curl -s -o /dev/null http://127.0.0.1:8000/ && { open http://127.0.0.1:8000; break; }
    sleep 1
  done ) &

socialbrain demo
read -r -p "SocialBrain stopped. Press Enter to close."
