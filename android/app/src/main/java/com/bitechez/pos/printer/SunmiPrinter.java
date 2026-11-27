package com.bitechez.pos.printer;

import android.content.Context;
import android.os.RemoteException;

import com.sunmi.peripheral.printer.InnerPrinterCallback;
import com.sunmi.peripheral.printer.InnerPrinterManager;
import com.sunmi.peripheral.printer.InnerResultCallback;
import com.sunmi.peripheral.printer.SunmiPrinterService;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Sunmi built-in printers (V/P/T/D series, including the D2mini), through Sunmi's official printer library.
 * Prints in Sunmi's transaction mode, so the result is the printer's own answer (0 = printed), not just "sent".
 */
class SunmiPrinter {
    private final Context ctx;
    private volatile SunmiPrinterService service;
    private volatile boolean bound;

    SunmiPrinter(Context ctx) {
        this.ctx = ctx;
    }

    private final InnerPrinterCallback callback = new InnerPrinterCallback() {
        @Override
        protected void onConnected(SunmiPrinterService s) {
            service = s;
        }

        @Override
        protected void onDisconnected() {
            service = null;
        }
    };

    void connect() {
        if (bound) return;
        try {
            bound = InnerPrinterManager.getInstance().bindService(ctx, callback);
        } catch (Exception e) {
            bound = false;
        }
    }

    private SunmiPrinterService waitService(long ms) throws InterruptedException {
        connect();
        long until = System.currentTimeMillis() + ms;
        while (service == null && bound && System.currentTimeMillis() < until) Thread.sleep(100);
        return service;
    }

    boolean available() {
        try {
            SunmiPrinterService s = waitService(2500);
            return s != null && InnerPrinterManager.getInstance().hasPrinter(s);
        } catch (Exception e) {
            return false;
        }
    }

    String model() {
        try {
            SunmiPrinterService s = service;
            return s == null ? "" : s.getPrinterModal();
        } catch (Exception e) {
            return "";
        }
    }

    /** Sunmi's printer state codes as a sentence; "" when the printer is fine. */
    String problem() {
        try {
            SunmiPrinterService s = waitService(2000);
            if (s == null) return "The Sunmi print service is not running";
            int st = s.updatePrinterState();
            switch (st) {
                case 1: return "";
                case 2: return "Printer is starting up";
                case 3: return "Printer is not responding";
                case 4: return "Out of paper";
                case 5: return "Printer is too hot";
                case 6: return "Printer cover is open";
                case 7: return "Paper cutter error";
                case 505: return "No printer found";
                default: return st > 1 && st < 10 ? "Printer reports a problem (" + st + ")" : "";
            }
        } catch (Exception e) {
            return "";
        }
    }

    void print(byte[] data) throws Exception {
        SunmiPrinterService s = waitService(4000);
        if (s == null) throw new Exception("The Sunmi print service is not running. Restart the terminal and try again.");
        String p = problem();
        if (!p.isEmpty() && !p.startsWith("Printer is starting")) throw new Exception(p);
        final CountDownLatch done = new CountDownLatch(1);
        final AtomicReference<String> err = new AtomicReference<>(null);
        final AtomicReference<Boolean> ran = new AtomicReference<>(false);
        InnerResultCallback cb = new InnerResultCallback() {
            @Override
            public void onRunResult(boolean isSuccess) {
                ran.set(isSuccess);
            }

            @Override
            public void onReturnString(String result) {
            }

            @Override
            public void onRaiseException(int code, String msg) {
                err.set(msg == null || msg.isEmpty() ? "Printer error " + code : msg);
                done.countDown();
            }

            @Override
            public void onPrintResult(int code, String msg) {
                if (code != 0) err.set(msg == null || msg.isEmpty() ? "The printer did not print (" + code + ")" : msg);
                done.countDown();
            }
        };
        try {
            s.enterPrinterBuffer(true);
            s.sendRAWData(data, null);
            s.exitPrinterBufferWithCallback(true, cb);
        } catch (RemoteException e) {
            throw new Exception("The Sunmi print service stopped: " + BzPrinterPlugin.message(e));
        }
        boolean answered = done.await(20, TimeUnit.SECONDS);
        if (err.get() != null) throw new Exception(err.get());
        if (!answered) {
            // Older Sunmi firmware never sends a print result: fall back to the printer's state.
            String after = problem();
            if (!after.isEmpty()) throw new Exception(after);
            if (!Boolean.TRUE.equals(ran.get())) throw new Exception("The Sunmi printer did not confirm the print");
        }
    }
}
