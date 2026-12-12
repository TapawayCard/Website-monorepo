"use client";

import { useState, type InputHTMLAttributes } from "react";

/* Password field with a show/hide toggle - mistyped passwords on phone
   keyboards are the most common reason a login "doesn't work". */
export default function PasswordInput({
  className = "",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? "text" : "password"} className={`${className} pr-16`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute inset-y-0 right-1 my-auto flex h-10 min-w-[44px] items-center justify-center rounded-full px-3 text-xs font-medium text-white/60 hover:text-white"
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}
