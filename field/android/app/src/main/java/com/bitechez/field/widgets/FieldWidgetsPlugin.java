package com.bitechez.field.widgets;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Bridge between the web app and the home-screen widgets. */
@CapacitorPlugin(name = "FieldWidgets")
public class FieldWidgetsPlugin extends Plugin {
    private static String pending;

    static String routeOf(Intent i) {
        if (i == null) return null;
        Uri u = i.getData();
        if (u == null || !WidgetData.SCHEME.equals(u.getScheme())) return null;
        return u.getLastPathSegment();
    }

    @Override
    public void load() {
        if (getActivity() == null) return;
        Intent i = getActivity().getIntent();
        String r = routeOf(i);
        if (r != null) {
            pending = r;
            i.setData(null);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String r = routeOf(intent);
        if (r == null) return;
        intent.setData(null);
        JSObject o = new JSObject();
        o.put("route", r);
        notifyListeners("route", o, true);
    }

    @PluginMethod
    public void consumeRoute(PluginCall call) {
        JSObject o = new JSObject();
        o.put("route", pending);
        pending = null;
        call.resolve(o);
    }

    @PluginMethod
    public void save(PluginCall call) {
        WidgetData.save(getContext(), call.getString("data", "{}"), call.getString("token", ""), call.getString("base", ""));
        WidgetData.refreshAsync(getContext(), false, null);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        WidgetData.clear(getContext());
        WidgetData.updateAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void pinWidget(PluginCall call) {
        boolean ok = false;
        Class<?> cls = WidgetData.providerFor(call.getString("kind", ""));
        if (cls != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AppWidgetManager m = getContext().getSystemService(AppWidgetManager.class);
            if (m != null && m.isRequestPinAppWidgetSupported()) ok = m.requestPinAppWidget(new ComponentName(getContext(), cls), null, null);
        }
        JSObject o = new JSObject();
        o.put("ok", ok);
        call.resolve(o);
    }
}
