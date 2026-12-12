# 🏋️ GYMFLOW
### THE COMPLETE GYM OPERATIONS PLATFORM

<p align="center">
  <img src="https://img.shields.io/badge/GYMFLOW-GYM%20MANAGEMENT-FF6B35?style=for-the-badge&labelColor=171717" />
  <img src="https://img.shields.io/badge/SAAS-MULTI--TENANT-252525?style=for-the-badge&labelColor=171717" />
  <img src="https://img.shields.io/badge/STATUS-LIVE-16A34A?style=for-the-badge&labelColor=171717" />
</p>

<p align="center">
  <b>Run Your Gym. Not Your Paperwork.</b>
  <br/>
  A powerful, multi-tenant gym management and billing platform built to simplify memberships, payments, staff operations, payroll, and business management.
</p>

<p align="center">
  <a href="https://gym-f-low.vercel.app"><b>🚀 LIVE DEMO</b></a>
  &nbsp; • &nbsp;
  <a href="https://gymflow-15kv.onrender.com/docs"><b>📖 API DOCUMENTATION</b></a>
  &nbsp; • &nbsp;
  <a href="https://github.com/Shubham46-glitch"><b>💻 GITHUB</b></a>
</p>

---

## ⚡ THE PROBLEM WE SOLVE

Traditional gym management often means notebooks, Excel sheets, manual calculations, missed renewal dates, and scattered staff records.

**GymFlow brings everything into one intelligent workspace.**

| Traditional Gym Management | With GymFlow |
|:---|:---|
| Manual member records | Centralized member directory |
| Manual expiry tracking | Automated expiry monitoring |
| Difficult payment calculations | Full & partial payment tracking |
| Scattered payment records | Centralized financial ledger |
| Manual staff coordination | Task & workforce management |
| Manual salary calculations | Salary & payout tracking |
| Forgotten reminders | Scheduled email notifications |
| No operational insights | Analytics & business reports |

---

## 🌐 LIVE APPLICATION

<p align="center">
  <a href="https://gym-f-low.vercel.app">
    <img src="https://img.shields.io/badge/OPEN_GYMFLOW-FF6B35?style=for-the-badge&logo=vercel&logoColor=white" />
  </a>
</p>

