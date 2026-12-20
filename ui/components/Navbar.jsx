"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  LogOut,
  Loader2,
  LayoutDashboard,
  Bot,
  Settings,
  MessageCircle,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import Brand from "@/components/Brand";

const USER_ENDPOINT = "/api/auth/protected/me";
const LOGOUT_ENDPOINT = "/api/auth/logout";

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();

  const [user, setUser] = useState(null);
  const [isLoadingUser, setIsLoadingUser] = useState(true);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const profileRef = useRef(null);

  /*
   * Fetch authenticated user
   */
  useEffect(() => {
    async function fetchUser() {
      try {
        const response = await fetch(USER_ENDPOINT, {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        });

        if (!response.ok) {
          setUser(null);
          return;
        }

        const data = await response.json();

        const fetchedUser =
          data.user ||
          data.data?.user ||
          data.data ||
          data;

        setUser(fetchedUser);
      } catch (error) {
        console.error(
          "Failed to fetch user:",
          error
        );

        setUser(null);
      } finally {
        setIsLoadingUser(false);
      }
    }

    fetchUser();
  }, []);

  /*
   * Close profile dropdown when clicking outside
   */
  useEffect(() => {
    function handleClickOutside(event) {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target)
      ) {
        setIsProfileOpen(false);
      }
    }

    document.addEventListener(
      "mousedown",
      handleClickOutside
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleClickOutside
      );
    };
  }, []);

  /*
   * Generate initials
   */
  function getInitials(name = "") {
    const parts = name
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (parts.length === 0) {
      return "U";
    }

    if (parts.length === 1) {
      return parts[0]
        .slice(0, 2)
        .toUpperCase();
    }

    return (
      parts[0][0] +
      parts[parts.length - 1][0]
    ).toUpperCase();
  }

  /*
   * Navigation
   */
  function navigateTo(path) {
    setIsProfileOpen(false);
    router.push(path);
  }

  /*
   * Logout
   */
  async function handleLogout() {
    if (isLoggingOut) return;

    setIsLoggingOut(true);

    try {
      const response = await fetch(
        LOGOUT_ENDPOINT,
        {
          method: "POST",
          credentials: "include",
        }
      );

      if (!response.ok) {
        throw new Error("Logout failed");
      }

      window.location.href = "/login";
    } catch (error) {
      console.error(
        "Logout error:",
        error
      );

      setIsLoggingOut(false);
    }
  }

  const fullName =
    user?.fullName ||
    user?.name ||
    "User";

  const email = user?.email || "";

  const initials = getInitials(fullName);

  const isDashboardActive =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/");

  const isAgentsActive =
    pathname === "/agents" ||
    pathname.startsWith("/agents/");

  const isSettingsActive = pathname === "/settings" || pathname.startsWith("/settings/");

  return (
    <header className="sticky top-0 z-40 h-24 sm:h-14 border-b border-[#D8D5CC] bg-[#F3F0E8]">

      <div className="relative flex h-14 items-center justify-between px-5 sm:h-full sm:px-7">

        {/* =================================================
            LEFT — BRAND
        ================================================== */}

        <div className="flex shrink-0 items-center gap-3">

          <Brand href="/agents" />
          <div className="flex items-center gap-3">
            <span className="hidden h-4 w-px bg-[#D8D5CC] sm:block" />

            <span className="hidden font-mono text-[9px] uppercase tracking-[0.16em] text-[#6B6A64] sm:block">
              Workspace
            </span>

          </div>

        </div>

        {/* =================================================
            CENTER — NAVIGATION
        ================================================== */}

        <nav
          className="absolute left-0 top-14 flex h-10 w-full items-center justify-center border-t border-[#D8D5CC] bg-[#F3F0E8] sm:left-1/2 sm:top-1/2 sm:h-auto sm:w-auto sm:-translate-x-1/2 sm:-translate-y-1/2 sm:border-0"
          aria-label="Main navigation"
        >

          {/* Dashboard */}
          <button
            type="button"
            onClick={() =>
              navigateTo("/dashboard")
            }
            className={`group relative flex h-9 items-center gap-2 border-x border-transparent px-4 text-[11px] font-medium transition ${
              isDashboardActive
                ? "text-[#171717]"
                : "text-[#6B6A64] hover:text-[#171717]"
            }`}
          >

            <LayoutDashboard
              className={`h-3.5 w-3.5 ${
                isDashboardActive
                  ? "text-[#E4572E]"
                  : "text-[#8F8C83]"
              }`}
              strokeWidth={1.8}
            />

            <span>
              Dashboard
            </span>

            {isDashboardActive && (
              <span className="absolute bottom-[-1px] left-3 right-3 h-[2px] bg-[#E4572E]" />
            )}

          </button>

          <div className="h-4 w-px bg-[#D8D5CC]" />
          <button type="button" onClick={() => navigateTo("/chat")} className="flex h-9 items-center gap-2 px-4 text-[11px] font-medium text-[#6B6A64] hover:text-[#171717]">
            <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.8} /> Chat
          </button>
          {/* Divider */}
          <div className="h-4 w-px bg-[#D8D5CC]" />

          {/* Agents */}
          <button
            type="button"
            onClick={() =>
              navigateTo("/agents")
            }
            className={`group relative flex h-9 items-center gap-2 border-x border-transparent px-4 text-[11px] font-medium transition ${
              isAgentsActive
                ? "text-[#171717]"
                : "text-[#6B6A64] hover:text-[#171717]"
            }`}
          >

            <Bot
              className={`h-3.5 w-3.5 ${
                isAgentsActive
                  ? "text-[#E4572E]"
                  : "text-[#8F8C83]"
              }`}
              strokeWidth={1.8}
            />

            <span>
              Agents
            </span>

            {isAgentsActive && (
              <span className="absolute bottom-[-1px] left-3 right-3 h-[2px] bg-[#E4572E]" />
            )}

          </button>

          <div className="h-4 w-px bg-[#D8D5CC]" />
          <button type="button" onClick={() => navigateTo("/settings")} className={`relative flex h-9 items-center gap-2 px-4 text-[11px] font-medium transition ${isSettingsActive ? "text-[#171717]" : "text-[#6B6A64] hover:text-[#171717]"}`}>
            <Settings className={`h-3.5 w-3.5 ${isSettingsActive ? "text-[#E4572E]" : "text-[#8F8C83]"}`} strokeWidth={1.8} />
            <span>Settings</span>
            {isSettingsActive && <span className="absolute bottom-[-1px] left-3 right-3 h-[2px] bg-[#E4572E]" />}
          </button>

        </nav>

        {/* =================================================
            RIGHT — PROFILE
        ================================================== */}

        <div
          ref={profileRef}
          className="relative ml-auto"
        >

          <button
            type="button"
            onClick={() =>
              setIsProfileOpen(
                (current) => !current
              )
            }
            disabled={isLoadingUser}
            className="group flex items-center gap-2.5 rounded-[7px] border border-transparent px-2 py-1.5 transition hover:border-[#D8D5CC] hover:bg-[#FAF9F5] disabled:cursor-wait"
            aria-expanded={isProfileOpen}
            aria-haspopup="menu"
          >

            {/* Initials */}

            {isLoadingUser ? (
              <div className="flex h-8 w-8 items-center justify-center border border-[#D8D5CC] bg-[#FAF9F5]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6B6A64]" />
              </div>
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#171717] font-mono text-[10px] font-semibold tracking-[0.08em] text-[#F3F0E8]">
                {initials}
              </div>
            )}

            {/* User info */}

            <div className="hidden text-left sm:block">

              <p className="max-w-[150px] truncate text-[12px] font-semibold text-[#171717]">
                {isLoadingUser
                  ? "Loading..."
                  : fullName}
              </p>

              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-[#6B6A64]">
                Account
              </p>

            </div>

            <ChevronDown
              className={`hidden h-3.5 w-3.5 text-[#6B6A64] transition-transform sm:block ${
                isProfileOpen
                  ? "rotate-180"
                  : ""
              }`}
            />

          </button>

          {/* =================================================
              PROFILE DROPDOWN
          ================================================== */}

          {isProfileOpen &&
            !isLoadingUser && (
              <div
                className="absolute right-0 top-[calc(100%+8px)] w-[280px] overflow-hidden border border-[#D8D5CC] bg-[#FAF9F5] shadow-[0_12px_32px_rgba(23,23,23,0.12)]"
                role="menu"
              >

                {/* Identity */}

                <div className="border-b border-[#D8D5CC] p-4">

                  <div className="flex items-center gap-3">

                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-[#171717] font-mono text-[11px] font-semibold tracking-[0.08em] text-[#F3F0E8]">
                      {initials}
                    </div>

                    <div className="min-w-0">

                      <p className="truncate text-[13px] font-semibold text-[#171717]">
                        {fullName}
                      </p>

                      <p className="mt-0.5 truncate text-[11px] text-[#6B6A64]">
                        {email ||
                          "No email available"}
                      </p>

                    </div>

                  </div>

                </div>

                {/* Session */}

                <div className="border-b border-[#D8D5CC] px-4 py-3">

                  <div className="flex items-center justify-between">

                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#6B6A64]">
                      Session
                    </span>

                    <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[#477A5A]">

                      <span className="h-1.5 w-1.5 rounded-full bg-[#477A5A]" />

                      Active

                    </span>

                  </div>

                </div>

                {/* Logout */}

                <div className="p-2">

                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={isLoggingOut}
                    role="menuitem"
                    className="flex h-9 w-full items-center gap-2.5 rounded-[6px] px-3 text-left text-[12px] font-medium text-[#B84A45] transition hover:bg-[#B84A45]/5 disabled:cursor-not-allowed disabled:opacity-60"
                  >

                    {isLoggingOut ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogOut className="h-4 w-4" />
                    )}

                    <span>
                      {isLoggingOut
                        ? "Signing out..."
                        : "Sign out"}
                    </span>

                  </button>

                </div>

                {/* Technical footer */}

                <div className="border-t border-[#D8D5CC] bg-[#F3F0E8] px-4 py-2">

                  <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.12em] text-[#96938A]">

                    <span>
                      RAG / SESSION
                    </span>

                    <span>
                      SECURE
                    </span>

                  </div>

                </div>

              </div>
            )}

        </div>

      </div>

      {/* Signal line */}

      <div className="absolute bottom-[-1px] left-0 h-[1px] w-16 bg-[#E4572E]" />

    </header>
  );
}
