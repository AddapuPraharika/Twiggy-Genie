# 🍔 Twiggy Genie
### AI-Powered Food Ordering Platform | Agentic AI + Model Context Protocol (MCP)

<p align="center">
  <strong>Turning everyday food cravings into intelligent, personalized ordering experiences.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12-blue?logo=python" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react" />
  <img src="https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi" />
  <img src="https://img.shields.io/badge/LangGraph-Agentic_AI-orange" />
  <img src="https://img.shields.io/badge/MCP-Integrated-purple" />
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql" />
  <img src="https://img.shields.io/badge/License-MIT-green" />
</p>

---

## 📌 About the Project

**Twiggy Genie** is an AI-powered food ordering platform that makes food discovery and ordering easier through natural-language conversations.

Instead of navigating multiple pages, applying filters, and manually searching through menus, users can simply tell the AI what they want.

For example:

- "Find me vegetarian restaurants nearby."
- "I want spicy chicken biryani under ₹300."
- "Show me restaurants that deliver within 30 minutes."
- "Add two plates of biryani to my cart."
- "Track my order."

Twiggy Genie understands the request, identifies the user's preferences, searches available restaurants and dishes, and helps manage the ordering process.

The platform combines **Agentic AI, LangGraph, Model Context Protocol (MCP), FastAPI, PostgreSQL, and React** to create an intelligent and safety-conscious food ordering experience.

### 🎯 Project Objective

To build an intelligent food ordering ecosystem where AI does more than generate recommendations. It can interact with real application tools, understand user preferences, execute permitted actions, and follow strict ordering rules.

---

## ✨ Key Features

### 🤖 1. AI-Powered Food Assistant
- Natural-language food search and ordering.
- Context-aware conversations.
- Understands cuisine, dietary preferences, budget, spice levels, and delivery expectations.
- Uses a LangGraph-powered AI agent with Gemini.

### 🍽️ 2. Intelligent Restaurant Discovery
- Search restaurants based on user requirements.
- Explore restaurant menus and available dishes.
- Filter recommendations based on preferences.
- Display relevant restaurant and dish information.

### 🛒 3. Smart Cart Management
- Add dishes to the cart through conversations.
- Update quantities and remove items.
- View cart totals and budget status.
- Maintain restaurant-specific cart operations.

### 🔐 4. AI Safety and Order Protection
- Server-side dietary restrictions.
- Allergen-aware food filtering.
- Budget enforcement.
- Restaurant availability checks.
- Explicit user confirmation before placing an order.
- Additional confirmation for high-value orders.

### 📦 5. Order Management and Tracking
- Preview orders before placing them.
- Secure order confirmation workflow.
- Track order status and estimated delivery time.
- View order progress through a timeline.
- Cancel orders within the permitted cancellation window.

### 🔌 6. Model Context Protocol Integration
- Dedicated MCP server.
- Streamable HTTP transport.
- Bearer-token authentication.
- Typed tool input and output schemas.
- AI agents can interact with the commerce backend through standardized tools.

### 🎨 7. Modern 3D User Interface
- Interactive React-based frontend.
- Three.js-powered 3D elements.
- Animated components and transitions.
- Restaurant and dish cards with interactive effects.
- Responsive application layout.

### 🛡️ 8. Prompt-Injection Protection
- Treats restaurant and dish descriptions as untrusted data.
- Sanitizes instruction-like content before it reaches the AI.
- Keeps business rules enforced by the backend instead of relying only on AI prompts.

---

## 🏗️ System Architecture

Twiggy Genie consists of three major components:

```text
                  USER
                    |
                    v
          +---------------------+
          |   React Frontend    |
          |   Vite + TypeScript |
          +---------------------+
                    |
                    v
          +---------------------+
          |    FastAPI Backend  |
          |   Commerce API      |
          +---------------------+
                    |
          +---------+----------+
          |                    |
          v                    v
 +----------------+   +--------------------+
 | PostgreSQL DB  |   | LangGraph AI Agent |
 | User / Cart /  |   | Gemini Integration |
 | Orders / Menu  |   +--------------------+
 +----------------+              |
                                 v
                      +---------------------+
                      |    Twiggy MCP Server|
                      |  Streamable HTTP    |
                      +---------------------+
                                 |
                                 v
                      +---------------------+
                      | Commerce API Tools  |
                      +---------------------+
```

