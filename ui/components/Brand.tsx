import Link from "next/link";
import { Sparkles } from "lucide-react";

export default function Brand({ dark = false, href = "/" }: { dark?: boolean; href?: string }) {
  return (
    <Link href={href} aria-label={href === "/agents" ? "Nexus agents" : "Nexus home"} className={`inline-flex shrink-0 items-center gap-2 text-[20px] font-bold tracking-[-0.04em] ${dark ? "text-[#efedf6]" : "text-[#171717]"}`}>
      <span className={`grid h-[31px] w-[31px] place-items-center rounded-full border ${dark ? "border-[#a99fc5] text-[#d3c7f2]" : "border-[#716584] text-[#66537e]"}`}><Sparkles size={17} aria-hidden="true" /></span>
      Nexus<span className="-ml-2 text-[#a28acf]">.</span>
    </Link>
  );
}
