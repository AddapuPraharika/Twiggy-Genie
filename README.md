# 🍔 Twiggy Genie

### Order Food from Any AI Assistant, Powered by Model Context Protocol (MCP)

<p align="center">
  <b>An AI-powered food ordering platform that connects intelligent assistants with real-world commerce workflows.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/AI-Gemini-4285F4?style=for-the-badge&logo=google" />
  <img src="https://img.shields.io/badge/Protocol-MCP-6A5ACD?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Frontend-React-61DAFB?style=for-the-badge&logo=react" />
  <img src="https://img.shields.io/badge/Backend-Express-000000?style=for-the-badge&logo=express" />
  <img src="https://img.shields.io/badge/Database-PostgreSQL-4169E1?style=for-the-badge&logo=postgresql" />
  <img src="https://img.shields.io/badge/Language-TypeScript-3178C6?style=for-the-badge&logo=typescript" />
</p>

<p align="center">
  <a href="https://twiggy-genie-ai.ai.studio">🌐 Live Application</a> •
  <a href="https://github.com/AddapuPraharika/Twiggy-Genie">GitHub Repository</a> •
  <a href="#features">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#installation">Installation</a> •
  <a href="#mcp-integration">MCP Integration</a>
</p>

---

## 🌐 Live Application

**Try Twiggy Genie here:**

### [🚀 Open Twiggy Genie](https://twiggy-genie-ai.ai.studio)

The application provides a conversational interface for restaurant discovery, food recommendations, cart management, and ordering workflows.

---

## 📌 Overview

**Twiggy Genie** is a full-stack, agentic AI-powered food ordering platform designed to make food discovery and ordering conversational.

Instead of navigating multiple pages and manually performing every operation, users can interact with an AI assistant using natural language.

Powered by Google's Gemini API and the official Model Context Protocol (MCP), Twiggy Genie enables AI assistants to interact with a shared commerce backend through structured tools.

The platform supports restaurant discovery, menu exploration, personalized food recommendations, cart management, order placement, order tracking, and cancellation.

Its architecture also allows external MCP-compatible clients to access the same commerce capabilities.

### 💡 The Core Idea

**From conversational intent to controlled commerce execution.**

A user can express an intention such as:

> Find me a vegetarian restaurant in Hyderabad, show dishes under ₹300, and help me place an order.

Twiggy Genie interprets the request, identifies the required operations, invokes the appropriate tools, and executes permitted actions through its backend.

---

## 🎯 Problem Statement

Traditional food ordering applications require users to navigate multiple screens to:

- Discover restaurants.
- Compare menus and prices.
- Apply dietary preferences.
- Check allergen information.
- Manage shopping carts.
- Confirm orders.
- Track deliveries.

Existing conversational assistants may understand these requests but need reliable access to external commerce systems to execute them.

Twiggy Genie addresses this gap by connecting AI reasoning with structured, authenticated commerce operations through MCP.

---

## ✨ Features

### 🤖 1. Agentic AI Food Assistant

- Natural-language food ordering.
- Gemini-powered conversational interactions.
- Context-aware restaurant discovery.
- Intelligent tool selection.
- Multi-step ordering workflows.
- Conversational order assistance.

### 🍽️ 2. Restaurant Discovery

- Search restaurants by city.
- Explore restaurant information.
- Retrieve restaurant menus.
- Discover dishes based on user preferences.
- Support for multiple Indian cities.

Supported cities include:

- Bengaluru
- Mumbai
- Delhi
- Hyderabad
- Chennai
- Pune

### 🥗 3. Personalized Dietary Preferences

The backend supports dietary categories:

- Vegetarian
- Jain
- Eggetarian
- Non-vegetarian

It also supports allergen-aware filtering and restrictions.

### 🛒 4. Complete Food Ordering Workflow

Users can perform the following operations:

1. Search restaurants.
2. Explore menus.
3. Select dishes.
4. Add items to the cart.
5. Review the cart.
6. Preview order details.
7. Confirm and place orders.
8. Track order progress.
9. Cancel eligible orders.

### 🔐 5. Backend Security and Guardrails

Twiggy Genie uses server-side validation and security controls to protect commerce operations.

Implemented safeguards include:

- User-specific data isolation.
- Dietary restriction enforcement.
- Allergen conflict prevention.
- Rejection of orders from closed restaurants.
- Untrusted restaurant-description isolation.
- Single-use, expiring order confirmation identifiers.
- Confirmation identifiers bound to the user and canonical cart hash.
- Additional approval for orders exceeding ₹2,000.

