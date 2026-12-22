# Runs the MCP server (Streamable HTTP at http://localhost:8001/mcp)
$ErrorActionPreference = "Stop"
Set-Location "$PSScriptRoot\mcp-server"
if (-not (Test-Path ".venv")) { python -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install -q -r requirements.txt
$env:COMMERCE_API_URL = "http://localhost:8000"
if (Test-Path "$PSScriptRoot\.env") { Get-Content "$PSScriptRoot\.env" | Where-Object { $_ -match "^JWT_SECRET=" } | ForEach-Object { $k,$v = $_ -split "=",2; Set-Item "env:$k" $v } }
& .\.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8001 --reload