### Component Breakdown

| Component | Responsibility |
|---|---|
| Frontend | User interface, chat, restaurant discovery, cart and order tracking |
| Commerce API | Business logic, authentication, menus, cart and order operations |
| LangGraph Agent | Understands requests and coordinates tool execution |
| MCP Server | Exposes commerce functionality through standardized MCP tools |
| PostgreSQL | Stores application data |
| Gemini | Powers natural-language understanding and agent responses |

---

## 🧰 Technology Stack

### Frontend
- React 18
- TypeScript
- Vite
- Tailwind CSS
- Framer Motion
- React Router
- Three.js
- React Three Fiber
- Lucide React

### Backend
- Python
- FastAPI
- SQLAlchemy
- Pydantic
- Alembic
- PostgreSQL
- JWT Authentication
- Passlib / bcrypt

### AI and Agentic Architecture
- Google Gemini
- LangChain
- LangGraph
- Model Context Protocol (MCP)

### Development and Testing
- Git and GitHub
- Docker
- Docker Compose
- Pytest
- HTTPX
- MCP Python SDK
- Vite

---

## 📂 Project Structure

```text
Twiggy-Genie/
│
├── backend/
│   ├── app/
│   │   ├── agent/
│   │   ├── api/
│   │   ├── core/
│   │   ├── database/
│   │   ├── models/
│   │   └── services/
│   │
│   ├── alembic/
│   ├── scripts/
│   ├── tests/
│   └── requirements.txt
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── services/
│   │   └── types/
│   │
│   ├── package.json
│   ├── vite.config.ts
│   └── tailwind.config.js
│
├── mcp-server/
│   ├── auth/
│   ├── tools/
│   ├── tests/
│   ├── server.py
│   └── requirements.txt
│
├── dataset/
│
├── docs/
│
├── evaluations/
│
├── .env.example
├── .gitignore
├── ARCHITECTURE.md
├── docker-compose.yml
├── render.yaml
├── README.md
│
├── start-all.ps1
├── start-backend.ps1
├── start-frontend.ps1
└── start-mcp.ps1
```

---

## ⚙️ Installation and Setup

Follow these instructions to run Twiggy Genie locally on Windows.

### 1. Prerequisites

Install the following:

| Software | Requirement |
|---|---|
| Python | 3.12 recommended |
| Node.js | 20 or later |
| npm | Included with Node.js |
| PostgreSQL | 16 or Docker Desktop |
| Git | Latest version |
| Docker Desktop | Required for the provided database setup |

### 2. Clone the Repository

```bash
git clone https://github.com/AddapuPraharika/Twiggy-Genie.git
```

Navigate into the project:

```bash
cd Twiggy-Genie
```

### 3. Configure Environment Variables

Create your local environment file:

```bash
copy .env.example .env
```

Open `.env` and configure the required variables.

Important variables include:

```env
ENVIRONMENT=development

DATABASE_URL=postgresql+psycopg://twiggy:twiggy@localhost:5432/twiggy

JWT_SECRET=your_secure_random_secret

GEMINI_API_KEY=your_gemini_api_key

LLM_PROVIDER=gemini
LLM_MODEL=your_supported_gemini_model
```

**Important:**
- Generate your own secure JWT secret.
- Obtain your Gemini API key from Google AI Studio.
- Never upload `.env` or expose API keys on GitHub.
- Keep the Commerce API and MCP server JWT secrets consistent.
- Use a Gemini model supported by your API account.

### 4. Start PostgreSQL

Open Docker Desktop and make sure its engine is running.

From the project root, execute:

```bash
docker compose up -d db
```

Check the database container:

```bash
docker compose ps
```

### 5. Start the Backend

