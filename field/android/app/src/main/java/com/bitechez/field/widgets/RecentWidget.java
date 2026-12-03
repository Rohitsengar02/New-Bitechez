package com.bitechez.field.widgets;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** 7. Recent visits with their status colour. */
public class RecentWidget extends BaseWidget {
    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_list);
        v.setTextViewText(R.id.label, c.getString(R.string.w_recent));
        v.setTextViewText(R.id.count, d.optInt("today") + " today");
        JSONArray a = d.optJSONArray("recent");
        int n = a == null ? 0 : Math.min(a.length(), FollowUpsWidget.rowsFor(h));
        for (int i = 0; i < FollowUpsWidget.ROW.length; i++) {
            int row = FollowUpsWidget.ROW[i];
            if (i >= n) {
                v.setViewVisibility(row, View.GONE);
                continue;
            }
            JSONObject r = a.optJSONObject(i);
            v.setViewVisibility(row, View.VISIBLE);
            v.setTextViewText(FollowUpsWidget.NAME[i], r.optString("restoName"));
            String city = r.optString("city", "");
            String meta = statusLabel(r.optString("status")) + ("hot".equals(r.optString("interest")) ? " · 🔥 hot" : "") + " · " + ago(r.optString("visitedAt", null));
            if (!city.isEmpty() && !"null".equals(city)) meta += " · " + city;
            v.setTextViewText(FollowUpsWidget.META[i], meta);
            v.setInt(FollowUpsWidget.DOT[i], "setColorFilter", Draw.statusColor(r.optString("status")));
            v.setImageViewResource(FollowUpsWidget.ACT[i], R.drawable.ic_w_chevron);
            v.setInt(FollowUpsWidget.ACT[i], "setBackgroundResource", R.drawable.w_pill_glass);
            v.setOnClickPendingIntent(row, WidgetData.open(c, "visit:" + r.optString("id")));
        }
        v.setViewVisibility(R.id.empty, n == 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.empty, c.getString(R.string.w_no_visits));
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "visits"));
        refreshButton(c, v);
        return v;
    }
}
