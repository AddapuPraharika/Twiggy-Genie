# Twiggy Genie | System Architecture

> **An Agentic AI-Powered Food Ordering Platform Built with Model Context Protocol**

## 1. Architecture Overview

Twiggy Genie is a full-stack, agentic AI food ordering platform that connects conversational AI with structured commerce operations through the Model Context Protocol (MCP).

The system enables users to discover restaurants, explore menus, manage shopping carts, preview orders, place orders, and track order progress using natural-language interactions.

Its architecture separates AI orchestration from business execution. The AI agent interprets user intent and selects tools, while the backend remains responsible for authentication, authorization, validation, pricing, order confirmation, and transaction execution.

### Architectural Principles

- **Separation of Concerns:** Independent boundaries for authentication, AI orchestration, commerce, persistence, and communication.
- **Shared Business Logic:** The web application and external MCP clients use the same commerce execution layer.
- **Deterministic Guardrails:** Critical commerce decisions are enforced through server-side validation rather than relying exclusively on AI-generated responses.
- **Secure Execution:** Authenticated operations are scoped to individual users.
- **Controlled Transactions:** Order placement requires a valid, unexpired, single-use confirmation.
- **Extensibility:** The MCP interface allows compatible external AI clients to access commerce capabilities.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    U[User]

    subgraph CLIENT["Client Layer"]
        WEB["React 19 Web Application"]
        EXT["External MCP-Compatible Clients"]
    end

    subgraph AI["AI Orchestration Layer"]
        AGENT["Genie AI Agent"]
        GEMINI["Google Gemini Interactions API"]
        GATE["Tool Execution & Confirmation Gate"]
    end

    subgraph MCP["MCP Integration Layer"]
        SERVER["Remote MCP Server"]
        TRANSPORT["Streamable HTTP Transport"]
    end

    subgraph BACKEND["Application & Commerce Layer"]
        AUTH["Authentication & Authorization"]
        COMMERCE["Commerce Service"]
        GUARD["Guardrails & Pricing"]
        ORDER["Order Lifecycle & Simulator"]
        EVENTS["Server-Sent Events"]
    end

    subgraph DATA["Persistence Layer"]
        DB[("PostgreSQL")]
        ORM["Drizzle ORM"]
    end

    U --> WEB
    WEB --> AGENT
    AGENT <--> GEMINI
    AGENT --> GATE
    GATE --> COMMERCE

    EXT --> TRANSPORT
    TRANSPORT --> SERVER
    SERVER --> AUTH
    SERVER --> COMMERCE

    COMMERCE --> GUARD
    COMMERCE --> ORDER
    ORDER --> EVENTS

    AUTH --> DB
    COMMERCE --> ORM
    GUARD --> ORM
    ORDER --> ORM
    ORM --> DB
