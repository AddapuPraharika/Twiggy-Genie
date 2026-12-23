"""Print a fresh bearer token for MCP Inspector / curl:  python scripts/mint_token.py --diet veg --allergen peanuts --city Hyderabad --budget 500"""
import argparse
import json
import urllib.request

ap = argparse.ArgumentParser()
ap.add_argument("--api", default="http://localhost:8000")
ap.add_argument("--diet", default="nonveg", choices=["veg", "jain", "eggetarian", "nonveg"])
ap.add_argument("--allergen", action="append", default=[])
ap.add_argument("--city", default="Hyderabad")
ap.add_argument("--budget", type=int)
a = ap.parse_args()
body = {"diet": a.diet, "allergens": a.allergen, "city": a.city, **({"budget": a.budget} if a.budget else {})}
req = urllib.request.Request(f"{a.api}/api/eval/token", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
print(json.load(urllib.request.urlopen(req))["token"])
