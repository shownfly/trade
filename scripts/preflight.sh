#!/bin/sh
set -eu

if [ ! -f ".env" ]; then
  echo "Missing .env. Copy .env.example to .env and fill the production values first."
  exit 1
fi

npm run check
npm run doctor
