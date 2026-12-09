package com.shiv.study.widget;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ShivWidget")
public class ShivWidgetPlugin extends Plugin {

    @PluginMethod
    public void syncTasks(PluginCall call) {
        String date = call.getString("date", ShivTasksWidgetProvider.getTodayIstDate());
        String tasksJson = call.getString("tasksJson", "[]");

        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(ShivTasksWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(ShivTasksWidgetProvider.KEY_DATE, date)
            .putString(ShivTasksWidgetProvider.KEY_TASKS_JSON, tasksJson)
            .apply();

        ShivTasksWidgetProvider.refreshAllWidgets(ctx);
        call.resolve();
    }

    @PluginMethod
    public void consumePendingToggles(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(ShivTasksWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        String pending = prefs.getString(ShivTasksWidgetProvider.KEY_PENDING_TOGGLES, "[]");
        prefs.edit().putString(ShivTasksWidgetProvider.KEY_PENDING_TOGGLES, "[]").apply();

        JSObject ret = new JSObject();
        ret.put("toggledIdsJson", pending);
        call.resolve(ret);
    }
}
