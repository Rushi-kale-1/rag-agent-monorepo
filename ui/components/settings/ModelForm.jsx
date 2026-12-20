"use client";
import { useState } from "react";
import { X } from "lucide-react";

const inputClass = "mt-2 h-11 w-full rounded-md border border-[#D8D5CC] bg-white px-3 text-sm outline-none focus:border-[#E4572E]";
export default function ModelForm({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({ name: initial?.name || "", provider: initial?.provider || "openrouter", model: initial?.model || "", baseUrl: initial?.baseUrl || "", apiKey: "", clearApiKey: false });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  function change(event) { const { name, value, type, checked } = event.target; setForm((previous) => ({ ...previous, [name]: type === "checkbox" ? checked : value })); }
  async function submit(event) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const response = await fetch(initial ? `/api/protected/models/${initial._id}` : "/api/protected/models", { method: initial ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save model.");
      onSaved(data.model);
    } catch (error) { setError(error.message || "Unable to save model."); } finally { setSaving(false); }
  }
  return <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="model-form-title" className="flex h-full w-full max-w-[480px] flex-col bg-[#FAF9F5] shadow-xl">
      <div className="flex items-start justify-between border-b border-[#D8D5CC] p-6"><div><h2 id="model-form-title" className="text-2xl font-bold">{initial ? "Edit model" : "Add model"}</h2><p className="mt-2 text-sm text-[#6B6A64]">Save a configuration to use across your agents.</p></div><button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="rounded p-2 hover:bg-[#F3F0E8]"><X className="h-5 w-5" /></button></div>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col"><div className="flex-1 space-y-5 overflow-y-auto p-6">
        {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <label className="block text-sm font-medium">Configuration name<input className={inputClass} name="name" value={form.name} onChange={change} placeholder="e.g. Free research model" required maxLength={100} /></label>
        <label className="block text-sm font-medium">Provider<select className={inputClass} name="provider" value={form.provider} onChange={change}><option value="openrouter">OpenRouter</option><option value="groq">Groq</option><option value="gemini">Google Gemini</option><option value="openai">OpenAI</option><option value="ollama">Ollama</option><option value="other">Other</option></select></label>
        <label className="block text-sm font-medium">Model name<input className={inputClass} name="model" value={form.model} onChange={change} placeholder={form.provider === "openrouter" ? "e.g. openrouter/free" : "e.g. llama3.2"} required maxLength={200} /></label>
        <label className="block text-sm font-medium">API URL <span className="font-normal text-[#6B6A64]">(optional)</span><input className={inputClass} type="url" name="baseUrl" value={form.baseUrl} onChange={change} placeholder="https://..." maxLength={500} /></label>
        <label className="block text-sm font-medium">API key <span className="font-normal text-[#6B6A64]">(optional)</span><input className={inputClass} type="password" name="apiKey" value={form.apiKey} onChange={change} placeholder={initial?.hasApiKey ? "Leave blank to keep the saved key" : "Enter your API key"} autoComplete="off" maxLength={4096} /></label>
        {initial?.hasApiKey && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="clearApiKey" checked={form.clearApiKey} onChange={change} /> Remove saved API key</label>}
        <p className="text-xs leading-5 text-[#6B6A64]">Keys are encrypted on the server. A model configuration does not make API calls until an agent runtime is connected.</p>
      </div><div className="flex justify-end gap-3 border-t border-[#D8D5CC] p-5"><button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-md border border-[#D8D5CC] px-4 text-sm">Cancel</button><button type="submit" disabled={saving} className="h-10 rounded-md bg-[#171717] px-4 text-sm font-semibold text-white hover:bg-[#E4572E] disabled:opacity-50">{saving ? "Saving..." : "Save model"}</button></div></form>
    </section>
  </div>;
}
