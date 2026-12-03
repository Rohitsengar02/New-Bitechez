package com.bitechez.field.widgets;

import android.content.Context;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import org.json.JSONObject;

/** 3. Quick add: one tap straight to a new visit. */
public class QuickAddWidget extends BaseWidget {
    @Override
    boolean needsData() {
        return false;
    }

    @Override
    RemoteViews build(Context c, JSONObject d, int w, int h) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_quick_add);
        if (d.has("today")) v.setTextViewText(R.id.sub, d.optInt("today") + " today · tap to log a restaurant");
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "add-visit"));
        return v;
    }
}
