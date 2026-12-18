# AFTERGLOW

An AI-hosted, multiplayer festive celebration that a scattered family or group of friends joins from their phones.
Built for WeMakeDevs × AWS Winter Hacks.

- `frontend/`: React + Vite + TypeScript + Tailwind + Framer Motion
- `backend/`: FastAPI + Strands Agents (Gemini now, Bedrock later)

## Run it (Windows PowerShell)

Prerequisites: Python 3.11+, Node 20+.

**Backend** (terminal 1):

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env      # then put your GEMINI_API_KEY in .env
uvicorn app.main:app --reload --port 8000
```

**Frontend** (terminal 2):

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The dev server proxies `/api` to the backend on port 8000.

## Check endpoints

```powershell
curl.exe http://localhost:8000/api/health
curl.exe http://localhost:8000/api/ai-check
```

`/api/ai-check` returns the model's one-line reply, or HTTP 503 with a readable error.
