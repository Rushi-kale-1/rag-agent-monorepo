"use client";
import DataTable from "@/components/DataTable";

const providers = { openrouter: "OpenRouter", groq: "Groq", gemini: "Google Gemini", openai: "OpenAI", ollama: "Ollama", other: "Other" };
export default function ModelsTable({ models, search, setSearch, isLoading, error, onRefresh, isRefreshing, onEdit, onDelete }) {
  const filtered = models.filter((item) => [item.name, item.provider, item.model].some((value) => value?.toLowerCase().includes(search.trim().toLowerCase())));
  const columns = [
    { key: "name", label: "Name", render: (item) => <span className="text-sm font-semibold">{item.name}</span> },
    { key: "provider", label: "Provider", render: (item) => <span className="text-sm text-[#6B6A64]">{providers[item.provider] || item.provider}</span> },
    { key: "model", label: "Model", render: (item) => <span className="break-all text-sm text-[#6B6A64]">{item.model}</span> },
    { key: "actions", label: "Actions", render: (item) => <div className="flex gap-3 text-sm"><button type="button" className="font-medium text-[#B44929] hover:underline" onClick={() => onEdit(item)}>Edit</button><button type="button" className="text-[#6B6A64] hover:text-[#B84A45]" onClick={() => onDelete(item)}>Delete</button></div> },
  ];
  return <DataTable columns={columns} data={filtered} getRowId={(item) => item._id} isLoading={isLoading} error={error} searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search models..." onRefresh={onRefresh} isRefreshing={isRefreshing} recordLabel="models" totalRecords={models.length} emptyState={<div className="px-6 py-16 text-center text-sm text-[#6B6A64]">{search ? "No matching models." : "No models yet. Add one to get started."}</div>} />;
}
