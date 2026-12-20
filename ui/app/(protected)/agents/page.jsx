"use client";

// Protected workspace route: /agents

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bot,
  Check,
  Loader2,
  Plus,
  X,
} from "lucide-react";

import AgentGrid from "@/components/agents/AgentGrid";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";

export default function AgentsPage() {
  const [agents, setAgents] = useState([]);
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  /*
   * Add Agent
   */
  const [isAddAgentOpen, setIsAddAgentOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const [agentForm, setAgentForm] = useState({
    name: "",
    description: "",
  });

  const [formErrors, setFormErrors] = useState({});

  /*
   * Fetch agents
   */
  async function fetchAgents(refresh = false) {
    try {
      if (refresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      setError("");

      const response = await fetch(
        "/api/protected/agents",
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message ||
            "Unable to load agents."
        );
      }

      setAgents(
        Array.isArray(data.agents)
          ? data.agents
          : []
      );
    } catch (error) {
      console.error(
        "Failed to fetch agents:",
        error
      );

      setError(
        error.message ||
          "Unable to load agents."
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    const fetchTimer = window.setTimeout(() => {
      void fetchAgents();
    }, 0);

    return () => window.clearTimeout(fetchTimer);
  }, []);

  /*
   * Search
   */
  const filteredAgents = useMemo(() => {
    const query = search
      .trim()
      .toLowerCase();

    if (!query) {
      return agents;
    }

    return agents.filter((agent) => {
      const name =
        agent.name?.toLowerCase() || "";

      const description =
        agent.description?.toLowerCase() ||
        "";

      const model =
        agent.model?.toLowerCase() || "";

      return (
        name.includes(query) ||
        description.includes(query) ||
        model.includes(query)
      );
    });
  }, [agents, search]);

  /*
   * Form change
   */
  function handleAgentFormChange(e) {
    const { name, value } = e.target;

    setAgentForm((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (formErrors[name]) {
      setFormErrors((prev) => ({
        ...prev,
        [name]: "",
      }));
    }
  }

  /*
   * Open drawer
   */
  function openAddAgent() {
    setAgentForm({
      name: "",
      description: "",
    });

    setFormErrors({});
    setIsAddAgentOpen(true);
  }

  /*
   * Close drawer
   */
  function closeAddAgent() {
    if (isCreating) return;

    setIsAddAgentOpen(false);
    setFormErrors({});
  }

  /*
   * Validate
   */
  function validateAgentForm() {
    const errors = {};

    if (!agentForm.name.trim()) {
      errors.name = "Agent name is required.";
    }

    if (!agentForm.description.trim()) {
      errors.description =
        "Briefly describe what this agent does.";
    }

    return errors;
  }

  /*
   * Create agent
   */
  async function handleCreateAgent(e) {
    e.preventDefault();

    const errors = validateAgentForm();

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setIsCreating(true);
    setFormErrors({});

    try {
      const response = await fetch(
        "/api/protected/agents",
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: agentForm.name.trim(),
            description:
              agentForm.description.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        setFormErrors({
          form:
            data.message ||
            "Unable to create agent.",
        });

        return;
      }

      if (!data.agent?._id) throw new Error("Created agent is unavailable.");
      setIsAddAgentOpen(false);
      router.push("/agents/" + data.agent._id);
    } catch (error) {
      console.error(
        "Create agent error:",
        error
      );

      setFormErrors({
        form:
          "Network error. Please try again.",
      });
    } finally {
      setIsCreating(false);
    }
  }

  const emptyState = (
    <div className="px-6 py-16 text-center">
      <div className="mx-auto flex h-10 w-10 items-center justify-center border border-[#D8D5CC] bg-[#F3F0E8]">
        <Bot className="h-4 w-4 text-[#6B6A64]" strokeWidth={1.5} />
      </div>
      <p className="mt-4 text-[13px] font-semibold">
        {search ? "No matching agents" : "No agents yet"}
      </p>
      <p className="mx-auto mt-2 max-w-[360px] text-[11px] leading-5 text-[#6B6A64]">
        {search
          ? "Try a different search term."
          : "Create your first agent to get started."}
      </p>
      {!search && (
        <button
          type="button"
          onClick={openAddAgent}
          className="mt-5 inline-flex h-9 items-center gap-2 rounded-[6px] bg-[#171717] px-3.5 text-[11px] font-semibold text-[#FAF9F5] transition hover:bg-[#E4572E]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Agent
        </button>
      )}
    </div>
  );

  return (
    <main className="min-h-screen bg-[#F3F0E8] text-[#171717]">

      <Navbar />

      {/* =====================================================
          PAGE
      ====================================================== */}

      <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-7 lg:px-10">

        {/* =================================================
            HEADER
        ================================================== */}

        <section className="border-b border-[#D8D5CC] pb-7">

          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">

            <div>

              <h1 className="text-[38px] font-bold leading-none tracking-[-0.045em] sm:text-[46px]">
                Agents
              </h1>

              <p className="mt-4 max-w-[600px] text-[14px] leading-6 text-[#6B6A64]">
                Create agents and manage their files in one place.
              </p>

            </div>

            {/* =============================================
                ADD AGENT
            ============================================== */}

            <button
              type="button"
              onClick={openAddAgent}
              className="group flex h-10 shrink-0 items-center justify-center gap-2 rounded-[7px] bg-[#171717] px-4 text-[12px] font-semibold text-[#FAF9F5] transition hover:bg-[#E4572E]"
            >

              <Plus
                className="h-4 w-4"
                strokeWidth={2}
              />

              <span>
                Add Agent
              </span>

            </button>

          </div>

        </section>

        {/* =================================================
            ERROR
        ================================================== */}

        {error && (
          <div className="mt-5 flex items-start gap-3 border border-[#B84A45]/30 bg-[#B84A45]/5 px-4 py-3">

            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#B84A45]"
              strokeWidth={1.8}
            />

            <div>

              <p className="text-[12px] font-semibold text-[#8F3936]">
                Unable to load agents
              </p>

              <p className="mt-1 text-[11px] text-[#6B6A64]">
                {error}
              </p>

            </div>

          </div>
        )}

        <AgentGrid agents={filteredAgents} isLoading={isLoading} error={error} search={search} setSearch={setSearch} onRefresh={() => fetchAgents(true)} isRefreshing={isRefreshing} emptyState={emptyState} onSelect={(agent) => router.push("/agents/" + agent._id)} />

      </div>

      {/* =====================================================
          ADD AGENT DRAWER
      ====================================================== */}

      {isAddAgentOpen && (
        <>

          {/* Backdrop */}

          <div
            className="fixed inset-0 z-50 bg-[#171717]/20"
            onClick={closeAddAgent}
          />

          {/* Drawer */}

          <aside className="fixed right-0 top-0 z-[60] flex h-full w-full max-w-[480px] flex-col border-l border-[#D8D5CC] bg-[#FAF9F5] shadow-[-12px_0_40px_rgba(23,23,23,0.10)]">

            {/* Drawer header */}

            <div className="flex items-start justify-between border-b border-[#D8D5CC] px-6 py-5">

              <div>

                <div className="mb-3 flex items-center gap-2">

                  <span className="h-px w-6 bg-[#E4572E]" />

                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#6B6A64]">
                    NEW AGENT
                  </span>

                </div>

                <h2 className="text-[25px] font-bold tracking-[-0.035em]">
                  Add Agent
                </h2>

                <p className="mt-2 max-w-[350px] text-[12px] leading-5 text-[#6B6A64]">
                  Start with a name and description. Configure your agent after saving.
                </p>

              </div>

              <button
                type="button"
                onClick={closeAddAgent}
                disabled={isCreating}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-transparent text-[#6B6A64] transition hover:border-[#D8D5CC] hover:bg-[#F3F0E8] hover:text-[#171717]"
              >

                <X className="h-4 w-4" />

              </button>

            </div>

            {/* Form */}

            <form
              onSubmit={handleCreateAgent}
              className="flex min-h-0 flex-1 flex-col"
            >

              <div className="flex-1 overflow-y-auto px-6 py-6">

                {/* Form error */}

                {formErrors.form && (
                  <div className="mb-5 flex items-start gap-2 border border-[#B84A45]/30 bg-[#B84A45]/5 px-3.5 py-3">

                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B84A45]" />

                    <p className="text-[11px] leading-5 text-[#8F3936]">
                      {formErrors.form}
                    </p>

                  </div>
                )}

                {/* Agent name */}

                <div>

                  <label
                    htmlFor="agent-name"
                    className="mb-2 flex items-center justify-between text-sm font-medium text-[#34332f]"
                  >

                    <span>
                      Agent name
                    </span>

                    <span className="text-[#E4572E]">
                      Required
                    </span>

                  </label>

                  <input
                    id="agent-name"
                    name="name"
                    type="text"
                    value={agentForm.name}
                    onChange={handleAgentFormChange}
                    disabled={isCreating}
                    placeholder="e.g. Research Assistant"
                    className={`h-11 w-full rounded-[7px] border bg-[#FAF9F5] px-3.5 text-[13px] text-[#171717] outline-none transition placeholder:text-[#9A9890] ${
                      formErrors.name
                        ? "border-[#B84A45]"
                        : "border-[#D8D5CC] hover:border-[#A9A69D] focus:border-[#E4572E] focus:ring-2 focus:ring-[#E4572E]/10"
                    }`}
                  />

                  {formErrors.name && (
                    <p className="mt-1.5 text-[10px] text-[#B84A45]">
                      {formErrors.name}
                    </p>
                  )}

                </div>

                {/* Description */}

                <div className="mt-6">

                  <label
                    htmlFor="agent-description"
                    className="mb-2 flex items-center justify-between text-sm font-medium text-[#34332f]"
                  >

                    <span>
                      Description
                    </span>

                    <span className="text-[#E4572E]">
                      Required
                    </span>

                  </label>

                  <textarea
                    id="agent-description"
                    name="description"
                    rows={5}
                    value={agentForm.description}
                    onChange={handleAgentFormChange}
                    disabled={isCreating}
                    placeholder="What will this agent help with?"
                    className={`w-full resize-none rounded-[7px] border bg-[#FAF9F5] px-3.5 py-3 text-[13px] leading-5 text-[#171717] outline-none transition placeholder:text-[#9A9890] ${
                      formErrors.description
                        ? "border-[#B84A45]"
                        : "border-[#D8D5CC] hover:border-[#A9A69D] focus:border-[#E4572E] focus:ring-2 focus:ring-[#E4572E]/10"
                    }`}
                  />

                  <div className="mt-2 flex justify-between">

                    {formErrors.description ? (
                      <p className="text-[10px] text-[#B84A45]">
                        {formErrors.description}
                      </p>
                    ) : (
                      <p className="text-[10px] text-[#8F8C83]">
                        Describe the agent in a few words.
                      </p>
                    )}

                    <span className="font-mono text-[9px] text-[#96938A]">
                      {agentForm.description.length}
                    </span>

                  </div>

                </div>

              </div>

              {/* Footer */}

              <div className="border-t border-[#D8D5CC] bg-[#F3F0E8] px-6 py-4">

                <div className="flex items-center justify-between gap-3">

                  <button
                    type="button"
                    onClick={closeAddAgent}
                    disabled={isCreating}
                    className="h-10 rounded-[7px] border border-[#D8D5CC] bg-[#FAF9F5] px-4 text-[11px] font-semibold text-[#171717] transition hover:border-[#A9A69D] disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={isCreating}
                    className="flex h-10 items-center gap-2 rounded-[7px] bg-[#171717] px-5 text-[11px] font-semibold text-[#FAF9F5] transition hover:bg-[#E4572E] disabled:cursor-not-allowed disabled:opacity-60"
                  >

                    {isCreating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />

                        Creating...
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />

                        Create &amp; continue
                      </>
                    )}

                  </button>

                </div>

              </div>

            </form>

          </aside>

        </>
      )}

    </main>
  );
}