| Service | Live URL |
|:---|:---|
| 🖥️ Frontend | [gym-f-low.vercel.app](https://gym-f-low.vercel.app) |
| ⚙️ Backend API | [gymflow-15kv.onrender.com](https://gymflow-15kv.onrender.com) |
| 📚 Swagger Documentation | [Explore API](https://gymflow-15kv.onrender.com/docs) |
| 💚 Health Check | [API Status](https://gymflow-15kv.onrender.com/api/v1/health) |

---

# 🔥 CORE FEATURES

## 01 — 📊 Executive Dashboard
**Your entire gym at a glance.**

- Active members and memberships.
- Upcoming membership expiries.
- Total collections and outstanding payments.
- Revenue analytics and monthly trends.
- Priority-based operational alerts.
- Role-aware dashboard access.

## 02 — 👥 Member Management
**Every member. Every detail. One place.**

- Unique GymFlow Member IDs.
- Member profile and photograph management.
- Personal details and emergency contacts.
- Walk-in member enrollment.
- Membership and payment history.
- Outstanding balance tracking.
- Downloadable PDF payment receipts.

## 03 — 💳 Smart Payment & Billing
**Complete financial visibility. Zero confusion.**

- Full and partial payment collection.
- UPI, Cash, Card and Bank Transfer.
- Automatic outstanding balance calculation.
- PAID / PARTIALLY_PAID / PENDING / OVERDUE statuses.
- Date-based payment filters.
- PDF receipts and billing documents.
- Owner-only payment reversal.
- Immutable financial transaction records.

## 04 — 🎫 Membership Management
**Never miss a renewal again.**

- Monthly, Quarterly, Half-Yearly and Annual plans.
- Custom membership durations.
- Plan benefits and facility checklists.
- Membership assignment and renewals.
- Complete renewal history.
- Freeze and unfreeze memberships.
- Automatic expiry tracking.
- Expiring Tomorrow and Expiring Soon filters.

## 05 — 🧑‍💼 Staff & Workforce Management
**Manage your team, not just your members.**

| Module | What It Does |
|:---|:---|
| Staff Directory | Invite, edit, activate and manage employees |
| Task Management | Assign tasks, priorities and deadlines |
| Salary Management | Monthly/hourly salaries, bonuses and deductions |
| Performance Analytics | Track staff productivity and operational metrics |
| Activity Logs | Maintain an auditable activity history |
| Permissions Matrix | Control granular staff access |

Additional capabilities include partial salary payouts, downloadable salary slips, task progress updates, and completion notes.

## 06 — 📧 Automated Email System
**The right notification at the right time.**

- Membership expiry reminders.
- Enrollment confirmation emails.
- PDF enrollment bills.
- Custom fee reminders.
- Festival and occasion broadcasts.
- Individual and bulk member targeting.
- Email delivery history.
- Scheduled jobs and retry handling.

## 07 — 📈 Reports & Business Insights
**Understand how your gym is performing.**

- Financial breakdowns.
- Collection trends.
- Outstanding payment analysis.
- Membership insights.
- Staff performance metrics.
- Custom date-based reports.

## 08 — ⚙️ Gym Workspace Settings
- Gym profile configuration.
- Reminder preferences.
- Owner-controlled settings.
- Independent gym workspace configuration.

---

# 🛡️ BUILT WITH SECURITY AT ITS CORE

GymFlow isn't just a dashboard. It is designed around strict data isolation, permissions, and financial integrity.

### 🏢 Multi-Tenant Architecture
Each gym operates within its own isolated workspace.

- Every operational record is scoped using `gymId`.
- Independent gym workspaces.
- No cross-gym data access.
- Gym-scoped database repositories.

### 🔐 Role-Based Access Control
- Separate Owner and Authorized Staff accounts.
- Backend-enforced authorization.
- 15 granular permission keys.
- Owner-controlled staff access.
- Invite-only staff registration.

### 💰 Financial Integrity
- Integer-based paise storage.
- Immutable transaction history.
- Owner-only payment reversals.
- Mandatory reversal reasons.
- Audit trails for financial operations.
- Duplicate payment protection through idempotency keys.

### 🔑 Authentication Security
- bcrypt password hashing.
- JWT access and refresh tokens.
- HttpOnly authentication cookies.
- Token version-based revocation.
- Single-use expiring email OTPs.

---

# 🧰 TECHNOLOGY STACK

<p align="center">
  <img src="https://skillicons.dev/icons?i=react,typescript,vite,tailwind,python,fastapi,mongodb,git,github" />
</p>

| Layer | Technology |
|:---|:---|
| Frontend | React 19, TypeScript |
| Build Tool | Vite 8 |
| Styling | Tailwind CSS v4 |
| Routing | React Router 7 |
| Data Visualization | Recharts 3 |
| Icons | Lucide React |
| Backend | Python, FastAPI |
| Database | MongoDB Atlas |
| Database Driver | PyMongo |
| Validation | Pydantic v2 |
| Authentication | PyJWT, bcrypt |
| PDF Generation | ReportLab |
| Email | SMTP, smtplib, MIME HTML |
| Background Jobs | APScheduler |
| Deployment | Vercel & Render |

---

# 🏗️ SYSTEM ARCHITECTURE

```text
                 ┌─────────────────────────┐
                 │       GYMFLOW WEB       │
                 │    React + TypeScript   │
                 └────────────┬────────────┘
                              │
                         REST API
                              │
                 ┌────────────▼────────────┐
                 │      FASTAPI SERVER     │
                 │                         │
                 │  Authentication & RBAC  │
                 │  Business Logic         │
                 │  Gym-Scoped Operations  │
                 └────────────┬────────────┘
                              │
                  ┌───────────▼───────────┐
                  │      MONGODB ATLAS    │
                  │                       │
                  │  Users & Gyms         │
                  │  Members & Plans      │
                  │  Payments & Ledger    │
                  │  Staff & Payroll      │
                  │  Tasks & Audit Logs   │
                  └───────────────────────┘
                              │
                 ┌────────────▼────────────┐
                 │   BACKGROUND SERVICES  │
                 │                         │
                 │  APScheduler            │
                 │  SMTP Email             │
                 │  ReportLab PDFs         │
                 └─────────────────────────┘
```

---

# 📂 PROJECT STRUCTURE

```text
GymFlow/
│
├── backend/
│   ├── app/
│   │   ├── core/           # Settings & security
│   │   ├── db/             # MongoDB connection & indexes
│   │   ├── deps/           # Authentication & RBAC
│   │   ├── jobs/           # Background schedulers
│   │   ├── repositories/   # Gym-scoped data access
│   │   ├── routers/        # REST API endpoints
│   │   ├── schemas/        # Pydantic models
│   │   └── services/       # Business logic & integrations
│   │
│   ├── scripts/
│   ├── tests/
│   ├── render.yaml
│   ├── requirements.txt
│   └── .env.example
│
├── frontend/
│   ├── public/
│   │   └── images/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── types/
│   │   └── utils/
│   │
│   ├── vercel.json
│   ├── package.json
│   └── .env.example
│
├── package.json
└── README.md
```

---

# 🔌 REST API MODULES

**API Base Path:** `/api/v1`

| Module | Base Endpoint | Operations |
|:---|:---|:---|
| Health | `/health` | Service & database status |
| Authentication | `/auth` | Register, login, refresh, logout |
| Members | `/members` | Create, update, search, payment history |
| Plans | `/plans` | Create, manage, activate, archive |
| Memberships | `/memberships` | Assign, renew, freeze, unfreeze |
| Payments | `/payments` | Collect, stats, receipts, reversals |
| Staff | `/staff` | Staff, tasks, salary, permissions |
| Notifications | `/notifications` | Enrollment, reminders, broadcasts |

📖 **Interactive API Documentation:** [Swagger UI](https://gymflow-15kv.onrender.com/docs)

---

# 🚀 RUN LOCALLY

### Prerequisites

- Python 3.11+
- Node.js 20+
- npm
- MongoDB Atlas account

### 1. Clone Repository

```bash
git clone https://github.com/Shubham46-glitch/GymFlow.git

cd GymFlow
```

### 2. Configure Backend

```bash
cd backend

python -m venv .venv

# Windows
.venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt
```

Create `backend/.env`:

```env
APP_NAME=GymFlow API
ENVIRONMENT=development
PORT=8000

CORS_ORIGINS=["http://localhost:5173"]

MONGODB_URI=your_mongodb_connection_string
MONGODB_DB_NAME=gymflow

JWT_ACCESS_SECRET=your_access_secret
JWT_REFRESH_SECRET=your_refresh_secret

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASSWORD=your_gmail_app_password

EMAIL_FROM=GymFlow <your_email@gmail.com>
EMAIL_ENABLED=true
```

Start the backend:

```bash
uvicorn app.main:app --reload --port 8000
```

### 3. Configure Frontend

Open another terminal:

```bash
cd frontend

npm install
```

Create `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:8000
```

Start the frontend:

```bash
npm run dev
```

**Application:** `http://localhost:5173`

**API:** `http://localhost:8000`

### 4. Verify Build & Tests

Backend:

```bash
cd backend
pytest
```

Frontend:

```bash
cd frontend
npm run build
```

---

# ☁️ DEPLOYMENT

| Component | Hosting |
|:---|:---|
| Frontend | Vercel |
| Backend | Render |
| Database | MongoDB Atlas |

### Render Backend Configuration

```text
Root Directory: backend

Build Command:
pip install -r requirements.txt

Start Command:
uvicorn app.main:app --host 0.0.0.0 --port $PORT

Health Check:
/api/v1/health
```

### Vercel Frontend Configuration

```text
Root Directory: frontend

Build Command:
npm run build

Output Directory:
dist
```

Set the production environment variable:

```env
VITE_API_BASE_URL=https://gymflow-15kv.onrender.com
```

Configure the production CORS origins, database connection, JWT secrets, and SMTP credentials in Render.

---

# 🎯 DESIGN PHILOSOPHY

GymFlow follows four important principles:

| Principle | Description |
|:---|:---|
| Simplicity | Make everyday gym operations easier |
| Security | Keep gym workspaces and data isolated |
| Transparency | Maintain clear payment and salary records |
| Automation | Reduce repetitive manual work |

**Important Scope Decisions**

- GymFlow is exclusively an Owner and Authorized Staff portal.
- Gym members do not have login accounts.
- No attendance, QR scanning, or biometric tracking module.
- Membership and payment statuses operate independently.

---

# 🔮 FUTURE ROADMAP

Potential future improvements:

- Advanced revenue forecasting.
- Multi-branch gym operations.
- Enhanced business intelligence.
- More notification integrations.
- SaaS subscription and billing for gym owners.

---

# 👨‍💻 BUILT BY

<p align="center">
  <b>SHUBHAM BAIKAR</b>
  <br/>
  B.Tech — Information Technology
  <br/><br/>
  <a href="https://github.com/Shubham46-glitch">
    <img src="https://img.shields.io/badge/GitHub-Shubham46--glitch-181717?style=for-the-badge&logo=github" />
  </a>
</p>

---

<p align="center">
  <img src="https://img.shields.io/badge/POWERED_BY-REACT_%7C_FASTAPI_%7C_MONGODB-FF6B35?style=for-the-badge" />
  <br/><br/>
  <b>GYMFLOW</b>
  <br/>
  <i>Less Paperwork. More Progress. Better Gym Management.</i>
  <br/><br/>
  ⭐ If you find GymFlow interesting, consider giving this project a star!
</p>
