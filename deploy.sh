#!/usr/bin/env bash
# ==============================================================================
# Thulasi Billing VPS Deployment / Update Script
# Subdomain: thulasibilling.gemshine.tech
# Backend Port: 5037
# Usage on VPS: bash deploy.sh
# ==============================================================================

set -e

echo "🚀 [1/5] Pulling latest changes from Git..."
git pull origin main

echo "📦 [2/5] Installing root & frontend dependencies..."
npm install

echo "📦 [3/5] Installing backend dependencies..."
npm --prefix server install

echo "🔨 [4/5] Building frontend & backend (TypeScript)..."
npm run build:all

echo "🔄 [5/5] Reloading PM2 backend service (Port 5037: thulasi-billing-api)..."
pm2 reload ecosystem.config.cjs --update-env || pm2 start ecosystem.config.cjs
pm2 save

echo "=========================================================="
echo "✅ Thulasi Billing deployed successfully on Port 5037!"
echo "🌐 URL: https://thulasibilling.gemshine.tech"
echo "=========================================================="
