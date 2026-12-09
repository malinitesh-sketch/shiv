"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { useTheme } from "./ThemeProvider";

export function CapacitorBridge() {
  const { theme } = useTheme();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    SplashScreen.hide().catch(() => {});

    StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    StatusBar.setStyle({ style: theme === "dark" ? Style.Dark : Style.Light }).catch(() => {});
    StatusBar.setBackgroundColor({
      color: theme === "dark" ? "#090d16" : "#f6f7fb",
    }).catch(() => {});
  }, [theme]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let handle: { remove: () => Promise<void> } | null = null;
    App.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack && window.location.pathname !== "/") {
        window.history.back();
      } else if (window.location.pathname !== "/") {
        window.history.back();
      } else {
        App.minimizeApp().catch(() => {});
      }
    })
      .then((h) => {
        handle = h;
      })
      .catch(() => {});

    return () => {
      if (handle) handle.remove().catch(() => {});
    };
  }, []);

  return null;
}
