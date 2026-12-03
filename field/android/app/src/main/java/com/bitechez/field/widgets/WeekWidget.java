package com.bitechez.field.widgets;

import android.content.Context;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONObject;

/** 5. This week: seven bars, today in green. */
public class WeekWidget extends BaseWidget {
    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_week);
        int week = d.optInt("week");
        v.setTextViewText(R.id.total, week + (week == 1 ? " visit" : " visits"));
        int bw = clampPx(w - 28, 640), bh = clampPx(Math.max(50, h - 80), 300);
        v.setImageViewBitmap(R.id.bars, Draw.bars(bw, bh, d.optJSONArray("days")));
        v.setTextViewText(R.id.sub, "This month " + d.optInt("month") + " · Won " + d.optInt("won") + " · Streak " + d.optInt("streak") + "d");
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "visits"));
        refreshButton(c, v);
        return v;
    }
}
