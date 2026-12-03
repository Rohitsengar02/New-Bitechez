package com.bitechez.field.widgets;

import android.content.Context;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONObject;

/** 1. Live map: today's route outline, where you are, and a big Add visit button. */
public class LiveMapWidget extends BaseWidget {
    @Override
    boolean needsMap() {
        return true;
    }

    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_map);
        JSONObject route = d.optJSONObject("route");
        double km = route == null ? 0 : route.optDouble("km", 0);
        boolean live = false;
        JSONObject pos = d.optJSONObject("pos");
        if (pos != null) {
            java.util.Date at = parseIso(pos.optString("at", null));
            live = at != null && System.currentTimeMillis() - at.getTime() < 10 * 60_000L;
        }
        v.setTextViewText(R.id.chip, (live ? "● Live" : "○ Offline") + " · " + km(km));
        v.setTextColor(R.id.chip, live ? 0xFF6EF0A6 : 0xFFFFFFFF);
        Bitmap map = mapFor(c, w, h);
        if (map != null) {
            v.setImageViewBitmap(R.id.map, map);
            v.setViewVisibility(R.id.empty, View.GONE);
        } else {
            v.setViewVisibility(R.id.empty, View.VISIBLE);
        }
        int today = d.optInt("today"), stops = route == null || route.optJSONArray("visits") == null ? 0 : route.optJSONArray("visits").length();
        String since = route == null ? "" : time(route.optString("firstAt", null));
        v.setTextViewText(R.id.stat, today + (today == 1 ? " visit" : " visits") + (since.isEmpty() ? "" : "\nsince " + since));
        if (stops == 0 && today == 0) v.setTextViewText(R.id.stat, c.getString(R.string.w_go));
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "map"));
        v.setOnClickPendingIntent(R.id.add, WidgetData.open(c, "add-visit"));
        refreshButton(c, v);
        return v;
    }
}
