# 🏋️ GymFlow — Gym Management & Operations SaaS

<p align="center">
  <strong>One Platform. Complete Gym Management.</strong>
  <br />
  Manage memberships, payments, staff, payroll, and gym operations — all from one centralized dashboard.
</p>

<p align="center">
  <a href="https://gym-f-low.vercel.app">🌐 Live Application</a> •
  <a href="https://gymflow-15kv.onrender.com/docs">📚 API Documentation</a> •
  <a href="https://gymflow-15kv.onrender.com/api/v1/health">💚 Backend Health</a>
</p>

<p align="center">
  ![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
  ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
  ![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)
  ![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
  ![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
  ![Deployment](https://img.shields.io/badge/Deployment-Vercel%20%7C%20Render-black)
</p>

---

## 📌 Overview

**GymFlow** is a multi-tenant Gym Management & Billing SaaS platform designed to simplify everyday gym operations.

Many gyms still depend on notebooks, spreadsheets, and manual calculations to manage memberships, payments, renewals, and employee records.

GymFlow replaces these fragmented processes with a centralized digital management system.

Gym owners can manage their entire gym workspace, while authorized staff members can access only the features and operations permitted by the owner.

### 🌐 Live Deployment

| Component | URL |
|---|---|
| Frontend | [GymFlow Web Application](https://gym-f-low.vercel.app) |
| Backend | [FastAPI Backend](https://gymflow-15kv.onrender.com) |
| API Documentation | [Swagger UI](https://gymflow-15kv.onrender.com/docs) |
| Health Check | [Backend Status](https://gymflow-15kv.onrender.com/api/v1/health) |

---

## ✨ Key Features

### 1. 🔐 Authentication & Access Control
- Separate Gym Owner and Authorized Staff login.
- Independent gym workspace registration.
- Invite-only staff onboarding.
- Unique Staff IDs and email OTP verification.
- JWT access and refresh token authentication.
- Secure password hashing using bcrypt.
- Backend-enforced role-based permissions.

### 2. 📊 Smart Operations Dashboard
- Total active members and memberships.
- Memberships expiring soon.
- Revenue and collection analytics.
- Outstanding payment overview.
- Monthly revenue trends.
- Priority-based operational alerts.

### 3. 👥 Member Management
- Register and manage gym members.
- Unique GymFlow member IDs.
- Profile photographs and personal information.
- Emergency contact details.
- Detailed member profile modal.
- Individual payment history.
- Remaining balance tracking.
- Downloadable PDF receipts.

### 4. 📅 Membership Management
- Create monthly, quarterly, half-yearly, and annual plans.
- Custom membership durations.
- Assign memberships to members.
- Membership renewal history.
- Freeze and unfreeze memberships.
- Automatic expiry tracking.
- Expiring tomorrow and upcoming expiry filters.

### 5. 💳 Payment & Billing Management
- Full and partial payment collection.
- UPI, Cash, Card, and Bank Transfer.
- Automatic outstanding balance calculation.
- PAID, PARTIALLY_PAID, PENDING, and OVERDUE statuses.
- Payment history and date-based filters.
- PDF payment receipts.
- Owner-only payment reversal functionality.
- Immutable financial transaction history.

### 6. 🧑‍💼 Staff & Workforce Management

A dedicated staff management workspace with six operational sections:

| Module | Capabilities |
|---|---|
| Staff Directory | Invite, edit, activate, deactivate, and manage staff |
| Task Management | Assign tasks, deadlines, priorities, and track progress |
| Salary Management | Monthly/hourly salary, bonuses, deductions, and partial payouts |
| Performance Analytics | Track employee productivity and operational metrics |
| Activity Logs | Maintain an auditable history of important activities |
| Permissions Matrix | Configure granular staff access permissions |

Additional capabilities:
- Automated Staff ID generation.
- Email OTP invitations.
- Task completion notes.
- Overdue task tracking.
- Downloadable PDF salary slips.
- Owner-controlled staff permissions.

### 7. 📧 Email Notifications & Reminders
- Automated membership expiry reminders.
- Enrollment confirmation emails.
- PDF enrollment bills attached to emails.
- Custom fee reminder emails.
- Festival and occasion announcements.
- Individual or bulk member email targeting.
- Email delivery history.
- Scheduled background notification jobs.
- Failed email retry mechanism.

### 8. 📈 Reports & Analytics
- Financial performance reports.
- Revenue collection trends.
- Outstanding payment analysis.
- Membership-related insights.
- Staff performance reports.
- Custom date-based reporting.

### 9. ⚙️ Gym Settings
- Gym profile configuration.
- Reminder preferences.
- Owner-controlled operational settings.
- Workspace-specific configuration.

---

## 🛡️ Security & Architecture

GymFlow is designed with security and financial data integrity as core principles.

**Multi-Tenant Data Isolation**
- Every gym operates within its own isolated workspace.
- Database operations are scoped using `gymId`.
- Users cannot access another gym's members, payments, staff, or records.

**Role-Based Access Control**
- Separate Owner and Staff roles.
- Granular permissions across 15 permission keys.
- Authorization enforced at the backend API level.
- Frontend navigation and actions adapt to user permissions.

**Secure Authentication**
- bcrypt password hashing.
- Signed JWT access and refresh tokens.
- HttpOnly and Secure production cookies.
- Token version-based session revocation.
- Single-use, expiring email OTPs for staff activation.

**Financial Integrity**
- Monetary values stored as integer paise.
- Independent membership and payment lifecycles.
- Immutable payment transactions.
- Owner-authorized reversal entries.
- Mandatory reversal reasons.
- Audit logging for financial operations.
- Idempotency protection against duplicate payment submissions.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite 8 |
| Styling | Tailwind CSS v4 |
| Routing | React Router 7 |
| Charts | Recharts 3 |
| Icons | Lucide React |
| Backend | Python, FastAPI |
| Database | MongoDB Atlas, PyMongo |
| Validation | Pydantic v2 |
| Authentication | PyJWT, bcrypt |
| PDF Generation | ReportLab |
| Email Service | SMTP, smtplib, MIME HTML |
| Background Jobs | APScheduler |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| Version Control | Git & GitHub |

---

## 🏗️ Project Architecture

```text
GymFlow/
│
├── backend/
│   ├── app/
│   │   ├── core/           # Configuration & security
│   │   ├── db/             # MongoDB connection & indexes
│   │   ├── deps/           # Authentication & RBAC
│   │   ├── jobs/           # Scheduled background jobs
│   │   ├── repositories/   # Gym-scoped database operations
│   │   ├── routers/        # REST API endpoints
│   │   ├── schemas/        # Pydantic models
│   │   └── services/       # Business logic & integrations
│   │
│   ├── scripts/            # Database seed utilities
│   ├── tests/              # Backend test suites
│   ├── render.yaml
│   ├── requirements.txt
│   └── .env.example
│
├── frontend/
│   ├── public/
│   │   └── images/
│   │
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   ├── context/        # Global application state
│   │   ├── layouts/        # Dashboard layouts
│   │   ├── pages/          # Application pages
│   │   ├── services/       # Typed API clients
│   │   ├── types/          # TypeScript interfaces
│   │   └── utils/          # Helper functions
│   │
│   ├── vercel.json
│   ├── package.json
│   └── .env.example
│
├── package.json
└── README.md
```

---

## 🔌 API Overview

Base URL:

```text
/api/v1
```

| Module | Endpoint | Functionality |
|---|---|---|
| Health | `/health` | API and database status |
| Authentication | `/auth` | Registration, login, refresh, logout |
| Members | `/members` | Member registration and management |
| Plans | `/plans` | Membership plan management |
| Memberships | `/memberships` | Assignment, renewal, freezing |
| Payments | `/payments` | Transactions, statistics, receipts, reversals |
| Staff | `/staff` | Staff, tasks, salaries, permissions |
| Notifications | `/notifications` | Email reminders and notifications |

Interactive API documentation is available through FastAPI Swagger UI:

[Explore GymFlow API Documentation](https://gymflow-15kv.onrender.com/docs)

---

## 🚀 Local Installation & Setup

### Prerequisites

Make sure you have installed:

- Python 3.11+
- Node.js 20+
- npm
- MongoDB Atlas account
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/Shubham46-glitch/GymFlow.git

cd GymFlow
```

### 2. Backend Setup

```bash
cd backend

python -m venv .venv
```

Activate the virtual environment:

**Windows**

```bash
.venv\Scripts\activate
```

**macOS / Linux**

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Create the environment file:

```bash
copy .env.example .env
```

For macOS/Linux:

```bash
cp .env.example .env
```

Configure `backend/.env`:

```env
APP_NAME=GymFlow API
ENVIRONMENT=development
PORT=8000

CORS_ORIGINS=["http://localhost:5173"]

MONGODB_URI=your_mongodb_atlas_connection_string
MONGODB_DB_NAME=gymflow

JWT_ACCESS_SECRET=your_64_char_random_secret
JWT_REFRESH_SECRET=your_other_64_char_random_secret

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

Backend will run at:

```text
http://localhost:8000
```

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend

npm install
```

Create the environment file:

```bash
copy .env.example .env
```

Configure `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:8000
```

Start the frontend:

```bash
npm run dev
```

Frontend will run at:

```text
http://localhost:5173
```

---

## 🧪 Testing & Build Verification

### Backend Tests

```bash
cd backend

pytest
```

### Frontend Production Build

```bash
cd frontend

npm run build
```

---

## ☁️ Production Deployment

GymFlow uses the following deployment architecture:

| Service | Platform |
|---|---|
| Frontend | Vercel |
| Backend API | Render |
| Database | MongoDB Atlas |

### MongoDB Atlas
1. Create a MongoDB Atlas cluster.
2. Configure database network access for the backend deployment.
3. Add the connection string to Render environment variables.

### Backend — Render
- Root Directory: `backend`
- Build Command: `pip install -r requirements.txt`
- Start Command:

```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

- Health Check: `/api/v1/health`

Configure all required production environment variables.

### Frontend — Vercel
- Root Directory: `frontend`
- Build Command: `npm run build`
- Output Directory: `dist`

Environment variable:

```env
VITE_API_BASE_URL=https://gymflow-15kv.onrender.com
```

---

## 🎯 Project Objectives

GymFlow aims to:

- Digitize traditional gym management workflows.
- Simplify membership and renewal tracking.
- Reduce manual payment calculation errors.
- Improve financial transparency.
- Streamline staff operations and payroll.
- Automate membership notifications.
- Provide secure, independent workspaces for multiple gyms.

---

## 🔮 Future Enhancements

Potential areas for future development:

- Advanced business intelligence and forecasting.
- Multi-branch gym management.
- Enhanced financial reporting.
- Additional notification integrations.
- Subscription-based SaaS billing for gym owners.

---

## 👨‍💻 Developer

**Shubham Baikar**

B.Tech — Information Technology

- GitHub: [@Shubham46-glitch](https://github.com/Shubham46-glitch)

---

<p align="center">
  <strong>GymFlow — Simplifying Gym Operations, One Workspace at a Time.</strong>
  <br />
  Built with ❤️ using React, Python, FastAPI & MongoDB.
</p>
