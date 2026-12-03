package com.bitechez.field.widgets;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** 10. Team: for admins, who is live and today's top people; for the team, your today, week and month. */
public class TeamWidget extends BaseWidget {
    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_tiles);
        JSONObject team = d.optJSONObject("team");
        v.setViewVisibility(PipelineWidget.T[3], View.GONE);
        if (team != null) {
            v.setTextViewText(R.id.label, c.getString(R.string.w_team));
            set(v, 0, team.optInt("live"), "Live now", 0xFF6EF0A6);
            set(v, 1, team.optInt("active"), "Team", 0xFFFFFFFF);
            set(v, 2, team.optInt("today"), "Visits today", 0xFFFDBA74);
            JSONArray top = team.optJSONArray("top");
            StringBuilder s = new StringBuilder();
            String[] medal = { "🥇", "🥈", "🥉" };
            for (int i = 0; top != null && i < top.length() && i < 3; i++) {
                JSONObject t = top.optJSONObject(i);
                if (s.length() > 0) s.append("   ");
                s.append(medal[i]).append(' ').append(t.optString("name")).append(" ").append(t.optInt("today"));
            }
            v.setViewVisibility(R.id.sub, View.VISIBLE);
            v.setTextViewText(R.id.sub, s.length() > 0 ? s.toString() : "No visits yet today");
            v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "team"));
            for (int i = 0; i < 3; i++) v.setOnClickPendingIntent(PipelineWidget.T[i], WidgetData.open(c, i == 0 ? "map" : "team"));
        } else {
            v.setTextViewText(R.id.label, "HI " + nameOf(d).toUpperCase(java.util.Locale.ROOT));
            set(v, 0, d.optInt("today"), "Today", 0xFF6EF0A6);
            set(v, 1, d.optInt("week"), "This week", 0xFFFFFFFF);
            set(v, 2, d.optInt("month"), "This month", 0xFFFDBA74);
            v.setViewVisibility(R.id.sub, View.VISIBLE);
            v.setTextViewText(R.id.sub, "🏆 See where you stand on the leaderboard ›");
            v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "leaderboard"));
            for (int i = 0; i < 3; i++) v.setOnClickPendingIntent(PipelineWidget.T[i], WidgetData.open(c, "leaderboard"));
        }
        refreshButton(c, v);
        return v;
    }

    private static void set(RemoteViews v, int i, int n, String label, int color) {
        v.setTextViewText(PipelineWidget.N[i], String.valueOf(n));
        v.setTextColor(PipelineWidget.N[i], color);
        v.setTextViewText(PipelineWidget.L[i], label);
    }
}
