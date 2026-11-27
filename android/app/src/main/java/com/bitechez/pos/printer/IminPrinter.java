package com.bitechez.pos.printer;

import android.content.Context;
import android.os.Build;

import java.lang.reflect.Method;
import java.util.Locale;

/**
 * iMin built-in printers, through iMin's printer SDK. SDK 2.0 (PrinterHelper) on newer Android, SDK 1.0
 * (IminPrintUtils) on older devices, as iMin's own plugin does. Called by reflection so a missing or changed SDK
 * shows a plain error instead of crashing the app.
 */
class IminPrinter {
    private final Context ctx;
    private Object helper; // SDK 2.0
    private Object utils;  // SDK 1.0
    private Object connectType;

    IminPrinter(Context ctx) {
        this.ctx = ctx;
    }

    private static boolean isImin() {
        return (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(Locale.ROOT).contains("imin");
    }

    void connect() {
        if (!isImin() || helper != null || utils != null) return;
        try {
            if (Build.VERSION.SDK_INT >= 32) {
                Class<?> c = Class.forName("com.imin.printer.PrinterHelper");
                helper = c.getMethod("getInstance").invoke(null);
                c.getMethod("initPrinterService", Context.class).invoke(helper, ctx);
            } else {
                Class<?> c = Class.forName("com.imin.printerlib.IminPrintUtils");
                utils = c.getMethod("getInstance", Context.class).invoke(null, ctx);
                Class<?> t = Class.forName("com.imin.printerlib.IminPrintUtils$PrintConnectType");
                String model = Build.MODEL == null ? "" : Build.MODEL;
                String name = model.contains("M2-203") || model.contains("M2-202") || model.contains("M2-Pro") ? "SPI" : "USB";
                for (Object o : t.getEnumConstants()) if (o.toString().equals(name)) connectType = o;
                c.getMethod("resetDevice").invoke(utils);
                c.getMethod("initPrinter", t).invoke(utils, connectType);
            }
        } catch (Throwable e) {
            helper = null;
            utils = null;
        }
    }

    boolean available() {
        connect();
        return helper != null || utils != null;
    }

    String sdkName() {
        return helper != null ? "iMin SDK 2" : "iMin SDK 1";
    }

    private int status() throws Exception {
        if (helper != null) return (Integer) helper.getClass().getMethod("getPrinterStatus").invoke(helper);
        Class<?> t = Class.forName("com.imin.printerlib.IminPrintUtils$PrintConnectType");
        return (Integer) utils.getClass().getMethod("getPrinterStatus", t).invoke(utils, connectType);
    }

    /** iMin status codes: 0 ready; others per iMin's documentation. */
    String problem() {
        if (!available()) return "The iMin printer SDK is not available";
        try {
            int st = status();
            switch (st) {
                case 0: return "";
                case 3: return "Printer cover is open";
                case 7: return "Out of paper";
                case 8: return "Paper is running low";
                case -1: return "Printer is not connected";
                default: return "";
            }
        } catch (Throwable e) {
            return "";
        }
    }

    void print(byte[] data) throws Exception {
        if (!available()) throw new Exception("The iMin printer SDK did not start on this terminal.");
        String p = problem();
        if (!p.isEmpty()) throw new Exception(p);
        try {
            if (helper != null) {
                Method m = null;
                for (Method x : helper.getClass().getMethods()) if (x.getName().equals("sendRAWData") && x.getParameterTypes().length == 2 && x.getParameterTypes()[0] == byte[].class) m = x;
                if (m == null) throw new Exception("This iMin SDK has no raw printing");
                m.invoke(helper, data, null);
            } else {
                utils.getClass().getMethod("sendRAWData", byte[].class).invoke(utils, (Object) data);
            }
        } catch (java.lang.reflect.InvocationTargetException e) {
            Throwable c = e.getCause() == null ? e : e.getCause();
            throw new Exception("The iMin printer refused the job: " + c.getMessage());
        }
        // The SDK queues the data; check the printer is still fine afterwards.
        Thread.sleep(300);
        String after = problem();
        if (!after.isEmpty()) throw new Exception(after);
    }
}
