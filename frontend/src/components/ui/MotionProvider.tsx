"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

/* Honour the OS "reduce motion" setting for every framer-motion animation:
   movement/rotation is skipped, fades still apply. */
export default function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
