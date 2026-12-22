# Starts PostgreSQL (Docker), migrates, imports the dataset, runs the Commerce API on :8000
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
if (-not (Test-Path "$root\.env")) { Copy-Item "$root\.env.example" "$root\.env"; Write-Host "Created .env from .env.example (add GEMINI_API_KEY to enable Genie)" }
docker compose -f "$root\docker-compose.yml" up -d db
Write-Host "Waiting for PostgreSQL..."; do { Start-Sleep 1; $h = docker inspect -f "{{.State.Health.Status}}" (docker compose -f "$root\docker-compose.yml" ps -q db) } until ($h -eq "healthy")
Set-Location "$root\backend"
if (-not (Test-Path ".venv")) { python -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install -q -r requirements.txt
& .\.venv\Scripts\python.exe -m alembic upgrade head
& .\.venv\Scripts\python.exe scripts\import_dataset.py
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload
