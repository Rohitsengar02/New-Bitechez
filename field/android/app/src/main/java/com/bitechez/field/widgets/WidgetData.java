package com.bitechez.field.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import com.bitechez.field.MainActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** The widgets' data: a JSON snapshot from the app (or fetched with the saved sign-in), and the rendered map. */
public final class WidgetData {
    static final String PREFS = "bitechez_field_widgets";
    static final String SCHEME = "bitechezfield";
    public static final String ACTION_REFRESH = "com.bitechez.field.WIDGET_REFRESH";
    static final String MAP_FILE = "widget_map.png";

    static final Class<?>[] PROVIDERS = {
        LiveMapWidget.class, TodayWidget.class, QuickAddWidget.class, GoalWidget.class, WeekWidget.class,
        FollowUpsWidget.class, RecentWidget.class, PipelineWidget.class, RouteWidget.class, TeamWidget.class
    };
    static final String[] KINDS = { "live_map", "today", "quick_add", "goal", "week", "followups", "recent", "pipeline", "route", "team" };

    private WidgetData() {}

    static Class<?> providerFor(String kind) {
        for (int i = 0; i < KINDS.length; i++) if (KINDS[i].equals(kind)) return PROVIDERS[i];
        return null;
    }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void save(Context c, String data, String token, String base) {
        prefs(c).edit().putString("data", data).putString("token", token).putString("base", base).putLong("fetchedAt", System.currentTimeMillis()).apply();
    }

    static void clear(Context c) {
        prefs(c).edit().clear().apply();
        new File(c.getFilesDir(), MAP_FILE).delete();
    }

    static boolean signedIn(Context c) {
        String t = prefs(c).getString("token", "");
        return t != null && !t.isEmpty();
    }

    static JSONObject data(Context c) {
        try {
            String s = prefs(c).getString("data", null);
            return s == null ? null : new JSONObject(s);
        } catch (Exception e) {
            return null;
        }
    }

    /** True when the last fetch attempt (good or not) is older than ms: avoids a refresh loop while offline. */
    static boolean due(Context c, long ms) {
        long last = Math.max(prefs(c).getLong("fetchedAt", 0), prefs(c).getLong("triedAt", 0));
        return System.currentTimeMillis() - last > ms;
    }

    /** Fetches a fresh snapshot with the saved sign-in. Runs off the main thread. */
    static boolean fetch(Context c) {
        SharedPreferences p = prefs(c);
        String token = p.getString("token", ""), base = p.getString("base", "");
        if (token == null || token.isEmpty() || base == null || base.isEmpty()) return false;
        p.edit().putLong("triedAt", System.currentTimeMillis()).apply();
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(base.replaceAll("/$", "") + "/api/field/widget").openConnection();
            h.setConnectTimeout(10000);
            h.setReadTimeout(12000);
            h.setRequestProperty("Authorization", "Bearer " + token);
            h.setRequestProperty("Accept", "application/json");
            int code = h.getResponseCode();
            if (code == 401 || code == 403) {
                p.edit().remove("token").apply();
                return false;
            }
            if (code != 200) return false;
            String body = new String(readAll(h.getInputStream()), "UTF-8");
            new JSONObject(body);
            p.edit().putString("data", body).putLong("fetchedAt", System.currentTimeMillis()).apply();
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (h != null) h.disconnect();
        }
    }

    static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toByteArray();
    }

    static Bitmap mapBitmap(Context c) {
        File f = new File(c.getFilesDir(), MAP_FILE);
        return f.exists() ? BitmapFactory.decodeFile(f.getAbsolutePath()) : null;
    }

    /** Draws today's route map (needs the internet for the map tiles) and saves it for the map widgets. */
    static void renderMap(Context c, JSONObject d) {
        if (d == null) return;
        if (!hasWidgets(c, LiveMapWidget.class) && !hasWidgets(c, RouteWidget.class)) return;
        try {
            Bitmap b = Draw.routeMap(d, 760, 600);
            File f = new File(c.getFilesDir(), MAP_FILE);
            if (b == null) {
                f.delete();
                return;
            }
            FileOutputStream out = new FileOutputStream(f);
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
            out.close();
        } catch (Exception ignored) {
        }
    }

    static boolean hasWidgets(Context c, Class<?> cls) {
        int[] ids = AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, cls));
        return ids != null && ids.length > 0;
    }

    /** Redraws every placed widget. */
    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (Class<?> cls : PROVIDERS) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, cls));
            if (ids == null || ids.length == 0) continue;
            Intent i = new Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setClass(c, cls).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
            c.sendBroadcast(i);
        }
    }

    static void refreshAsync(final Context ctx, final boolean fetch, final Runnable done) {
        final Context c = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                if (fetch) fetch(c);
                renderMap(c, data(c));
                updateAll(c);
            } finally {
                if (done != null) done.run();
            }
        }, "field-widgets").start();
    }

    /** Opens the app on a screen (home, add-visit, map, visit:<id>, ...). */
    static PendingIntent open(Context c, String route) {
        Intent i = new Intent(c, MainActivity.class)
            .setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse(SCHEME + "://open/" + Uri.encode(route)))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, route.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent refresh(Context c, Class<?> cls) {
        Intent i = new Intent(ACTION_REFRESH).setClass(c, cls);
        return PendingIntent.getBroadcast(c, cls.getName().hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent dial(Context c, String mobile) {
        Intent i = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:+91" + mobile)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, ("dial" + mobile).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
