package com.bitechez.field.widgets;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Pictures for the widgets: the goal ring, the week bars and today's route on a map. */
final class Draw {
    private Draw() {}

    static final int GREEN = Color.parseColor("#0FB866");
    static final int GREEN_LIGHT = Color.parseColor("#4ADE80");
    static final int SAFFRON = Color.parseColor("#FDBA74");

    static int statusColor(String s) {
        if ("follow_up".equals(s)) return Color.parseColor("#F99307");
        if ("demo".equals(s)) return Color.parseColor("#8B5CF6");
        if ("won".equals(s)) return GREEN;
        if ("lost".equals(s)) return Color.parseColor("#8A9893");
        return Color.parseColor("#0EA5E9");
    }

    /** A glassy ring that fills with today's visits against the goal. */
    static Bitmap ring(int size, int value, int target) {
        Bitmap b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        float stroke = size * 0.11f;
        RectF r = new RectF(stroke, stroke, size - stroke, size - stroke);
        Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        track.setStyle(Paint.Style.STROKE);
        track.setStrokeWidth(stroke);
        track.setColor(Color.argb(60, 255, 255, 255));
        c.drawArc(r, 0, 360, false, track);
        float p = Math.min(1f, value / (float) Math.max(1, target));
        Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
        arc.setStyle(Paint.Style.STROKE);
        arc.setStrokeWidth(stroke);
        arc.setStrokeCap(Paint.Cap.ROUND);
        arc.setShader(new LinearGradient(0, 0, size, size, GREEN_LIGHT, p >= 1 ? SAFFRON : Color.WHITE, Shader.TileMode.CLAMP));
        arc.setShadowLayer(stroke * 0.6f, 0, 0, Color.argb(120, 74, 222, 128));
        if (p > 0) c.drawArc(r, -90, Math.max(4, 360 * p), false, arc);
        Paint num = new Paint(Paint.ANTI_ALIAS_FLAG);
        num.setColor(Color.WHITE);
        num.setTextAlign(Paint.Align.CENTER);
        num.setTypeface(Typeface.create("sans-serif-black", Typeface.BOLD));
        num.setTextSize(size * 0.3f);
        c.drawText(String.valueOf(value), size / 2f, size / 2f + size * 0.06f, num);
        Paint sub = new Paint(Paint.ANTI_ALIAS_FLAG);
        sub.setColor(Color.argb(200, 255, 255, 255));
        sub.setTextAlign(Paint.Align.CENTER);
        sub.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        sub.setTextSize(size * 0.11f);
        c.drawText("of " + target, size / 2f, size / 2f + size * 0.2f, sub);
        return b;
    }

