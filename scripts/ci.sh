#! /usr/bin/env bash
set -e
npm run prettier
npm run lint
npm run typecheck
npx cypress run --component --browser firefox
