"use client";
import { useState } from "react";
import DataTable from "@/components/DataTable";
import TableAction from "@/components/TableAction";
import { Pencil, PlugZap, Trash2 } from "lucide-react";

const providers = { openrouter: "OpenRouter", groq: "Groq", gemini: "Google Gemini", openai: "OpenAI", ollama: "Ollama", other: "Other" };
export default function ModelsTable({ models, search, setSearch, isLoading, error, onRefresh, isRefreshing, onEdit, onDelete }) {
  const [tests, setTests] = useState({});
  async function testConnection(item) {
    setTests((previous) => ({ ...previous, [item._id]: { pending: true } }));
    try {
      const response = await fetch("/api/protected/models/test", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item._id, name: item.name, provider: item.provider, model: item.model, baseUrl: item.baseUrl || "" }),
      });
      const data = await response.json();
      setTests((previous) => ({ ...previous, [item._id]: { ok: response.ok, message: data.message || "Unable to test connection." } }));
    } catch {
      setTests((previous) => ({ ...previous, [item._id]: { ok: false, message: "Unable to test connection." } }));
    }
  }
  const filtered = models.filter((item) => [item.name, item.provider, item.model].some((value) => value?.toLowerCase().includes(search.trim().toLowerCase())));
  const columns = [
    { key: "name", label: "Name", render: (item) => <span className="text-sm font-semibold">{item.name}</span> },
    { key: "provider", label: "Provider", render: (item) => <span className="text-sm text-[#6B6A64]">{providers[item.provider] || item.provider}</span> },
    { key: "model", label: "Model", render: (item) => <span className="break-all text-sm text-[#6B6A64]">{item.model}</span> },
    { key: "actions", label: "Actions", render: (item) => <div className="text-sm"><div className="flex flex-wrap gap-2"><TableAction icon={PlugZap} disabled={tests[item._id]?.pending} onClick={() => testConnection(item)}>{tests[item._id]?.pending ? "Testing…" : "Test"}</TableAction><TableAction icon={Pencil} onClick={() => onEdit(item)}>Edit</TableAction><TableAction icon={Trash2} danger onClick={() => onDelete(item)}>Delete</TableAction></div>{tests[item._id]?.message && <p role="status" className={`mt-2 ${tests[item._id].ok ? "text-green-700" : "text-red-700"}`}>{tests[item._id].message}</p>}</div> },
  ];
  return <DataTable columns={columns} data={filtered} getRowId={(item) => item._id} isLoading={isLoading} error={error} searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search models..." onRefresh={onRefresh} isRefreshing={isRefreshing} recordLabel="models" totalRecords={models.length} emptyState={<div className="px-6 py-16 text-center text-sm text-[#6B6A64]">{search ? "No matching models." : "No models yet. Add one to get started."}</div>} />;
}
