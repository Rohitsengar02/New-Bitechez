package com.bitechez.field.widgets;

import android.content.Context;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONObject;

/** 4. Daily goal ring with the visit streak. */
public class GoalWidget extends BaseWidget {
    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_goal);
        int today = d.optInt("today"), target = Math.max(1, d.optInt("target", 8));
        int size = clampPx(Math.min(w, h) - 40, 320);
        v.setImageViewBitmap(R.id.ring, Draw.ring(size, today, target));
        v.setTextViewText(R.id.sub, today >= target ? "Goal done 🎉" : c.getString(R.string.w_goal));
        int streak = d.optInt("streak");
        v.setTextViewText(R.id.streak, streak > 0 ? "🔥 " + streak + "-day streak" : "Start a streak today");
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "home"));
        return v;
    }
}