```

### Architecture Explanation

The architecture consists of six primary layers:

| Layer | Responsibility |
|---|---|
| Client Layer | Provides the user interface and external MCP client connectivity. |
| AI Orchestration Layer | Interprets natural-language requests and coordinates tool execution. |
| MCP Integration Layer | Exposes commerce capabilities through standardized MCP tools. |
| Authentication Layer | Verifies identities and enforces user-specific access. |
| Commerce Layer | Implements restaurant discovery, cart management, pricing, and order execution. |
| Persistence Layer | Stores application data using PostgreSQL and Drizzle ORM. |

The AI agent does not directly modify database records. All commerce operations pass through the application services and their validation rules.

---

## 3. Component Boundaries

### 3.1 Database Layer

**Location:** `src/db/`

The database layer provides persistent storage using PostgreSQL and Drizzle ORM.

The schema is normalized around the application's primary business entities.

#### Core Database Entities

| Entity | Responsibility |
|---|---|
| `users` | User identity and account information. |
| `user_profiles` | User-specific profile information. |
| `addresses` | User delivery addresses. |
| `restaurants` | Restaurant information and availability. |
| `dishes` | Restaurant menu items and associated details. |
| `carts` | User shopping carts. |
| `cart_items` | Individual items within shopping carts. |
| `order_confirmations` | Temporary order confirmation records. |
| `orders` | Placed order records. |
| `order_items` | Individual items associated with orders. |
| `order_status_history` | Historical order status transitions. |
| `conversations` | User conversation records. |
| `messages` | Individual conversational messages. |

#### Logical Data Relationship Diagram

```mermaid
erDiagram
    USERS ||--o| USER_PROFILES : has
    USERS ||--o{ ADDRESSES : maintains
    USERS ||--o{ CARTS : owns
    USERS ||--o{ ORDERS : places
    USERS ||--o{ CONVERSATIONS : participates

    RESTAURANTS ||--o{ DISHES : offers
    RESTAURANTS ||--o{ CARTS : associated_with
    RESTAURANTS ||--o{ ORDERS : receives

    CARTS ||--o{ CART_ITEMS : contains
    DISHES ||--o{ CART_ITEMS : selected_as

    CARTS ||--o{ ORDER_CONFIRMATIONS : generates
    ORDERS ||--o{ ORDER_ITEMS : contains
    DISHES ||--o{ ORDER_ITEMS : references

    ORDERS ||--o{ ORDER_STATUS_HISTORY : records

    CONVERSATIONS ||--o{ MESSAGES : contains
```

*This diagram represents the logical entity relationships. Consult the Drizzle schema for the exact foreign keys, cardinalities, and constraints.*

#### Database Connection Management

The application uses discrete PostgreSQL configuration variables:

- `SQL_HOST`
- `SQL_USER`
- `SQL_PASSWORD`
- `SQL_DB_NAME`

Database connections are managed using `pg.Pool`.

The application avoids startup database probes, keeping connection initialization separate from unnecessary startup validation queries.

---

### 3.2 Authentication Layer

**Location:** `src/server/auth.ts`

Twiggy Genie supports two authentication mechanisms through a unified Bearer-token verification layer.

#### Authentication Methods

**1. Firebase ID Token Authentication**

- Supports Google OAuth-based sign-in.
- Uses `firebase-admin` for server-side token verification.
- Validates Firebase identity tokens before granting access.

**2. Server-Signed JWT Authentication**

- Supports email/password registration and login.
- Passwords are processed using `bcryptjs`.
- Server-issued JWTs authenticate subsequent requests.

**3. Evaluation Authentication**

The application provides:

`POST /api/eval/token`

This endpoint provisions temporary evaluation accounts and returns authentication credentials for isolated testing.

#### Authorization Strategy

Authenticated requests are associated with:

`req.authUser.userId`

Every authenticated route scopes user-specific queries to the authenticated user ID.

This prevents one user from accessing another user's private commerce data through authenticated application operations.

---

### 3.3 Guardrail and Pricing Layer

**Locations:**

- `src/server/guardrails.ts`
- `src/server/eta.ts`

This layer contains deterministic validation and pricing logic.

Its purpose is to ensure that commerce operations follow server-enforced rules regardless of the AI-generated request.

#### Guardrail Responsibilities

- Dietary restriction validation.
- Allergen conflict prevention.
- Cart item validation.
- Restaurant availability checks.
- Order preview validation.
- Untrusted restaurant-description isolation.

The safety validators execute inside `addToCart` and `previewOrder`.

#### Prompt-Injection Protection

Restaurant descriptions and other untrusted text are treated as untrusted data.

A prompt-injection detector wraps untrusted restaurant-description strings before they are returned to MCP clients or Gemini.

This helps prevent external content from being interpreted as trusted instructions.

#### ETA and Delivery Fee Calculation

Twiggy Genie uses the Haversine formula to calculate geographic distance.

The delivery estimate is derived using:

```text
Travel Time = Distance / Delivery Speed

ETA = Preparation Time + Travel Time
```

The delivery fee is calculated using deterministic backend logic.

This keeps pricing and delivery estimates separate from probabilistic AI reasoning.

---

### 3.4 Commerce and Order Lifecycle Layer

**Locations:**

- `src/server/commerce.ts`
- `src/server/simulator.ts`
- `src/server/events.ts`

This layer implements the platform's core business operations.

#### Order Preview and Confirmation

Before an order is placed, the application generates a canonical representation of the cart.

A SHA-256 hash is calculated:

```text
cartHash = SHA256(canonical_cart)
```

The backend then creates a cryptographically generated confirmation token:

```text
conf_<hex>
```

The confirmation record has a 10-minute time-to-live.

#### Order Placement Validation

The `placeOrder` operation validates:

1. Confirmation ownership.
2. Confirmation expiration.
3. Single-use token status.
4. Restaurant open status.
5. Cart integrity.
6. Explicit approval for orders exceeding ₹2,000.

The confirmation must satisfy:

```text
usedAt IS NULL
```

The cart hash is recalculated and compared against the canonical hash stored during order preview.

This prevents a previously approved order from being executed against a modified cart.

#### Transaction Safety

Order placement is performed inside a PostgreSQL transaction.

This ensures that confirmation validation, consumption, and order creation are handled as a controlled database operation.

#### Order State Machine

```mermaid
stateDiagram-v2
    [*] --> PLACED

    PLACED --> ACCEPTED
    ACCEPTED --> PREPARING
    PREPARING --> OUT_FOR_DELIVERY
    OUT_FOR_DELIVERY --> DELIVERED

    PLACED --> CANCELLED
    ACCEPTED --> CANCELLED

    DELIVERED --> [*]
    CANCELLED --> [*]
```

Only valid state transitions are accepted by the order lifecycle implementation.

Cancellation is permitted from:

- `PLACED`
- `ACCEPTED`

The simulator advances order status through the defined workflow.

#### Real-Time Order Events

The events layer uses Server-Sent Events (SSE) to broadcast order status updates to connected clients.

This provides a real-time communication channel for order progress without requiring continuous polling.

---

### 3.5 Remote MCP Server

**Location:** `src/server/mcp.ts`

Twiggy Genie exposes its commerce functionality using the official Model Context Protocol SDK.

#### MCP Components

- `McpServer`
- `StreamableHTTPServerTransport`

#### Remote Endpoint

```http
POST /mcp
```

The MCP server exposes structured tools that allow external MCP-compatible clients to interact with the commerce backend.

#### Shared Execution Function

```typescript
executeMcpTool(userId, name, args)
```

This function is shared directly with the Genie AI Agent.

Consequently, both the built-in assistant and external MCP clients use the same commerce execution logic.

#### Exposed MCP Tools

| Tool | Description |
|---|---|
| `search_restaurants` | Searches available restaurants using supported filters. |
| `get_menu` | Retrieves menu information for a restaurant. |
| `add_to_cart` | Adds validated dishes to a user's cart. |
| `view_cart` | Retrieves the authenticated user's cart. |
| `preview_order` | Calculates and previews an order before confirmation. |
| `place_order` | Executes a validated, confirmed order. |
| `track_order` | Retrieves order progress. |
| `cancel_order` | Cancels an eligible order. |

All tools operate within the authenticated user's context.

---

### 3.6 Genie AI Agent

**Location:** `src/server/agent.ts`

The Genie AI Agent provides the conversational intelligence layer.

#### AI Integration

The agent uses:

- `@google/genai`
- Gemini Interactions API
- `ai.interactions.create`
- `gemini-helium`

Function declarations mirror the eight MCP commerce tools.

#### Agent Responsibilities

1. Interpret user messages.
2. Identify the requested commerce operation.
3. Select the appropriate tool.
4. Execute the tool through the shared backend interface.
5. Process the result.
6. Generate a conversational response.

#### Order Confirmation Gate

The agent enforces a hard orchestration rule:

`place_order` cannot execute without explicit user confirmation.

Confirmation may be provided through:

- Explicit confirmation in the user's conversation turn.
- The UI order confirmation button.

This creates a separation between AI intent interpretation and actual commerce execution.

The backend independently enforces its confirmation-token validation, so the AI orchestration gate is not the only security boundary.

---

### 3.7 Web Application

**Location:** `src/`

The frontend is built using React 19 and Vite.

#### Technology Components

| Technology | Purpose |
|---|---|
| React 19 | Component-based user interface. |
| Vite | Development server and build tooling. |
| TypeScript | Type safety. |
| Tailwind CSS v4 | Utility-first styling. |
| Framer Motion | UI animations and transitions. |
| Lucide Icons | Interface iconography. |

#### Frontend Responsibilities

- Conversational Genie interface.
- User interaction and navigation.
- Restaurant and menu presentation.
- Cart management interface.
- Order confirmation interactions.
- Order status presentation.
- Authentication-related interactions.

The frontend communicates with the backend through application endpoints and the configured AI interaction workflow.

---

## 4. End-to-End Data Flow

### 4.1 Restaurant Discovery

```mermaid
sequenceDiagram
    actor User
    participant UI as React Application
    participant Agent as Genie AI Agent
    participant Gemini as Gemini API
    participant Commerce as Commerce Service
    participant DB as PostgreSQL

    User->>UI: Request restaurant recommendations
    UI->>Agent: Submit user message
    Agent->>Gemini: Interpret request
    Gemini-->>Agent: Tool selection
    Agent->>Commerce: search_restaurants
    Commerce->>DB: Retrieve matching restaurants
    DB-->>Commerce: Restaurant records
    Commerce-->>Agent: Structured results
    Agent-->>UI: Conversational response
    UI-->>User: Display restaurants
```

### 4.2 Food Ordering

```mermaid
sequenceDiagram
    actor User
    participant Agent as Genie AI Agent
    participant Commerce as Commerce Service
    participant Guard as Guardrails
    participant DB as PostgreSQL

    User->>Agent: Add selected dishes
    Agent->>Commerce: add_to_cart
    Commerce->>Guard: Validate restrictions
    Guard-->>Commerce: Validation result
    Commerce->>DB: Update cart
    DB-->>Commerce: Updated cart

    User->>Agent: Request order preview
    Agent->>Commerce: preview_order
    Commerce->>Guard: Validate and calculate
    Guard-->>Commerce: Validated order
    Commerce->>DB: Save confirmation record
    DB-->>Commerce: Confirmation token

    Commerce-->>Agent: Order preview
    Agent-->>User: Request confirmation

    User->>Agent: Explicitly confirm order
    Agent->>Commerce: place_order
    Commerce->>DB: Validate and execute transaction
    DB-->>Commerce: Order created

    Commerce-->>Agent: Order confirmation
    Agent-->>User: Display order details
```

---

## 5. API and Integration Boundaries

The following endpoints are important integration boundaries.

| Endpoint | Method | Purpose |
|---|---|---|
| `/mcp` | POST | Remote MCP communication. |
| `/api/eval/token` | POST | Evaluation account and token provisioning. |

The MCP endpoint supports Streamable HTTP transport.

The evaluation endpoint provides an isolated authenticated context for testing.

Other application routes are maintained within the server implementation.

---

## 6. Security Architecture

Twiggy Genie applies security controls across authentication, data access, AI orchestration, and commerce execution.

| Security Area | Implementation |
|---|---|
| Identity Verification | Firebase ID tokens and server-signed JWTs. |
| Password Protection | bcryptjs password hashing. |
| Authorization | User-specific query scoping. |
| Data Isolation | Authenticated user ID enforcement. |
| Cart Integrity | Canonical SHA-256 cart hashing. |
| Order Confirmation | Cryptographically generated confirmation tokens. |
| Confirmation Expiry | 10-minute TTL. |
| Replay Prevention | Single-use confirmation validation. |
| Transaction Safety | PostgreSQL transactions. |
| Dietary Safety | Deterministic backend validators. |
| Prompt Injection | Untrusted restaurant-description isolation. |
| High-Value Orders | Explicit approval above ₹2,000. |

### Security Design Principle

The AI agent is not treated as a trusted authority for executing commerce operations.

All sensitive operations are validated by the backend before database state is changed.

---

## 7. Technical Trade-offs and Design Decisions

| Design Decision | Benefit | Trade-off |
|---|---|---|
| Gemini Interactions API | Natural-language understanding and tool orchestration. | External model availability and latency dependencies. |
| Model Context Protocol | Standardized interface for external AI clients. | Requires authentication and protocol compatibility. |
| Shared Commerce Service | Consistent business rules across interfaces. | Requires careful service boundary design. |
| PostgreSQL | Relational integrity and transactional execution. | Requires database infrastructure and connection management. |
| Drizzle ORM | Typed database operations and schema management. | Requires ORM-specific schema and migration knowledge. |
| Deterministic Guardrails | Predictable security and validation behavior. | Additional backend validation complexity. |
| SHA-256 Cart Hash | Detects changes to a previously previewed cart. | Requires canonical cart serialization. |
| Single-use Confirmation Tokens | Prevents reuse of an approved confirmation. | Introduces token lifecycle and expiration management. |
| Server-Sent Events | Efficient server-to-client status updates. | Primarily supports one-way event communication. |
| Order Simulator | Enables repeatable order lifecycle demonstrations. | Does not replace integration with a real delivery network. |
| Haversine ETA | Lightweight and deterministic distance calculation. | Does not model live traffic or actual road routing. |

---

## 8. Scalability and Future Architecture Improvements

The existing component boundaries provide a foundation for future improvements.

Potential enhancements include:

- Redis-based caching for frequently requested restaurant and menu information.
- Background job processing for order simulations and notifications.
- WebSocket support where bidirectional real-time communication is needed.
- Distributed rate limiting for authentication and MCP endpoints.
- Observability using structured logs, metrics, and tracing.
- Production delivery-provider integrations.
- Advanced recommendation and personalization services.
- Database indexing and query optimization as the dataset grows.

These are potential improvements rather than claims about existing implementation.

---

## 9. Repository Component Map

| Component | Source Location |
|---|---|
| Database Layer | `src/db/` |
| Authentication | `src/server/auth.ts` |
| Guardrails | `src/server/guardrails.ts` |
| ETA and Pricing | `src/server/eta.ts` |
| Commerce Operations | `src/server/commerce.ts` |
| Order Simulation | `src/server/simulator.ts` |
| Real-Time Events | `src/server/events.ts` |
| Remote MCP Server | `src/server/mcp.ts` |
| Genie AI Agent | `src/server/agent.ts` |
| Web Application | `src/` |

---

## 10. Conclusion

Twiggy Genie demonstrates how conversational AI can be connected to controlled real-world commerce workflows using the Model Context Protocol.

Its architecture combines:

- Agentic AI orchestration.
- Shared MCP-based tool execution.
- Structured relational persistence.
- Deterministic commerce guardrails.
- Secure order confirmation.
- Transactional order execution.
- Real-time order status communication.

The central architectural principle is:

**AI interprets the request. The backend validates the action. The database records the result.**

This separation makes Twiggy Genie more than a conversational food recommendation interface. It establishes a structured foundation for AI-assisted commerce execution.