Open a new terminal in the project root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\start-backend.ps1"
```

Backend API:

```text
http://localhost:8000
```

Swagger documentation:

```text
http://localhost:8000/docs
```

### 6. Start the MCP Server

Open another terminal in the project root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\start-mcp.ps1"
```

MCP endpoint:

```text
http://localhost:8001/mcp
```

### 7. Start the Frontend

Open another terminal in the project root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\start-frontend.ps1"
```

Open the application:

```text
http://localhost:5173
```

### 8. Start Everything Together

Alternatively, use the provided startup script:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\start-all.ps1"
```

This launches the application components using the project's startup scripts.

---

## 🔧 MCP Tools

Twiggy Genie exposes eight commerce tools through its MCP server.

| Tool | Description |
|---|---|
| `search_restaurants` | Search restaurants using location, cuisine, price and other filters |
| `get_menu` | Retrieve a restaurant's available menu |
| `add_to_cart` | Add, update or remove cart items |
| `view_cart` | View cart contents and total |
| `preview_order` | Generate an order confirmation preview |
| `place_order` | Place an order after valid confirmation |
| `track_order` | Retrieve order status and delivery progress |
| `cancel_order` | Cancel an eligible order |

These tools allow an AI agent to interact with the commerce application through a standardized interface.

---

## 🔐 Security and Safety

Safety is a core part of the Twiggy Genie architecture.

The application uses backend-enforced business rules to prevent the AI from independently bypassing important restrictions.

Some examples:

- A user with a vegetarian profile cannot add non-vegetarian dishes.
- Dishes containing restricted allergens are filtered or rejected.
- Cart operations respect the configured budget.
- Orders cannot be placed without explicit confirmation.
- High-value orders require an additional confirmation.
- Authentication tokens protect user-specific operations.

The AI assists with decision-making, while the backend remains responsible for validating and authorizing transactions.

---

## 🧪 Testing and Evaluation

The project includes automated tests for the Commerce API, MCP server, and agent workflows.

Run backend tests:

```bash
cd backend
pytest -q
```

Run MCP server tests:

```bash
cd mcp-server
pip install -r requirements-dev.txt
pytest -q
```

Run the evaluation harness:

```bash
cd evaluations
pip install -r requirements.txt
```

Baseline evaluation:

```bash
python run_eval.py --agent baseline
```

Gemini agent evaluation:

```bash
python run_eval.py --agent genie
```

The evaluation system is designed to assess the agent against 40 official intents and check results against actual application state.

Run the tests and evaluations in your environment before publishing updated pass counts or performance claims.

---

## 🚀 Future Enhancements

Some improvements I would like to explore:

- Voice-based food ordering.
- Multilingual conversational support.
- Personalized food recommendations using user behavior.
- Real-time delivery partner integration.
- Live maps and delivery tracking.
- Payment gateway integration.
- More advanced recommendation algorithms.
- Mobile application support.
- Analytics dashboard for restaurant partners.
- Additional AI model integrations.

---

## 👩‍💻 Developer

**Developed by: Addapu Praharika**

B.Tech | Artificial Intelligence & Machine Learning

GitHub: [@AddapuPraharika](https://github.com/AddapuPraharika)

Project Repository: [Twiggy Genie](https://github.com/AddapuPraharika/Twiggy-Genie)

I developed Twiggy Genie as an exploration of how Agentic AI and MCP can be integrated into a practical, real-world application.

The project helped me work with AI agents, API integration, backend development, database management, frontend engineering, authentication, and AI tool orchestration.

---

## 🤝 Acknowledgements

- Google Gemini for AI model capabilities.
- LangChain and LangGraph for agent orchestration.
- Model Context Protocol for standardized AI-tool communication.
- Open-source developers and documentation communities.
- AI-assisted development tools used during implementation and debugging.

---

## 📜 License

This project is distributed under the MIT License.

See the `LICENSE` file for details.

---

<p align="center">
  <strong>✨ Twiggy Genie | Smarter Food Discovery. Intelligent Ordering. Safer Experiences. ✨</strong>
</p>

<p align="center">
  Made with ❤️ and a passion for AI.
</p>
