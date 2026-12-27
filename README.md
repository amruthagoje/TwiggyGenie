# Twiggy Genie: Order Food from Any AI Assistant, Over MCP

**Your cravings. Your rules. One AI food genie.**

Twiggy Genie is an AI-powered food ordering platform that enables users to discover restaurants, explore menus, manage carts, and place food orders through natural conversations with AI assistants.

Powered by the **Model Context Protocol (MCP)**, Twiggy Genie connects its food commerce backend with AI assistants such as Genie AI, ChatGPT, and Claude, allowing users to interact with food ordering services using natural language.

Instead of manually browsing through multiple menus, users can simply describe what they want, and the AI assistant helps them find food that matches their dietary preferences, allergies, budget, and delivery requirements.

---

## ✨ Key Features

### 🤖 AI-Powered Food Ordering
- Natural-language food discovery and ordering.
- Integrated AI assistant selector for Genie AI, ChatGPT, and Claude.
- Conversational recommendations based on user preferences.
- Multi-turn conversations for modifying orders.
- Context-aware food suggestions.

### 🔌 Model Context Protocol (MCP)
- Remote MCP server using Streamable HTTP.
- Bearer-token-based authentication.
- Standardized tools for food commerce operations.
- Integration with MCP-compatible AI clients.
- Shared commerce operations across AI experiences.

### 🍕 Food Discovery and Commerce
- Search restaurants using cuisine, price, rating, and delivery ETA.
- Explore restaurant menus and food items.
- Filter dishes based on dietary preferences.
- Add, update, and remove cart items.
- Preview orders before placing them.
- Track and cancel orders.

### 🛡️ Security and Smart Guardrails
- Secure user authentication.
- User-specific carts and orders.
- Dietary restriction enforcement.
- Allergen-aware food recommendations.
- Budget validation.
- Protection against prompt injection in restaurant data.
- Backend-enforced order confirmation.

### 📦 Order Management
- Order preview with a confirmation ID.
- Explicit confirmation before order placement.
- Order lifecycle simulation:
  - PLACED
  - ACCEPTED
  - PREPARING
  - OUT_FOR_DELIVERY
  - DELIVERED
- Order tracking and cancellation.

---

## 🏗️ System Architecture

Twiggy Genie consists of three main components:

1. **Twiggy Commerce API** – Manages restaurants, menus, users, carts, and orders.
2. **Twiggy MCP Server** – Exposes commerce functionality as authenticated MCP tools.
3. **Genie Web Application** – Provides a conversational interface for AI-powered food ordering.

### Architecture Overview

```mermaid
flowchart TD
    A[User] --> B[AI Assistant]
    B --> C{AI Experience}
    C --> D[Genie Web App]
    C --> E[ChatGPT]
    C --> F[Claude]

    D --> G[AI Agent]
    G --> H[Shared Commerce Operations]

    E --> I[MCP Server]
    F --> I

    I --> H
    H --> J[Twiggy Commerce API]
    J --> K[(Database)]
    J --> L[Order Status Simulator]
```

The Genie application and external MCP clients can access the same commerce operations. External clients communicate through the remote MCP server.

---

## 🔧 MCP Tools

Twiggy Genie exposes eight core MCP tools:

| Tool | Description |
|---|---|
| `search_restaurants` | Search restaurants using filters and preferences. |
| `get_menu` | Retrieve restaurant menus and available dishes. |
| `add_to_cart` | Add food items to the user's cart. |
| `view_cart` | View the current user's cart. |
| `preview_order` | Generate an order preview and confirmation ID. |
| `place_order` | Place an order using a valid confirmation ID. |
| `track_order` | Retrieve the current order status. |
| `cancel_order` | Cancel an eligible order. |

### Order Confirmation Flow

```mermaid
sequenceDiagram
    participant U as User
    participant AI as AI Assistant
    participant MCP as MCP Server
    participant API as Commerce API

    U->>AI: Request food
    AI->>MCP: Search restaurants
    MCP->>API: Retrieve matching restaurants
    API-->>AI: Restaurant results
    AI->>MCP: Add items to cart
    MCP->>API: Update cart
    AI->>MCP: Preview order
    MCP->>API: Validate cart and generate confirmation ID
    API-->>AI: Order preview
    AI-->>U: Display order summary
    U->>AI: Explicit confirmation
    AI->>MCP: Place order with confirmation ID
    MCP->>API: Validate and place order
    API-->>U: Order confirmation
```

A confirmation ID is validated by the backend and is associated with the user, cart snapshot, and order total. It is time-limited and single-use.

---

## 🛠️ Technology Stack

Update this section to match the packages and services actually used in your repository.

| Layer | Technology |
|---|---|
| Frontend | React / Next.js |
| Language | TypeScript / JavaScript |
| Styling | Tailwind CSS |
| Backend | Node.js |
| MCP Integration | Official Model Context Protocol SDK |
| AI Providers | OpenAI / Anthropic |
| Communication | Streamable HTTP / SSE |
| Authentication | Token-based authentication |
| Data Storage | Project-configured database |
| Deployment | Netlify / Backend Hosting Platform |

