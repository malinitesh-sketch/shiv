"use client";

import React from "react";
import { AICompanionChat } from "@/components/AICompanionChat";
import { AppShell } from "@/components/AppShell";

export default function AIAgentPage() {
  return (
    <AppShell>
      <AICompanionChat />
    </AppShell>
  );
}
