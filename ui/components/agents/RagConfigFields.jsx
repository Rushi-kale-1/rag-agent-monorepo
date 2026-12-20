import { CHUNKING_STRATEGIES } from "@/lib/agents/ragConfig";

const fieldClass = "mt-2 h-11 w-full rounded-[7px] border border-[#D8D5CC] bg-[#FAF9F5] px-3 text-[13px] outline-none focus:border-[#E4572E] focus:ring-2 focus:ring-[#E4572E]/10";

export default function RagConfigFields({ value, onChange, disabled }) {
  function change(name, next) {
    onChange({ ...value, [name]: next });
  }

  return (
    <fieldset disabled={disabled} className="mt-6 space-y-4">
      <legend className="text-sm font-semibold text-[#34332f]">Retrieval configuration</legend>
      <label className="block text-sm font-medium text-[#34332f]">
        Chunking strategy
        <select className={fieldClass} value={value.chunkingStrategy} onChange={(event) => change("chunkingStrategy", event.target.value)}>
          {Object.entries(CHUNKING_STRATEGIES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <span className="mt-1 block text-[11px] font-normal text-[#6B6A64]">Applies to newly uploaded files. Sentence and paragraph modes preserve natural boundaries where possible.</span>
      </label>
      <label className="block text-sm font-medium text-[#34332f]">
        Search mode
        <select className={fieldClass} value={value.searchMode} onChange={(event) => change("searchMode", event.target.value)}>
          <option value="vector">Vector search</option>
          <option value="hybrid">Hybrid search (vector + keyword)</option>
        </select>
      </label>
      <label className="block text-sm font-medium text-[#34332f]">
        Top K chunks
        <input className={fieldClass} type="number" min="1" max="100" step="1" required value={value.topK} onChange={(event) => change("topK", event.target.value === "" ? "" : Number(event.target.value))} />
        <span className="mt-1 block text-[11px] font-normal text-[#6B6A64]">Maximum number of chunks returned per search (1–100).</span>
      </label>
    </fieldset>
  );
}