---

## 📂 Project Structure

```text
twiggy-genie/
│
├── public/
├── src/
│   ├── components/
│   ├── pages/
│   ├── services/
│   └── ...
│
├── data/
│   ├── restaurants/
│   └── dishes/
│
├── server/
│   ├── server.js
│   ├── providers.js
│   └── ...
│
├── tests/
├── scripts/
│
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── ARCHITECTURE.md
└── SECURITY.md
```

*Adjust the directory structure above to reflect the actual repository.*

---

## 🚀 Getting Started

### Prerequisites

Make sure you have installed:

- Node.js (LTS version)
- npm
- Git
- An OpenAI API key (if using ChatGPT integration)
- An Anthropic API key (if using Claude integration)

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/twiggy-genie.git
```

```bash
cd twiggy-genie
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the appropriate backend project directory.

```env
OPENAI_API_KEY=your_openai_api_key
ANTHROPIC_API_KEY=your_anthropic_api_key

NODE_ENV=development
PORT=3001
```

Add any additional variables required by your actual application, such as database URLs, authentication secrets, and frontend origins.

**Important:** Never commit your `.env` file or expose API keys in frontend code.

### 4. Start the Application

Use the scripts defined in your `package.json`.

```bash
npm run dev
```

If frontend and backend run separately, start each using its respective development command.

---

## 🔑 Evaluation Test Token

Twiggy Genie provides an evaluation-token endpoint for creating a fresh user profile.

**Endpoint:**

```http
POST /api/eval/token
Content-Type: application/json
```

**Example request:**

```json
{
  "diet": "veg",
  "allergens": ["peanuts"],
  "city": "Nagpur",
  "budget": 500
}
```

**Example response:**

```json
{
  "token": "YOUR_GENERATED_TOKEN"
}
```

Use the returned token as a bearer token when connecting to the MCP server.

---

## 🔌 Connecting to the MCP Server

**MCP Endpoint:**

```text
https://YOUR_BACKEND_DOMAIN/mcp
```

**Transport:** Streamable HTTP

**Authentication:**

```http
Authorization: Bearer YOUR_EVALUATION_TOKEN
```

### MCP Inspector

Start the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
```

Configure the connection with:

- Transport: Streamable HTTP
- URL: `https://YOUR_BACKEND_DOMAIN/mcp`
- Authorization: Bearer token generated using `/api/eval/token`

Connect and inspect the eight available MCP tools.

---

## 🧪 Testing and Evaluation

Run the available project tests:

```bash
npm test
```

Run the evaluation script:

```bash
npm run eval
```

The evaluation suite is designed to test food-ordering scenarios, including:

- Restaurant and menu discovery.
- Dietary preference matching.
- Allergen restrictions.
- Budget constraints.
- Cart modifications.
- Order preview and confirmation.
- Prompt-injection handling.
- Order tracking and cancellation.

Evaluation metrics should include task success rate, constraint violations, average tool calls, latency, and API cost.

Refer to the actual evaluation output for verified results.

---

## 🔐 Security

Twiggy Genie follows important security practices:

- API keys are stored in backend environment variables.
- User authentication is required for protected commerce operations.
- Carts and orders are isolated by user.
- Dietary and allergen restrictions are enforced by backend logic.
- Order placement requires a valid confirmation ID.
- Restaurant descriptions are treated as untrusted data.
- Sensitive credentials must never be committed to GitHub.

For additional information, see [SECURITY.md](SECURITY.md).

---

## 🌐 Deployment

The application can be deployed using separate frontend and backend hosting services.

**Frontend:** Netlify

**Backend and MCP Server:** Render or another suitable backend hosting provider.

Configure production environment variables directly through the respective hosting dashboards.

Ensure that:
- The backend is accessible through HTTPS.
- The MCP endpoint is publicly reachable.
- CORS allows the deployed frontend origin.
- Database persistence is configured.
- API keys remain server-side.

---

## 🔮 Future Enhancements

- Voice-based food ordering.
- Improved multilingual and Hinglish conversations.
- Group food ordering through shared links.
- Personalized recommendations using order history.
- Time-of-day and weather-based food suggestions.
- Enhanced real-time order tracking.

---

## 🎯 Project Objective

The goal of Twiggy Genie is to make food ordering more accessible through conversational AI.

By combining a commerce backend, the Model Context Protocol, and AI-powered interactions, Twiggy Genie demonstrates how traditional food delivery services can become accessible to multiple AI assistants through a standardized tool interface.

**One food platform. Multiple AI assistants. A smarter ordering experience.**

---

## 👩‍💻 Author

**Amrutha Goje**

Computer Engineering Student | Full Stack Developer | AI Enthusiast

- GitHub: [@amruthagoje](https://github.com/amruthagoje)
- LinkedIn: [Amrutha Goje](https://www.linkedin.com/in/amrutha-goje/)
