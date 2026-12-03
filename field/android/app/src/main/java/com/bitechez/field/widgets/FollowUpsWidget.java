package com.bitechez.field.widgets;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** 6. Next follow-ups, each with a call button. */
public class FollowUpsWidget extends BaseWidget {
    static final int[] ROW = { R.id.row1, R.id.row2, R.id.row3 };
    static final int[] DOT = { R.id.dot1, R.id.dot2, R.id.dot3 };
    static final int[] NAME = { R.id.name1, R.id.name2, R.id.name3 };
    static final int[] META = { R.id.meta1, R.id.meta2, R.id.meta3 };
    static final int[] ACT = { R.id.act1, R.id.act2, R.id.act3 };

    static int rowsFor(int h) {
        return h < 150 ? 2 : 3;
    }

    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_list);
        v.setTextViewText(R.id.label, c.getString(R.string.w_followups));
        int due = d.optInt("due");
        v.setTextViewText(R.id.count, due + " due");
        JSONArray a = d.optJSONArray("followUps");
        int n = a == null ? 0 : Math.min(a.length(), rowsFor(h));
        for (int i = 0; i < ROW.length; i++) {
            if (i >= n) {
                v.setViewVisibility(ROW[i], View.GONE);
                continue;
            }
            JSONObject f = a.optJSONObject(i);
            v.setViewVisibility(ROW[i], View.VISIBLE);
            v.setTextViewText(NAME[i], f.optString("restoName"));
            String when = dayLabel(f.optString("followUpAt", ""));
            String who = f.optString("ownerName", "");
            v.setTextViewText(META[i], when + (who.isEmpty() || "null".equals(who) ? "" : " · " + who));
            boolean late = when.startsWith("Overdue") || when.equals("Today");
            v.setInt(DOT[i], "setColorFilter", late ? 0xFFF99307 : 0xFF4ADE80);
            String mobile = f.optString("mobile", "");
            if (mobile.isEmpty() || "null".equals(mobile)) v.setViewVisibility(ACT[i], View.GONE);
            else {
                v.setViewVisibility(ACT[i], View.VISIBLE);
                v.setOnClickPendingIntent(ACT[i], WidgetData.dial(c, mobile));
            }
            v.setOnClickPendingIntent(ROW[i], WidgetData.open(c, "visit:" + f.optString("id")));
        }
        v.setViewVisibility(R.id.empty, n == 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.empty, c.getString(R.string.w_no_followups));
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "due"));
        refreshButton(c, v);
        return v;
    }
}
