package com.bitechez.field.widgets;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONObject;

/** 8. Pipeline: new, follow-up, demo and won counts. */
public class PipelineWidget extends BaseWidget {
    static final int[] T = { R.id.t1, R.id.t2, R.id.t3, R.id.t4 };
    static final int[] N = { R.id.n1, R.id.n2, R.id.n3, R.id.n4 };
    static final int[] L = { R.id.l1, R.id.l2, R.id.l3, R.id.l4 };

    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_tiles);
        v.setTextViewText(R.id.label, c.getString(R.string.w_pipeline));
        String[] keys = { "new", "followUp", "demo", "won" };
        String[] labels = { "New", "Follow-up", "Demo", "Won" };
        String[] status = { "new", "follow_up", "demo", "won" };
        String[] route = { "visits", "due", "visits", "visits" };
        for (int i = 0; i < 4; i++) {
            v.setTextViewText(N[i], String.valueOf(d.optInt(keys[i])));
            v.setTextColor(N[i], i == 0 ? 0xFF7DD3FC : Draw.statusColor(status[i]) | 0xFF000000);
            v.setTextViewText(L[i], labels[i]);
            v.setOnClickPendingIntent(T[i], WidgetData.open(c, route[i]));
        }
        v.setTextColor(N[3], 0xFF4ADE80);
        if (h >= 140) {
            v.setViewVisibility(R.id.sub, View.VISIBLE);
            v.setTextViewText(R.id.sub, "🔥 " + d.optInt("hot") + " hot leads open · " + d.optInt("due") + " follow-ups due");
        }
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "visits"));
        refreshButton(c, v);
        return v;
    }
}
