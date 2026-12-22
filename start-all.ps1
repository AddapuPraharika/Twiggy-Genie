# Opens three PowerShell windows: API (+ Postgres), MCP server, frontend
foreach ($s in "start-backend.ps1", "start-mcp.ps1", "start-frontend.ps1") {
  Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-File", "$PSScriptRoot\$s"
  if ($s -eq "start-backend.ps1") { Start-Sleep 15 }
}
Write-Host "Frontend: http://localhost:5173   API docs: http://localhost:8000/docs   MCP: http://localhost:8001/mcp"
