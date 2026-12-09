"use client";

import React from "react";
import dynamic from "next/dynamic";
import { AppShell } from "@/components/AppShell";
import { DashboardSkeleton } from "@/components/ui";

const AICompanionChat = dynamic(
  () => import("@/components/AICompanionChat").then((m) => m.AICompanionChat),
  {
    loading: () => <DashboardSkeleton />,
  }
);

export default function AIAgentPage() {
  return (
    <AppShell>
      <AICompanionChat />
    </AppShell>
  );
}
