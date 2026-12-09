package com.shiv.study.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import com.shiv.study.MainActivity;
import com.shiv.study.R;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

public class ShivTasksWidgetProvider extends AppWidgetProvider {

    public static final String PREFS_NAME = "shiv_widget_prefs";
    public static final String KEY_DATE = "widget_date";
    public static final String KEY_TASKS_JSON = "widget_tasks_json";
    public static final String KEY_PENDING_TOGGLES = "widget_pending_toggles";
    public static final String ACTION_TOGGLE_TASK = "com.shiv.study.widget.TOGGLE_TASK";
    public static final String EXTRA_TASK_ID = "task_id";

    private static final int[] ROW_IDS = { R.id.row_0, R.id.row_1, R.id.row_2, R.id.row_3, R.id.row_4 };
    private static final int[] CHECK_IDS = { R.id.check_0, R.id.check_1, R.id.check_2, R.id.check_3, R.id.check_4 };
    private static final int[] TEXT_IDS = { R.id.text_0, R.id.text_1, R.id.text_2, R.id.text_3, R.id.text_4 };
    private static final int[] MORE_IDS = { R.id.more_0, R.id.more_1, R.id.more_2, R.id.more_3, R.id.more_4 };

    public static String getTodayIstDate() {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("Asia/Kolkata"));
        return sdf.format(new Date());
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, ShivTasksWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(cn);
        for (int id : ids) {
            updateSingleWidget(context, manager, id);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_TOGGLE_TASK.equals(intent.getAction())) {
            String taskId = intent.getStringExtra(EXTRA_TASK_ID);
            if (taskId != null && !taskId.isEmpty()) {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                try {
                    JSONArray arr = new JSONArray(prefs.getString(KEY_TASKS_JSON, "[]"));
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject item = arr.getJSONObject(i);
                        if (taskId.equals(item.optString("id"))) {
                            String cur = item.optString("status", "pending");
                            String next = "completed".equals(cur) ? "pending" : "completed";
                            item.put("status", next);
                            break;
                        }
                    }
                    JSONArray toggles = new JSONArray(prefs.getString(KEY_PENDING_TOGGLES, "[]"));
                    toggles.put(taskId);
                    prefs.edit()
                        .putString(KEY_TASKS_JSON, arr.toString())
                        .putString(KEY_PENDING_TOGGLES, toggles.toString())
                        .apply();
                } catch (Exception ignored) {
                }
                refreshAllWidgets(context);
            }
        }
    }

    private static void updateSingleWidget(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.shiv_widget_tasks);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

        String todayIst = getTodayIstDate();
        String storedDate = prefs.getString(KEY_DATE, "");
        JSONArray tasksArr = new JSONArray();

        // Midnight daily reset: hide yesterday's task list without altering stored history
        if (todayIst.equals(storedDate)) {
            try {
                tasksArr = new JSONArray(prefs.getString(KEY_TASKS_JSON, "[]"));
            } catch (Exception ignored) {
                tasksArr = new JSONArray();
            }
        }

        int total = tasksArr.length();
        int done = 0;
        for (int i = 0; i < total; i++) {
            JSONObject obj = tasksArr.optJSONObject(i);
            if (obj != null && "completed".equals(obj.optString("status"))) {
                done++;
            }
        }

        views.setTextViewText(R.id.widget_subtitle, todayIst + " • " + done + "/" + total + " tasks done");

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(
            context,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_header, openPi);
        views.setOnClickPendingIntent(R.id.widget_open_btn, openPi);

        if (total == 0) {
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            for (int r = 0; r < ROW_IDS.length; r++) {
                views.setViewVisibility(ROW_IDS[r], View.GONE);
            }
        } else {
            views.setViewVisibility(R.id.widget_empty, View.GONE);
            for (int r = 0; r < ROW_IDS.length; r++) {
                if (r < total) {
                    JSONObject item = tasksArr.optJSONObject(r);
                    if (item == null) {
                        views.setViewVisibility(ROW_IDS[r], View.GONE);
                        continue;
                    }
                    views.setViewVisibility(ROW_IDS[r], View.VISIBLE);
                    String id = item.optString("id");
                    String title = item.optString("title", "Task");
                    boolean isDone = "completed".equals(item.optString("status"));
                    int doneSub = item.optInt("doneSubtopics", 0);
                    int totalSub = item.optInt("totalSubtopics", 0);
                    String suffix = totalSub > 0 ? " (" + doneSub + "/" + totalSub + ")" : "";

                    views.setTextViewText(CHECK_IDS[r], isDone ? "✓" : "○");
                    views.setTextViewText(TEXT_IDS[r], (isDone ? "✓ " : "") + title + suffix);

                    Intent toggleIntent = new Intent(context, ShivTasksWidgetProvider.class);
                    toggleIntent.setAction(ACTION_TOGGLE_TASK);
                    toggleIntent.putExtra(EXTRA_TASK_ID, id);
                    PendingIntent togglePi = PendingIntent.getBroadcast(
                        context,
                        100 + r,
                        toggleIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    );
                    views.setOnClickPendingIntent(CHECK_IDS[r], togglePi);
                    views.setOnClickPendingIntent(MORE_IDS[r], openPi);
                } else {
                    views.setViewVisibility(ROW_IDS[r], View.GONE);
                }
            }
        }

        manager.updateAppWidget(widgetId, views);
    }
}
