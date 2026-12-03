package com.bitechez.field.widgets;

import android.content.Context;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** 9. My route today: distance, stops, day start, and the route outline. */
public class RouteWidget extends BaseWidget {
    @Override
    boolean needsMap() {
        return true;
    }

    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_route);
        JSONObject route = d.optJSONObject("route");
        double km = route == null ? 0 : route.optDouble("km", 0);
        JSONArray visits = route == null ? null : route.optJSONArray("visits");
        int stops = visits == null ? 0 : visits.length();
        v.setTextViewText(R.id.big, km(km));
        String since = route == null ? "" : time(route.optString("firstAt", null));
        v.setTextViewText(R.id.sub, stops + (stops == 1 ? " stop" : " stops") + (since.isEmpty() ? "" : " · since " + since));
        JSONObject day = d.optJSONObject("day");
        String started = day == null ? "" : time(day.optString("startedAt", null));
        String ended = day == null ? "" : time(day.optString("endedAt", null));
        if (!ended.isEmpty()) v.setTextViewText(R.id.day, "Day done " + started + "–" + ended);
        else if (!started.isEmpty()) v.setTextViewText(R.id.day, "● On duty since " + started);
        else v.setTextViewText(R.id.day, "Start your day ›");
        Bitmap map = mapFor(c, Math.round(w * 0.5f), h - 16);
        if (map != null) {
            v.setImageViewBitmap(R.id.map, map);
            v.setViewVisibility(R.id.empty, View.GONE);
        } else v.setViewVisibility(R.id.empty, View.VISIBLE);
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "map"));
        v.setOnClickPendingIntent(R.id.day, WidgetData.open(c, "home"));
        return v;
    }
}
