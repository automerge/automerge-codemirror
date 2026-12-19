#! /usr/bin/env bash
set -e
npm run format:check
npm run lint
npm run typecheck
npm run test:release
npx cypress run --component --browser firefox
