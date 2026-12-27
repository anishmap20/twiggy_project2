import { useEffect, useState } from "react";
import { Check, Copy, Cpu, KeyRound, ShieldCheck, Wrench } from "lucide-react";
import type { McpToolInfo, UserProfile } from "../types";
import { twiggyApi } from "../api";

interface McpStudioViewProps {
  token: string;
  user: UserProfile;
}

export function McpStudioView({ token, user }: McpStudioViewProps) {
  const [tools, setTools] = useState<McpToolInfo[]>([]);
  const [mcpUrl, setMcpUrl] = useState("http://localhost:3002/mcp");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    twiggyApi
      .getMcpTools(token)
      .then((res) => {
        setTools(res.tools);
        setMcpUrl(res.mcpUrl);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  const copy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const curlSnippet = `curl -X POST ${mcpUrl} \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -H "Authorization: Bearer ${token}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl-test","version":"1.0"}}}'`;

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-[32px] text-white leading-tight">
          Twiggy <span className="text-[#ff7a00]">MCP Studio</span>
        </h1>
        <p className="text-[13.5px] text-[#9b9890] mt-1">
          Connect Claude, ChatGPT, Gemini, or any Streamable HTTP MCP client using {user.name}’s scoped Bearer token.
        </p>
      </div>

      {/* Endpoint & Token */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl border border-white/10 bg-[#232320] p-5 space-y-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
            <Cpu className="h-4 w-4 text-[#ff7a00]" />
            Remote Streamable HTTP Endpoint
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-white/10 px-3.5 py-2.5">
            <code className="font-mono text-[13px] text-[#ffb066] truncate">{mcpUrl}</code>
            <button
              type="button"
              onClick={() => copy("url", mcpUrl)}
              className="text-[#b5b2aa] hover:text-white cursor-pointer shrink-0"
            >
              {copiedKey === "url" ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>
          <p className="text-[12px] text-[#9b9890] flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Per-user session isolation enforced — cross-user session hijack returns HTTP 403.
          </p>
        </div>

        <div className="rounded-3xl border border-white/10 bg-[#232320] p-5 space-y-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
            <KeyRound className="h-4 w-4 text-[#ff7a00]" />
            Active User Bearer Token ({user.email})
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-white/10 px-3.5 py-2.5">
            <code className="font-mono text-[13px] text-emerald-300 truncate">{token}</code>
            <button
              type="button"
              onClick={() => copy("token", token)}
              className="text-[#b5b2aa] hover:text-white cursor-pointer shrink-0"
            >
              {copiedKey === "token" ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>
          <p className="text-[12px] text-[#9b9890]">
            Bound to: <strong className="text-white">{user.city}</strong> ·{" "}
            <strong className="text-white capitalize">{user.diet.replace("_", " ")}</strong> ·{" "}
            Excludes:{" "}
            <strong className="text-white">
              {user.allergies.length ? user.allergies.join(", ") : "None"}
            </strong>
          </p>
        </div>
      </div>

      {/* Config Snippets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl border border-white/10 bg-[#232320] p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-[15px] text-white">
              Claude / ChatGPT / Gemini Config
            </h3>
            <button
              type="button"
              onClick={() => copy("claude", claudeConfig)}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-[11px] text-[#e6e4dd] hover:border-[#ff7a00] cursor-pointer"
            >
              {copiedKey === "claude" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              Copy JSON
            </button>
          </div>
          <pre className="rounded-2xl bg-black/40 border border-white/8 p-3.5 text-[11.5px] font-mono text-[#c8e6c9] overflow-x-auto">
            {claudeConfig}
          </pre>
        </div>

        <div className="rounded-3xl border border-white/10 bg-[#232320] p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-[15px] text-white">
              Direct Streamable HTTP Test (curl)
            </h3>
            <button
              type="button"
              onClick={() => copy("curl", curlSnippet)}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-[11px] text-[#e6e4dd] hover:border-[#ff7a00] cursor-pointer"
            >
              {copiedKey === "curl" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              Copy curl
            </button>
          </div>
          <pre className="rounded-2xl bg-black/40 border border-white/8 p-3.5 text-[11.5px] font-mono text-[#ffd0a6] overflow-x-auto whitespace-pre-wrap break-all">
            {curlSnippet}
          </pre>
        </div>
      </div>

      {/* Live MCP Tool Catalog */}
      <div className="rounded-3xl border border-white/10 bg-[#232320] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-[18px] text-white flex items-center gap-2">
            <Wrench className="h-4.5 w-4.5 text-[#ff7a00]" />
            Live MCP Tools ({tools.length})
          </h3>
          <span className="text-[11.5px] text-emerald-400">
            Fetched live via MCP `listTools()`
          </span>
        </div>

        {loading ? (
          <p className="text-[13px] text-[#9b9890]">Connecting to Twiggy MCP Server...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {tools.map((t) => (
              <div
                key={t.name}
                className="rounded-2xl border border-white/8 bg-[#1a1a18] p-3.5 space-y-1.5"
              >
                <div className="font-mono text-[13px] font-semibold text-[#ff9433]">
                  {t.name}
                </div>
                <p className="text-[12px] leading-relaxed text-[#a6a39a]">
                  {t.description}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