### 📦 6. Order Management

Order status transitions are simulated through the backend:

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

Orders may also transition to:

`CANCELLED`

Order updates are streamed using Server-Sent Events (SSE).

### 🌐 7. Remote MCP Integration

Twiggy Genie exposes its commerce functionality through the official Model Context Protocol SDK.

External MCP-compatible clients can connect through the remote MCP endpoint:

`POST /mcp`

- Transport: Streamable HTTP.
- Authentication: Bearer token.

### 📊 8. Evaluation Support

The application provides an evaluation endpoint:

`POST /api/eval/token`

It provisions an isolated evaluation user with preferences such as:

- Dietary category.
- Allergens.
- City.
- Optional budget.

The endpoint returns a Bearer token for authenticated API and MCP evaluation.

---

## 🏗️ Architecture

Twiggy Genie follows a shared-commerce architecture.

```text
                       USER
                         |
                         v
              REACT WEB APPLICATION
                         |
                         v
                  GENIE AI AGENT
                         |
                  GEMINI INTERACTIONS
                         |
                         v
                 TOOL ORCHESTRATION
                         |
              +----------+----------+
              |                     |
              v                     v
         WEB APP TOOLS         EXTERNAL MCP
                                  CLIENTS
              |                     |
              +----------+----------+
                         |
                         v
                  REMOTE MCP SERVER
                     POST /mcp
                         |
                         v
                SHARED COMMERCE SERVICE
                         |
              +----------+----------+
              |                     |
              v                     v
          VALIDATION             GUARDRAILS
              |                     |
              +----------+----------+
                         |
                         v
                     POSTGRESQL
                     DRIZZLE ORM
```

### Architecture Principles

- Shared commerce logic for the built-in assistant and external MCP clients.
- Structured tool contracts.
- Server-side authorization and validation.
- Isolated user data.
- Controlled order execution.
- Consistent business rules across interfaces.

For detailed architecture and design decisions, see:

**[📄 ARCHITECTURE.md](docs/ARCHITECTURE.md)**

The architecture document includes component boundaries, database relationships, security controls, data flows, and technical trade-offs.

---

## 🔧 Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 19 |
| Language | TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| UI Animations | Framer Motion |
| AI Integration | Google Gemini API |
| AI SDK | `@google/genai` |
| Agent Communication | Model Context Protocol |
| MCP SDK | `@modelcontextprotocol/sdk` |
| Backend | Node.js, Express |
| Database | PostgreSQL |
| ORM | Drizzle ORM |
| Authentication | JWT and Firebase |
| Password Security | bcryptjs |
| Validation | Zod |
| Testing | Vitest, Supertest |
| Maps | Google Maps Platform |

---

## 📂 Project Structure

```text
Twiggy-Genie/
│
├── .aistudio/
│   └── artifacts/
│
├── docs/
│   └── ARCHITECTURE.md
│
├── public/
│   ├── assets/
│   │   └── aistudio/
│   │       ├── restaurants_*.csv
│   │       ├── restaurants_*.json
│   │       ├── dishes_*.csv
│   │       ├── dishes_*.json
│   │       └── intents_*.json
│   └── images/
│
├── scripts/
│   ├── seed.ts
│   └── evaluate.ts
│
├── src/
│   ├── components/
│   ├── db/
│   ├── routes/
│   ├── services/
│   └── ...
│
├── tests/
│
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── server.ts
├── tsconfig.json
└── vite.config.ts
```

*This listing summarizes the main project areas. Consult the repository for the complete current structure.*

---

## 📊 Dataset

Twiggy Genie uses the official project dataset.

| Dataset | Records |
|---|---:|
| Restaurants | 120 |
| Dishes | 3,000 |
| Cities | 6 |

Restaurant IDs:

`R001 – R120`

Dish IDs:

`D0001 – D3000`

The dataset contains restaurant information, menu details, pricing, dietary information, and other attributes used by the commerce workflows.

Dataset assets are maintained under:

`public/assets/aistudio/`

---

## ⚙️ Installation

### Prerequisites

Install the following:

- Node.js
- npm
- PostgreSQL database
- Gemini API key
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/AddapuPraharika/Twiggy-Genie.git

cd Twiggy-Genie
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a local environment file.

**Windows CMD:**

```cmd
copy .env.example .env
```

**macOS/Linux:**

```bash
cp .env.example .env
```

