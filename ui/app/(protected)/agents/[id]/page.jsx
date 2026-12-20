"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import Navbar from "@/components/Navbar";
import AgentWorkspace from "@/components/agents/AgentWorkspace";

export default function AgentPage() {
  const { id } = useParams();
  return <AgentPageContent key={id} id={id} />;
}

function AgentPageContent({ id }) {
  const [agent, setAgent] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadAgent() {
      try {
        const response = await fetch("/api/protected/agents/" + id, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load agent.");
        setAgent(data.agent);
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message || "Unable to load agent.");
      }
    }
    void loadAgent();
    return () => controller.abort();
  }, [id]);

  return (
    <main className="min-h-screen bg-[#F3F0E8] text-[#171717]">
      <Navbar />
      {agent ? <AgentWorkspace agent={agent} onAgentUpdated={setAgent} /> : (
        <div className="mx-auto max-w-[1440px] px-5 py-8 sm:px-7 lg:px-10">
          <Link href="/agents" className="inline-flex items-center gap-2 text-sm text-[#6B6A64] hover:text-[#E4572E]"><ArrowLeft className="h-4 w-4" /> All agents</Link>
          {error ? <p role="alert" className="mt-8 text-sm text-[#B84A45]">{error}</p> : <p role="status" className="mt-8 flex items-center gap-2 text-sm text-[#6B6A64]"><Loader2 className="h-4 w-4 animate-spin" /> Loading agent…</p>}
        </div>
      )}
    </main>
  );
}
