"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ArrowUpRight,
} from "lucide-react";

import Brand from "@/components/Brand";
import Notification from "@/components/Notification.jsx";

export default function Login() {
  const [mode, setMode] = useState("signin");
  const router = useRouter();
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    password: "",
  });

  const [errors, setErrors] = useState({});
  const [notification, setNotification] = useState(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const isSignUp = mode === "signup";

  function handleChange(e) {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: undefined,
      }));
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setErrors({});
    setShowPassword(false);
  }

  function validate() {
    const nextErrors = {};

    if (isSignUp && !formData.fullName.trim()) {
      nextErrors.fullName = "Full name is required";
    }

    if (!formData.email.trim()) {
      nextErrors.email = "Email is required";
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)
    ) {
      nextErrors.email = "Enter a valid email address";
    }

    if (!formData.password) {
      nextErrors.password = "Password is required";
    } else if (
      isSignUp &&
      formData.password.length < 8
    ) {
      nextErrors.password = "Use at least 8 characters";
    }

    return nextErrors;
  }

  async function handleSubmit(e) {
    e.preventDefault();

    const validationErrors = validate();

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    const endpoint = isSignUp
      ? "/api/auth/signup"
      : "/api/auth/login";

    try {
      const response = await fetch(endpoint, {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify(formData),
      });

      const data = await response.json();

      /*
      * ERROR
      */
      if (!response.ok) {
        setErrors({
          form:
            data.message ||
            "Something went wrong. Please try again.",
        });

        return;
      }

      /*
      * LOGIN SUCCESS
      */
      if (!isSignUp) {
        setNotification({
          type: "success",
          title: "Authentication successful",
          message:
            data.message ||
            "Signed in successfully.",
        });

        // Give the notification a moment to appear
        setTimeout(() => {
          const next = new URLSearchParams(window.location.search).get("next");
          router.push(next === "/chat" ? "/chat" : "/dashboard");
        }, 800);

        return;
      }

      /*
      * SIGNUP SUCCESS
      */
      setNotification({
        type: "success",
        title: "Account created",
        message:
          data.message ||
          "Account created successfully.",
      });

      setFormData({
        fullName: "",
        email: formData.email,
        password: "",
      });

      setTimeout(() => {
        setMode("signin");
      }, 1800);

    } catch (error) {
      console.error(error);

      setErrors({
        form:
          "Network error. Check your connection and try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputBase =
    "h-11 w-full rounded-[7px] border bg-[#FAF9F5] pl-10 pr-3.5 text-[14px] text-[#171717] outline-none transition placeholder:text-[#9A9890] disabled:cursor-not-allowed disabled:bg-[#ECE9E1]";

  const inputNormal =
    "border-[#D8D5CC] hover:border-[#A9A69D] focus:border-[#E4572E] focus:ring-2 focus:ring-[#E4572E]/10";

  const inputError =
    "border-[#B84A45] focus:border-[#B84A45] focus:ring-2 focus:ring-[#B84A45]/10";

  return (
    <main className="min-h-screen bg-[#F3F0E8] text-[#171717]">

      {/* =====================================================
          GLOBAL NOTIFICATION
      ====================================================== */}

      {notification && (
        <Notification
          type={notification.type}
          title={notification.title}
          message={notification.message}
          duration={3500}
          onClose={() => setNotification(null)}
        />
      )}

      {/* =====================================================
          TOP SYSTEM BAR
      ====================================================== */}

      <header className="flex h-14 items-center justify-between border-b border-[#D8D5CC] px-5 sm:px-8">

        <Brand />


      </header>

      {/* =====================================================
          MAIN LAYOUT
      ====================================================== */}

      <div className="mx-auto grid min-h-[calc(100vh-56px)] max-w-[1320px] lg:grid-cols-[1.05fr_0.95fr]">

        {/* =================================================
            EDITORIAL SIDE
        ================================================== */}

        <section className="relative hidden border-r border-[#D8D5CC] px-10 py-20 lg:flex lg:flex-col lg:justify-center xl:px-16">
          <p className="mb-5 text-sm font-medium text-[#786399]">Welcome to Nexus</p>
          <h2 className="max-w-lg text-[52px] font-bold leading-[1.05] tracking-[-0.045em]">Your knowledge, all in one place.</h2>
          <p className="mt-6 max-w-md text-[15px] leading-7 text-[#6B6A64]">Create agents and keep their documents together in a simple workspace.</p>
        </section>

        {/* =================================================
            AUTHENTICATION PANEL
        ================================================== */}

        <section className="flex items-center justify-center px-5 py-10 sm:px-8 lg:px-14 xl:px-20">

          <div className="w-full max-w-[470px]">

            {/* Section label */}

            <div className="mb-8 flex items-center justify-between">

              <div>

                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#6B6A64]">
                  Access / 01
                </p>

                <div className="mt-2 h-px w-10 bg-[#E4572E]" />

              </div>

              <div className="font-mono text-[10px] text-[#6B6A64]">
                {isSignUp
                  ? "NEW USER"
                  : "RETURNING USER"}
              </div>

            </div>

            {/* Header */}

            <div className="border-b border-[#D8D5CC] pb-7">

              <h1 className="text-[34px] font-bold leading-[1.05] tracking-[-0.035em]">

                {isSignUp
                  ? "Create your workspace"
                  : "Welcome back"}

              </h1>

              <p className="mt-3 max-w-[390px] text-[14px] leading-6 text-[#6B6A64]">

                {isSignUp
                  ? "Create an account to get started."
                  : "Sign in to continue to Nexus."}

              </p>

            </div>

            {/* =================================================
                ERROR
            ================================================== */}

            {errors.form && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 border border-[#B84A45]/30 bg-[#B84A45]/5 px-3.5 py-3 text-[13px] leading-5 text-[#8F3936]"
              >

                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />

                <span>
                  {errors.form}
                </span>

              </div>
            )}

            {/* =================================================
                FORM
            ================================================== */}

            <form
              onSubmit={handleSubmit}
              noValidate
              className="mt-7 space-y-5"
            >

              {/* Full name */}

              {isSignUp && (
                <div>

                  <label
                    htmlFor="fullName"
                    className="mb-2 flex items-center justify-between text-sm font-medium text-[#34332f]"
                  >

                    <span>
                      Full name
                    </span>

                  </label>

                  <div className="relative">

                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8F8C83]" />

                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      value={formData.fullName}
                      onChange={handleChange}
                      disabled={isSubmitting}
                      placeholder="Your full name"
                      aria-invalid={Boolean(
                        errors.fullName
                      )}
                      aria-describedby={
                        errors.fullName
                          ? "fullName-error"
                          : undefined
                      }
                      className={`${inputBase} ${
                        errors.fullName
                          ? inputError
                          : inputNormal
                      }`}
                    />

                  </div>

                  {errors.fullName && (
                    <p
                      id="fullName-error"
                      className="mt-1.5 text-[11px] text-[#B84A45]"
                    >
                      {errors.fullName}
                    </p>
                  )}

                </div>
              )}

              {/* Email */}

              <div>

                <label
                  htmlFor="email"
                  className="mb-2 flex items-center justify-between text-sm font-medium text-[#34332f]"
                >

                  <span>
                    Email address
                  </span>

                </label>

                <div className="relative">

                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8F8C83]" />

                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={formData.email}
                    onChange={handleChange}
                    disabled={isSubmitting}
                    placeholder="you@company.com"
                    aria-invalid={Boolean(
                      errors.email
                    )}
                    aria-describedby={
                      errors.email
                        ? "email-error"
                        : undefined
                    }
                    className={`${inputBase} ${
                      errors.email
                        ? inputError
                        : inputNormal
                    }`}
                  />

                </div>

                {errors.email && (
                  <p
                    id="email-error"
                    className="mt-1.5 text-[11px] text-[#B84A45]"
                  >
                    {errors.email}
                  </p>
                )}

              </div>

              {/* Password */}

              <div>

                <label
                  htmlFor="password"
                  className="mb-2 flex items-center justify-between text-sm font-medium text-[#34332f]"
                >

                  <span>
                    Password
                  </span>

                </label>

                <div className="relative">

                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8F8C83]" />

                  <input
                    id="password"
                    name="password"
                    type={
                      showPassword
                        ? "text"
                        : "password"
                    }
                    autoComplete={
                      isSignUp
                        ? "new-password"
                        : "current-password"
                    }
                    value={formData.password}
                    onChange={handleChange}
                    disabled={isSubmitting}
                    placeholder="Enter your password"
                    aria-invalid={Boolean(
                      errors.password
                    )}
                    aria-describedby={
                      errors.password
                        ? "password-error"
                        : undefined
                    }
                    className={`${inputBase} pr-11 ${
                      errors.password
                        ? inputError
                        : inputNormal
                    }`}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setShowPassword(
                        (v) => !v
                      )
                    }
                    disabled={isSubmitting}
                    tabIndex={-1}
                    aria-label={
                      showPassword
                        ? "Hide password"
                        : "Show password"
                    }
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8F8C83] transition hover:text-[#171717]"
                  >

                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}

                  </button>

                </div>

                {errors.password && (
                  <p
                    id="password-error"
                    className="mt-1.5 text-[11px] text-[#B84A45]"
                  >
                    {errors.password}
                  </p>
                )}

                {isSignUp &&
                  !errors.password && (
                    <p className="mt-2 font-mono text-[10px] text-[#8F8C83]">
                      MINIMUM 08 CHARACTERS
                    </p>
                  )}

              </div>

              {/* Submit */}

              <button
                type="submit"
                disabled={isSubmitting}
                className="group flex h-11 w-full items-center justify-center gap-2 rounded-[7px] bg-[#171717] px-4 text-[13px] font-semibold text-[#FAF9F5] transition hover:bg-[#E4572E] focus:outline-none focus:ring-2 focus:ring-[#E4572E]/20 disabled:cursor-not-allowed disabled:opacity-60"
              >

                {isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}

                <span>

                  {isSubmitting
                    ? isSignUp
                      ? "Creating workspace..."
                      : "Signing in..."
                    : isSignUp
                    ? "Create Account"
                    : "Sign In"}

                </span>

                {!isSubmitting && (
                  <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                )}

              </button>

            </form>

            {/* Mode switch */}

            <div className="mt-7 flex items-center justify-between border-t border-[#D8D5CC] pt-5">

              <span className="text-[12px] text-[#6B6A64]">

                {isSignUp
                  ? "Already have an account?"
                  : "New to Nexus?"}

              </span>

              <button
                type="button"
                onClick={() =>
                  switchMode(
                    isSignUp
                      ? "signin"
                      : "signup"
                  )
                }
                className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#171717] underline decoration-[#E4572E] decoration-1 underline-offset-4 transition hover:text-[#E4572E]"
              >

                {isSignUp
                  ? "Sign In"
                  : "Create Account"}

              </button>

            </div>

            {/* System footer */}

            <div className="mt-8 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.13em] text-[#96938A]">

              <span>
                Protected Session
              </span>

              <span>
                GRAPHITE / BONE / SIGNAL
              </span>

            </div>

          </div>

        </section>

      </div>
    </main>
  );
}