Configure the following variables in your local `.env` file:

```env
GEMINI_API_KEY=your_gemini_api_key

APP_URL=http://localhost:3000

SQL_HOST=your_postgresql_host
SQL_USER=your_database_user
SQL_PASSWORD=your_database_password
SQL_DB_NAME=your_database_name

SQL_ADMIN_USER=your_admin_user
SQL_ADMIN_PASSWORD=your_admin_password

JWT_SECRET=your_long_random_secret

CORS_ORIGINS=http://localhost:3000

ORDER_SIMULATION_STEP_MS=12000

DELIVERY_SPEED_KMPH=24

PAYMENT_MODE=test

GEMINI_MODEL=gemini-3.5-flash-lite

VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

See [.env.example](.env.example) for the complete environment configuration.

**Security:**

- Never commit your actual `.env` file.
- Keep server-side API keys and database credentials private.
- Use a strong random JWT secret in production.
- Restrict browser-exposed Google Maps API keys to the required APIs and domains.
- Configure production CORS origins explicitly.

### 4. Initialize the Database

After configuring a compatible PostgreSQL connection:

```bash
npm run db:push
```

### 5. Seed the Dataset

```bash
npm run seed
```

### 6. Start the Application

```bash
npm run dev
```

The development server is configured to run the Express backend, Vite frontend, and MCP endpoint on port `3000`.

Open:

```text
http://localhost:3000
```

---

## 🔌 MCP Integration

Twiggy Genie exposes eight commerce tools through its MCP server.

### Available MCP Tools

| No. | Tool | Purpose |
|---|---|---|
| 1 | `search_restaurants` | Discover restaurants |
| 2 | `get_menu` | Retrieve restaurant menus |
| 3 | `add_to_cart` | Add dishes to the cart |
| 4 | `view_cart` | Review cart contents |
| 5 | `preview_order` | Preview order details |
| 6 | `place_order` | Confirm and place orders |
| 7 | `track_order` | Track order progress |
| 8 | `cancel_order` | Cancel eligible orders |

### MCP Endpoint

```http
POST /mcp
```

### Authentication

MCP requests use Bearer token authentication:

```text
Authorization: Bearer <USER_TOKEN>
```

### Generate an Evaluation Token

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d "{\"diet\":\"veg\",\"allergens\":[\"peanut\"],\"city\":\"Bengaluru\",\"budget\":350}"
```

The response provides an isolated user token for authenticated operations.

### Example MCP Client Configuration

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://YOUR_DEPLOYED_APP_URL/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_USER_TOKEN"
      }
    }
  }
}
```

Replace the URL and token with your actual deployment details.

---

## 🧪 Testing and Evaluation

Twiggy Genie includes automated testing and evaluation scripts.

### Run Tests

```bash
npm test
```

### Run TypeScript Checks

```bash
npm run lint
```

### Run AI Intent Evaluation

```bash
npm run eval
```

The evaluation script generates:

```text
reports/eval-report.json
```

Review the generated report to inspect the evaluation results.

---

## 🔑 Test Login and Evaluation Access

Twiggy Genie supports multiple authentication methods:

- Firebase ID token authentication.
- Email/password authentication.
- Temporary evaluation accounts.

### Evaluation Account

For testing authenticated API and MCP operations, use:

```http
POST /api/eval/token
```

Example request:

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 350
}
```

The endpoint returns an authentication token for an isolated evaluation user.

Use the returned token as a Bearer token when accessing authenticated endpoints.

### Demo Login Credentials

A dedicated public demo account is not documented here. Evaluators can use the application's available registration/login flow or the evaluation token endpoint.

Never publish personal account credentials or production authentication secrets.

---

## 🔐 Security Considerations

Security is an important part of the commerce execution workflow.

The application includes:

- Bearer-token authentication.
- Firebase and JWT-based authentication.
- Password hashing.
- User-specific data isolation.
- Server-side dietary validation.
- Allergen checks.
- Order confirmation controls.
- Protection against untrusted restaurant descriptions.
- Configurable CORS origins.

### Security Best Practices

1. Never expose server-side API keys in frontend code.
2. Never commit `.env` files.
3. Use strong JWT secrets.
4. Configure production database credentials securely.
5. Restrict CORS origins in production.
6. Use HTTPS for deployed environments.
7. Rotate credentials if they are accidentally exposed.
8. Protect Firebase and Google Maps configuration using appropriate restrictions.

---

