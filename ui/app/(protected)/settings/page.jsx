"use client";
import { useEffect, useState } from "react";
import { Plus, Server } from "lucide-react";
import Navbar from "@/components/Navbar";
import ModelForm from "@/components/settings/ModelForm";
import ModelsTable from "@/components/settings/ModelsTable";

export default function SettingsPage() {
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  async function load(refresh = false) {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError("");
    try { const response = await fetch("/api/protected/models", { cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.message); setModels(data.models || []); }
    catch (error) { setError(error.message || "Unable to load models."); }
    finally { setLoading(false); setRefreshing(false); }
  }
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, []);
  async function remove(model) {
    if (!window.confirm(`Delete "${model.name}"?`)) return;
    setError("");
    try { const response = await fetch(`/api/protected/models/${model._id}`, { method: "DELETE" }); const data = await response.json(); if (!response.ok) throw new Error(data.message); setModels((items) => items.filter((item) => item._id !== model._id)); }
    catch (error) { setError(error.message || "Unable to delete model."); }
  }
  function saved(model) { setModels((items) => editing ? items.map((item) => item._id === model._id ? model : item) : [model, ...items]); setFormOpen(false); }
  return <main className="min-h-screen bg-[#F3F0E8] text-[#171717]"><Navbar /><div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-7 lg:px-10">
    <div className="border-b border-[#D8D5CC] pb-7"><h1 className="text-[38px] font-bold leading-none tracking-[-0.045em] sm:text-[46px]">Settings</h1><p className="mt-4 text-sm text-[#6B6A64]">Manage your workspace preferences.</p></div>
    <div className="mt-6 flex flex-col gap-6 md:flex-row md:gap-10"><aside className="shrink-0 md:w-48"><p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#8F8C83]">Settings</p><div aria-current="page" className="flex items-center gap-2 rounded-md bg-[#E7E3D9] px-3 py-3 text-sm font-semibold"><Server className="h-4 w-4 text-[#E4572E]" /> Models</div></aside>
      <section className="min-w-0 flex-1"><div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-bold">Models</h2><p className="mt-2 text-sm text-[#6B6A64]">Configure models for your agents.</p></div><button type="button" onClick={() => { setEditing(null); setFormOpen(true); }} className="flex h-10 items-center gap-2 rounded-md bg-[#171717] px-4 text-sm font-semibold text-white hover:bg-[#E4572E]"><Plus className="h-4 w-4" /> Add model</button></div>
        {error && <p role="alert" className="mt-5 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <ModelsTable models={models} search={search} setSearch={setSearch} isLoading={loading} error={error} onRefresh={() => load(true)} isRefreshing={refreshing} onEdit={(model) => { setEditing(model); setFormOpen(true); }} onDelete={remove} />
      </section>
    </div></div>{formOpen && <ModelForm initial={editing} onClose={() => setFormOpen(false)} onSaved={saved} />}</main>;
}