    /** Seven rounded bars, today's highlighted. */
    static Bitmap bars(int w, int h, JSONArray days) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        int n = days == null ? 0 : days.length();
        if (n == 0) return b;
        int max = 1;
        for (int i = 0; i < n; i++) max = Math.max(max, days.optJSONObject(i).optInt("n"));
        float labelH = h * 0.18f, gap = w * 0.035f, bw = (w - gap * (n - 1)) / n, top = h * 0.14f;
        Paint bar = new Paint(Paint.ANTI_ALIAS_FLAG);
        Paint lbl = new Paint(Paint.ANTI_ALIAS_FLAG);
        lbl.setColor(Color.argb(190, 255, 255, 255));
        lbl.setTextAlign(Paint.Align.CENTER);
        lbl.setTextSize(labelH * 0.62f);
        lbl.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        Paint val = new Paint(lbl);
        val.setColor(Color.WHITE);
        String[] wd = { "S", "M", "T", "W", "T", "F", "S" };
        for (int i = 0; i < n; i++) {
            JSONObject d = days.optJSONObject(i);
            int v = d.optInt("n");
            float x = i * (bw + gap);
            float area = h - labelH - top;
            float bh = Math.max(bw * 0.35f, area * v / (float) max);
            RectF r = new RectF(x, h - labelH - bh, x + bw, h - labelH);
            boolean today = i == n - 1;
            bar.setShader(today ? new LinearGradient(0, r.top, 0, r.bottom, GREEN_LIGHT, GREEN, Shader.TileMode.CLAMP) : null);
            bar.setColor(today ? GREEN : v > 0 ? Color.argb(150, 255, 255, 255) : Color.argb(55, 255, 255, 255));
            c.drawRoundRect(r, bw / 2.4f, bw / 2.4f, bar);
            if (v > 0) c.drawText(String.valueOf(v), x + bw / 2, r.top - labelH * 0.2f, val);
            String day = d.optString("day", "");
            String label = "";
            try {
                java.util.Calendar cal = java.util.Calendar.getInstance();
                cal.set(Integer.parseInt(day.substring(0, 4)), Integer.parseInt(day.substring(5, 7)) - 1, Integer.parseInt(day.substring(8, 10)));
                label = wd[cal.get(java.util.Calendar.DAY_OF_WEEK) - 1];
            } catch (Exception ignored) {
            }
            c.drawText(label, x + bw / 2, h - labelH * 0.15f, lbl);
        }
        return b;
    }

    // ---------------------------------------------------------------- route map (free Google tiles, no key)

    private static double wx(double lng, int z) { return (lng + 180) / 360 * 256 * (1 << z); }
    private static double wy(double lat, int z) {
        double s = Math.sin(Math.toRadians(Math.max(-85, Math.min(85, lat))));
        return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * (1 << z);
    }

    static Bitmap routeMap(JSONObject d, int w, int h) {
        JSONObject route = d.optJSONObject("route");
        JSONObject pos = d.optJSONObject("pos");
        List<double[]> line = new ArrayList<>();
        List<double[]> pts = new ArrayList<>();
        List<String> st = new ArrayList<>();
        if (route != null) {
            JSONArray a = route.optJSONArray("points");
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONArray p = a.optJSONArray(i);
                if (p != null) line.add(new double[] { p.optDouble(0), p.optDouble(1) });
            }
            JSONArray v = route.optJSONArray("visits");
            for (int i = 0; v != null && i < v.length(); i++) {
                JSONArray p = v.optJSONArray(i);
                if (p != null) {
                    pts.add(new double[] { p.optDouble(0), p.optDouble(1) });
                    st.add(p.optString(2));
                }
            }
        }
        double[] me = pos != null ? new double[] { pos.optDouble("lat"), pos.optDouble("lng") } : null;
        List<double[]> all = new ArrayList<>(line);
        all.addAll(pts);
        if (me != null) all.add(me);
        if (all.isEmpty()) return null;
        double minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
        for (double[] p : all) {
            minLat = Math.min(minLat, p[0]); maxLat = Math.max(maxLat, p[0]);
            minLng = Math.min(minLng, p[1]); maxLng = Math.max(maxLng, p[1]);
        }
        // Widgets crop this picture to shapes from square to wide, so the route must fit the middle part.
        double fitW = Math.min(w, h) - 120, fitH = Math.min(h, w / 1.6) - 150;
        int z = 17;
        while (z > 4 && (wx(maxLng, z) - wx(minLng, z) > fitW || wy(minLat, z) - wy(maxLat, z) > fitH)) z--;
        double cx = (wx(minLng, z) + wx(maxLng, z)) / 2, cy = (wy(minLat, z) + wy(maxLat, z)) / 2 + 20;
        double left = cx - w / 2.0, top = cy - h / 2.0;

        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        c.drawColor(Color.parseColor("#E8EFEC"));
        int n = 1 << z;
        int tx0 = (int) Math.floor(left / 256), tx1 = (int) Math.floor((left + w) / 256);
        int ty0 = (int) Math.floor(top / 256), ty1 = (int) Math.floor((top + h) / 256);
        Paint tilePaint = new Paint(Paint.FILTER_BITMAP_FLAG);
        for (int tx = tx0; tx <= tx1; tx++) {
            for (int ty = ty0; ty <= ty1; ty++) {
                if (ty < 0 || ty >= n) continue;
                Bitmap t = tile(((tx % n) + n) % n, ty, z);
                if (t != null) c.drawBitmap(t, (float) (tx * 256 - left), (float) (ty * 256 - top), tilePaint);
            }
        }
        // A soft green glass wash so the map matches the widgets.
        Paint wash = new Paint();
        wash.setShader(new LinearGradient(0, 0, 0, h, Color.argb(30, 15, 184, 102), Color.argb(150, 8, 40, 28), Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, wash);

        if (line.size() > 1) {
            Path p = new Path();
            for (int i = 0; i < line.size(); i++) {
                float x = (float) (wx(line.get(i)[1], z) - left), y = (float) (wy(line.get(i)[0], z) - top);
                if (i == 0) p.moveTo(x, y); else p.lineTo(x, y);
            }
            Paint casing = new Paint(Paint.ANTI_ALIAS_FLAG);
            casing.setStyle(Paint.Style.STROKE);
            casing.setStrokeJoin(Paint.Join.ROUND);
            casing.setStrokeCap(Paint.Cap.ROUND);
            casing.setStrokeWidth(16);
            casing.setColor(Color.WHITE);
            casing.setShadowLayer(8, 0, 2, Color.argb(90, 0, 0, 0));
            c.drawPath(p, casing);
            Paint stroke = new Paint(casing);
            stroke.clearShadowLayer();
            stroke.setStrokeWidth(8);
            stroke.setColor(GREEN);
            c.drawPath(p, stroke);
            float sx = (float) (wx(line.get(0)[1], z) - left), sy = (float) (wy(line.get(0)[0], z) - top);
            dot(c, sx, sy, 9, GREEN);
        }
        for (int i = 0; i < pts.size(); i++) {
            float x = (float) (wx(pts.get(i)[1], z) - left), y = (float) (wy(pts.get(i)[0], z) - top);
            dot(c, x, y, 13, statusColor(st.get(i)));
        }
        if (me != null) {
            float x = (float) (wx(me[1], z) - left), y = (float) (wy(me[0], z) - top);
            Paint halo = new Paint(Paint.ANTI_ALIAS_FLAG);
            halo.setColor(Color.argb(70, 37, 99, 235));
            c.drawCircle(x, y, 30, halo);
            dot(c, x, y, 13, Color.parseColor("#2563EB"));
        }
        return b;
    }

    /** Crops the shared map to a widget's shape (centre crop) and rounds its corners. */
    static Bitmap fit(Bitmap src, float aspect, float radiusFrac) {
        if (src == null) return null;
        int sw = src.getWidth(), sh = src.getHeight();
        int w = sw, h = Math.round(sw / aspect);
        if (h > sh) {
            h = sh;
            w = Math.round(sh * aspect);
        }
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        float r = Math.min(w, h) * radiusFrac;
        c.drawRoundRect(new RectF(0, 0, w, h), r, r, p);
        p.setXfermode(new android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.SRC_IN));
        int x = (sw - w) / 2, y = (sh - h) / 2;
        c.drawBitmap(src, new android.graphics.Rect(x, y, x + w, y + h), new RectF(0, 0, w, h), p);
        return out;
    }

    private static void dot(Canvas c, float x, float y, float r, int color) {
        Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
        ring.setColor(Color.WHITE);
        ring.setShadowLayer(6, 0, 2, Color.argb(100, 0, 0, 0));
        c.drawCircle(x, y, r + 5, ring);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setColor(color);
        c.drawCircle(x, y, r, fill);
    }

    private static Bitmap tile(int x, int y, int z) {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL("https://mt" + ((x + y) % 4) + ".google.com/vt/lyrs=m&hl=en&gl=IN&x=" + x + "&y=" + y + "&z=" + z).openConnection();
            h.setConnectTimeout(6000);
            h.setReadTimeout(8000);
            h.setRequestProperty("User-Agent", "BiteChezField/1.0 (Android widget)");
            if (h.getResponseCode() != 200) return null;
            byte[] bytes = WidgetData.readAll(h.getInputStream());
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception e) {
            return null;
        } finally {
            if (h != null) h.disconnect();
        }
    }
}
