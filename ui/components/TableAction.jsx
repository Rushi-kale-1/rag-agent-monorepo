export default function TableAction({ icon: Icon, children, danger = false, ...props }) {
  return (
    <button type="button" {...props} className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#716584] disabled:cursor-not-allowed disabled:opacity-40 ${danger ? "border-[#E8C8C1] text-[#A54839] hover:bg-[#FFF2EE]" : "border-[#D8D5CC] bg-[#FAF9F5] text-[#514B46] hover:border-[#A99FC5] hover:bg-[#F0ECF5]"}`}>
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {children}
    </button>
  );
}