## 📈 Feature Implementation Status

| Feature | Status |
|---|---|
| React-based web application | Implemented |
| Gemini integration | Implemented |
| MCP server integration | Implemented |
| Restaurant discovery | Implemented |
| Menu retrieval | Implemented |
| Cart management | Implemented |
| Order preview | Implemented |
| Order placement | Implemented |
| Order tracking simulation | Implemented |
| Order cancellation | Implemented |
| Dietary restrictions | Implemented |
| Allergen guardrails | Implemented |
| Evaluation endpoint | Implemented |
| Automated test suite | Available |
| Live application | Deployed |
| Production payment gateway | Future enhancement |
| Real delivery partner integration | Future enhancement |

*Implementation status describes the documented project functionality. Individual features should be independently verified in the deployed environment.*

---

## 🤖 AI Usage Log

Artificial intelligence plays two roles in Twiggy Genie:

1. It powers the conversational food ordering experience.
2. It supports parts of the software development process.

### AI Technologies Used

| Technology | Purpose |
|---|---|
| Google Gemini | Natural-language understanding and conversational assistance |
| Gemini Interactions API | Agent orchestration and function calling |
| Model Context Protocol | Standardized communication between AI clients and commerce tools |

### AI-Assisted Application Capabilities

- Understanding natural-language food requests.
- Identifying restaurant discovery requirements.
- Selecting appropriate commerce tools.
- Coordinating multi-step ordering workflows.
- Presenting structured commerce results conversationally.

### AI-Assisted Development Activities

AI assistance was used during development for:

| Activity | AI Assistance |
|---|---|
| Architecture Planning | Exploring component boundaries and system design |
| Backend Development | Reviewing implementation approaches and debugging |
| AI Integration | Exploring Gemini integration and function-calling workflows |
| MCP Integration | Understanding MCP communication and tool execution |
| Security | Reviewing authentication and validation approaches |
| Testing | Identifying test scenarios and potential edge cases |
| Documentation | Improving technical explanations and documentation |

### Human Engineering Contributions

The project involved implementation, integration, debugging, testing, and validation work, including:

- Building and integrating application components.
- Connecting AI interactions with backend commerce operations.
- Implementing MCP tool integration.
- Developing authentication and authorization workflows.
- Implementing server-side validation and order guardrails.
- Integrating database operations.
- Testing and debugging application workflows.
- Reviewing and validating the final implementation.

AI-generated suggestions were reviewed and adapted to the project's requirements.

Critical commerce operations remain controlled by backend validation, authorization, and transaction logic rather than relying exclusively on AI-generated decisions.

---

## 🏗️ Detailed Architecture Documentation

For a deeper technical understanding of Twiggy Genie, refer to:

**[📄 View ARCHITECTURE.md](docs/ARCHITECTURE.md)**

The architecture document covers:

- High-level system architecture.
- Component boundaries.
- Database entities and relationships.
- Authentication and authorization.
- Guardrail and pricing architecture.
- Commerce and order lifecycle.
- Remote MCP integration.
- Genie AI Agent.
- End-to-end data-flow diagrams.
- Security architecture.
- Technical trade-offs.
- Future architectural improvements.

---

## 🚀 Future Enhancements

Potential future improvements include:

- Production payment gateway integration.
- Real-time restaurant availability integration.
- Live delivery partner integration.
- Advanced recommendation models.
- Improved multilingual conversational support.
- Analytics dashboard.
- Enhanced monitoring and observability.
- Expanded automated security and integration testing.

---

## 👩‍💻 Author

**Addapu Praharika**

B.Tech – Artificial Intelligence and Machine Learning

Malla Reddy Engineering College for Women

**GitHub:** [@AddapuPraharika](https://github.com/AddapuPraharika)

**Project Repository:** [Twiggy Genie](https://github.com/AddapuPraharika/Twiggy-Genie)

**Live Application:** [https://twiggy-genie-ai.ai.studio](https://twiggy-genie-ai.ai.studio)

---

## 📜 License

Refer to the repository for the applicable project license and distribution terms.

---

<p align="center">
  <b>🍔 Twiggy Genie</b>
  <br/>
  Turning conversations into commerce, one intelligent interaction at a time.
  <br/><br/>
  <a href="https://twiggy-genie-ai.ai.studio">Try the Live Application</a>
  &nbsp; • &nbsp;
  <a href="https://github.com/AddapuPraharika/Twiggy-Genie">Explore the Repository</a>
</p>
