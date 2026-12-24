const readline = require("readline");
const { contextFiles, runCopilot } = require("./copilot-core");

const serverInfo = {
  name: "revenue-companion",
  version: "1.0.0"
};

const tools = [
  {
    name: "revenue_chat",
    description: "Ask Revenue Companion a question using the repository's agents and skills automatically.",
    inputSchema: {
      type: "object",
      properties: {
        message: { type: "string", description: "The question or task to send to Revenue Companion." },
        history: {
          type: "array",
          description: "Optional recent conversation messages.",
          items: {
            type: "object",
            properties: {
              role: { type: "string", enum: ["user", "assistant"] },
              content: { type: "string" }
            },
            required: ["role", "content"]
          }
        },
        contextFiles: {
          type: "array",
          description: "Optional repository Markdown context files.",
          items: { type: "string" }
        }
      },
      required: ["message"]
    }
  },
  {
    name: "revenue_list_context",
    description: "List the repository agents and skills that Revenue Companion loads automatically.",
    inputSchema: { type: "object", properties: {} }
  }
];

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on("line", (line) => {
  if (!line.trim()) return;
  let request;
  try {
    request = JSON.parse(line);
  } catch (error) {
    writeError(null, -32700, "Invalid JSON.");
    return;
  }
  handleRequest(request).catch((error) => {
    if (request.id !== undefined) writeError(request.id, -32603, error.message);
  });
});

async function handleRequest(request) {
  if (request.method === "notifications/initialized" || request.method === "initialized") return;
  if (request.method === "initialize") {
    writeResult(request.id, {
      protocolVersion: request.params && request.params.protocolVersion || "2024-11-05",
      capabilities: { tools: {} },
      serverInfo
    });
    return;
  }
  if (request.method === "tools/list") {
    writeResult(request.id, { tools });
    return;
  }
  if (request.method === "tools/call") {
    const name = request.params && request.params.name;
    const args = request.params && request.params.arguments || {};
    if (name === "revenue_list_context") {
      writeResult(request.id, {
        content: [{ type: "text", text: contextFiles.join("\n") }]
      });
      return;
    }
    if (name === "revenue_chat") {
      const reply = await runCopilot(args, "MCP server");
      writeResult(request.id, { content: [{ type: "text", text: reply }] });
      return;
    }
    writeError(request.id, -32602, `Unknown tool: ${name}`);
    return;
  }
  if (request.id !== undefined) writeError(request.id, -32601, `Method not found: ${request.method}`);
}

function writeResult(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

function writeError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }) + "\n");
}
