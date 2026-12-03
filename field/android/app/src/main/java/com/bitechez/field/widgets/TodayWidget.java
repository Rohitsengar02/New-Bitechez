package com.bitechez.field.widgets;

import android.content.Context;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONObject;

/** 2. Today: visits so far, the goal, hot leads and follow-ups due. */
public class TodayWidget extends BaseWidget {
    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_today);
        int today = d.optInt("today"), target = Math.max(1, d.optInt("target", 8));
        v.setTextViewText(R.id.big, String.valueOf(today));
        int left = target - today;
        v.setTextViewText(R.id.sub, left > 0 ? "visits · " + left + " to goal" : "visits · goal done 🎉");
        v.setTextViewText(R.id.c1, "🔥 " + d.optInt("hot") + " hot");
        v.setTextViewText(R.id.c2, "⏰ " + d.optInt("due") + " due");
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "home"));
        v.setOnClickPendingIntent(R.id.c1, WidgetData.open(c, "hot"));
        v.setOnClickPendingIntent(R.id.c2, WidgetData.open(c, "due"));
        refreshButton(c, v);
        return v;
    }
}
