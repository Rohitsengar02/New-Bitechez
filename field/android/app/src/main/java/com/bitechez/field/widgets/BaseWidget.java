package com.bitechez.field.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.widget.RemoteViews;
import com.bitechez.field.R;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * Shared widget behaviour: draw from the saved snapshot, show a sign-in card when signed out, and refresh
 * from the server about every half hour (or when the refresh button is tapped).
 */
public abstract class BaseWidget extends AppWidgetProvider {
    static final long STALE_MS = 25 * 60 * 1000L;
    private static long lastKick;

    /** Builds the widget from the snapshot (never null here). */
    abstract RemoteViews build(Context c, JSONObject d, int widthDp, int heightDp);

    /** Quick add works without data. */
    boolean needsData() {
        return true;
    }

    /** The map widgets need the rendered map picture. */
    boolean needsMap() {
        return false;
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) draw(c, m, id);
        boolean kick = false, fetch = false;
        if (WidgetData.signedIn(c) && WidgetData.due(c, STALE_MS)) kick = fetch = true;
        else if (needsMap() && WidgetData.mapBitmap(c) == null && WidgetData.data(c) != null && System.currentTimeMillis() - lastKick > 60_000) kick = true;
        if (kick) {
            lastKick = System.currentTimeMillis();
            final PendingResult r = goAsync();
            WidgetData.refreshAsync(c, fetch, r::finish);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        draw(c, m, id);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (WidgetData.ACTION_REFRESH.equals(intent.getAction())) {
            lastKick = System.currentTimeMillis();
            final PendingResult r = goAsync();
            WidgetData.refreshAsync(c, WidgetData.signedIn(c), r::finish);
            return;
        }
        super.onReceive(c, intent);
    }

    void draw(Context c, AppWidgetManager m, int id) {
        Bundle o = m.getAppWidgetOptions(id);
        int w = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int h = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (w <= 0) w = 250;
        if (h <= 0) h = 180;
        RemoteViews v;
        JSONObject d = WidgetData.data(c);
        try {
            if (!needsData()) v = build(c, d == null ? new JSONObject() : d, w, h);
            else if (!WidgetData.signedIn(c)) v = signedOut(c, R.string.w_sign_in);
            else if (d == null) v = signedOut(c, R.string.w_loading);
            else v = build(c, d, w, h);
        } catch (Exception e) {
            v = signedOut(c, R.string.w_loading);
        }
        m.updateAppWidget(id, v);
    }

    RemoteViews signedOut(Context c, int msg) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.w_signed_out);
        v.setTextViewText(R.id.msg, c.getString(msg));
        v.setOnClickPendingIntent(R.id.root, WidgetData.open(c, "home"));
        return v;
    }

    void refreshButton(Context c, RemoteViews v) {
        v.setOnClickPendingIntent(R.id.refresh, WidgetData.refresh(c, getClass()));
    }

    // ---------------------------------------------------------------- helpers

    static int px(int dp) {
        return Math.round(dp * Resources.getSystem().getDisplayMetrics().density);
    }

    /** Pictures sent to the launcher are kept small (it copies them across processes). */
    static int clampPx(int dp, int max) {
        return Math.max(40, Math.min(max, px(dp)));
    }

    static Date parseIso(String s) {
        if (s == null || s.length() < 19 || "null".equals(s)) return null;
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            return f.parse(s.substring(0, 19));
        } catch (Exception e) {
            return null;
        }
    }

    static String time(String iso) {
        Date d = parseIso(iso);
        return d == null ? "" : new SimpleDateFormat("h:mm a", Locale.US).format(d);
    }

    /** "2026-12-03" → Today / Tomorrow / Overdue / 5 Dec. */
    static String dayLabel(String ymd) {
        if (ymd == null || ymd.length() < 10) return "";
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("Asia/Kolkata"));
            String today = f.format(new Date());
            String tomorrow = f.format(new Date(System.currentTimeMillis() + 86_400_000L));
            String d = ymd.substring(0, 10);
            if (d.equals(today)) return "Today";
            if (d.equals(tomorrow)) return "Tomorrow";
            if (d.compareTo(today) < 0) return "Overdue · " + new SimpleDateFormat("d MMM", Locale.US).format(f.parse(d));
            return new SimpleDateFormat("EEE d MMM", Locale.US).format(f.parse(d));
        } catch (Exception e) {
            return ymd;
        }
    }

    static String ago(String iso) {
        Date d = parseIso(iso);
        if (d == null) return "";
        long min = (System.currentTimeMillis() - d.getTime()) / 60_000;
        if (min < 1) return "just now";
        if (min < 60) return min + " min ago";
        if (min < 24 * 60) return (min / 60) + " h ago";
        Calendar c = Calendar.getInstance();
        c.setTime(d);
        return new SimpleDateFormat("d MMM", Locale.US).format(d);
    }

    static String km(double km) {
        return km < 10 ? String.format(Locale.US, "%.1f km", km) : Math.round(km) + " km";
    }

    static String nameOf(JSONObject d) {
        String n = d.optString("name", "");
        int sp = n.indexOf(' ');
        return sp > 0 ? n.substring(0, sp) : n;
    }

    static String statusLabel(String s) {
        if ("follow_up".equals(s)) return "Follow-up";
        if ("demo".equals(s)) return "Demo";
        if ("won".equals(s)) return "Won";
        if ("lost".equals(s)) return "Lost";
        return "New";
    }

    /** The shared route picture cut to this widget's shape. */
    static Bitmap mapFor(Context c, int wDp, int hDp) {
        Bitmap src = WidgetData.mapBitmap(c);
        if (src == null) return null;
        Bitmap out = Draw.fit(src, wDp / (float) Math.max(1, hDp), 0.07f);
        int maxW = 640;
        if (out != null && out.getWidth() > maxW) {
            Bitmap s = Bitmap.createScaledBitmap(out, maxW, Math.round(out.getHeight() * maxW / (float) out.getWidth()), true);
            out.recycle();
            out = s;
        }
        return out;
    }
}
