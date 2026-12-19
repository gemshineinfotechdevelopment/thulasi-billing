# Thulasi Billing - Complete VPS Deployment Guide (Ubuntu)

Complete step-by-step guide to deploy **Thulasi Billing** (React Vite Frontend + Express Node.js Backend on **Port 5037** + **Local MongoDB Server** + Nginx + PM2 + SSL) on **`thulasibilling.gemshine.tech`**.

---

## Architecture Overview

```
                          Internet (HTTPS)
                                 │
                                 ▼
       [ Nginx Reverse Proxy (Port 80 / 443 HTTPS SSL) ]
                Host: thulasibilling.gemshine.tech
                                 │
                ┌────────────────┴────────────────┐
                │                                 │
     Frontend (/ & /assets/*)            Backend API (/api/*)
                │                                 │
                ▼                                 ▼
  Static React SPA Files            Express API Server (Port 5037 via PM2)
  (/var/www/thulasi-billing/dist)                 │
                                                  ▼
                                        Local MongoDB Server
                                  (127.0.0.1:27017/thulasi_crackers)
```

---

## Step 1: Configure DNS Record

In your domain DNS settings (for `gemshine.tech`), add an **A Record**:
- **Type**: `A`
- **Host / Name**: `thulasibilling`
- **Value / IP**: `YOUR_VPS_IP_ADDRESS`
- **TTL**: `Auto` or `300`

Verify propagation:
```bash
nslookup thulasibilling.gemshine.tech
```

---

## Step 2: Connect to VPS & Install Node.js, Nginx, PM2

```bash
ssh root@YOUR_VPS_IP
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl wget gnupg ufw nginx

# Install Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v

# Install PM2 globally
sudo npm install -g pm2
```

---

## Step 3: Install & Start Local MongoDB Server

### 1. Import MongoDB 7.0 GPG Key:
```bash
curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | \
  sudo gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg \
  --dearmor --yes
```

### 2. Add Repository (choose matching Ubuntu codename):
```bash
# Ubuntu 24.04 (Noble):
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/7.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list

# (For Ubuntu 22.04 Jammy, replace 'noble' with 'jammy')
```

### 3. Install & Start `mongod`:
```bash
sudo apt update
sudo apt install -y mongodb-org
sudo systemctl daemon-reload
sudo systemctl start mongod
sudo systemctl enable mongod
sudo systemctl status mongod
```

### 4. Create MongoDB Database (`thulasi_crackers`):
```bash
mongosh
```
Inside `mongosh`:
```javascript
use thulasi_crackers
db.createCollection("settings")
show dbs
exit
```

*(Optional) If you want a MongoDB replica set (recommended for multi-document ACID transactions in Customer Ledger), or if you run standalone MongoDB, the backend automatically supports both.*

---

## Step 4: Configure Firewall (UFW)

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```
*(Port `5037` and MongoDB `27017` stay private on `127.0.0.1` behind Nginx).*

---

## Step 5: Clone Project to `/var/www/thulasi-billing`

```bash
sudo mkdir -p /var/www/thulasi-billing
sudo chown -R $USER:$USER /var/www/thulasi-billing
cd /var/www/thulasi-billing
git clone https://github.com/gemshineinfotechdevelopment/thulasi-billing.git .
```

---

## Step 6: Configure `.env` Files

### 1. Frontend `.env` (`/var/www/thulasi-billing/.env`):
```bash
nano /var/www/thulasi-billing/.env
```
```env
VITE_API_URL=/api
VITE_BACKEND_TARGET=http://127.0.0.1:5037
```

### 2. Backend `server/.env` (`/var/www/thulasi-billing/server/.env`):
```bash
nano /var/www/thulasi-billing/server/.env
```
```env
PORT=5037
NODE_ENV=production
MONGODB_URI=mongodb://127.0.0.1:27017/thulasi_crackers
CORS_ORIGIN=https://thulasibilling.gemshine.tech,http://thulasibilling.gemshine.tech
JWT_SECRET=CHANGE_THIS_TO_A_LONG_RANDOM_SECRET
ADMIN_USERNAME=admin
ADMIN_PASSWORD=password123
```

---

## Step 7: Install Dependencies, Build & Initialize Database

```bash
cd /var/www/thulasi-billing
npm install
npm --prefix server install
npm run build:all
npm --prefix server run init:db
```

This builds `dist/` (frontend) + `server/dist/` (backend) and creates all MongoDB collections & indexes (`admins`, `customers`, `wholesale_customers`, `customer_transactions`, `customer_payments`, `products`, `pricemaps`, `particulars`, `accountledgers`, `transactions`, `despatches`, `settings`, etc.) plus the default admin account.

---

## Step 8: Start Backend with PM2 on Port 5037

```bash
cd /var/www/thulasi-billing
pm2 start ecosystem.config.cjs --env production
pm2 save
pm2 startup
```
*(If `pm2 startup` prints a `sudo env PATH=...` command, copy & run it so PM2 auto-starts on server reboot).*

Verify PM2 & backend health:
```bash
pm2 status
pm2 logs thulasi-billing-api --lines 25
curl http://127.0.0.1:5037/api/health
```

---

## Step 9: Configure Nginx Reverse Proxy

```bash
sudo cp /var/www/thulasi-billing/nginx/thulasibilling.gemshine.tech.conf /etc/nginx/sites-available/thulasibilling.gemshine.tech
sudo ln -sf /etc/nginx/sites-available/thulasibilling.gemshine.tech /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## Step 10: Enable HTTPS SSL with Certbot

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d thulasibilling.gemshine.tech
```

Verify auto-renewal:
```bash
sudo systemctl status certbot.timer
```

---

## Step 11: Verify Deployment & Future Updates

1. Open `https://thulasibilling.gemshine.tech`
2. Verify API health: `https://thulasibilling.gemshine.tech/api/health`
3. Future updates:
```bash
cd /var/www/thulasi-billing
bash deploy.sh
```
