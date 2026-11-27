package com.bitechez.pos.printer;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;

import com.iposprinter.iposprinterservice.IPosPrinterCallback;
import com.iposprinter.iposprinterservice.IPosPrinterService;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Terminals with the iPos system print service (some Telpo, Centerm and other OEM models). The service has no raw
 * ESC/POS call we can rely on, so the receipt goes as plain text lines (no logo or Hindi on these).
 */
class IposPrinter {
    private static final String PKG = "com.iposprinter.iposprinterservice";
    private static final String ACTION = "com.iposprinter.iposprinterservice.IPosPrintService";
    private final Context ctx;
    private volatile IPosPrinterService service;
    private volatile boolean bound;

    IposPrinter(Context ctx) {
        this.ctx = ctx;
    }

    private final ServiceConnection conn = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder b) {
            service = IPosPrinterService.Stub.asInterface(b);
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            service = null;
        }
    };

    private boolean installed() {
        return !ctx.getPackageManager().queryIntentServices(new Intent(ACTION).setPackage(PKG), 0).isEmpty();
    }

    void connect() {
        if (bound || !installed()) return;
        try {
            bound = ctx.bindService(new Intent(ACTION).setPackage(PKG), conn, Context.BIND_AUTO_CREATE);
        } catch (Exception e) {
            bound = false;
        }
    }

    boolean available() {
        if (!installed()) return false;
        connect();
        long until = System.currentTimeMillis() + 2500;
        try {
            while (service == null && bound && System.currentTimeMillis() < until) Thread.sleep(100);
        } catch (InterruptedException ignored) {
        }
        return service != null;
    }

    private void await(String what, Call c) throws Exception {
        final CountDownLatch done = new CountDownLatch(1);
        final AtomicReference<Boolean> ok = new AtomicReference<>(false);
        IPosPrinterCallback cb = new IPosPrinterCallback.Stub() {
            @Override
            public void onRunResult(boolean isSuccess) {
                ok.set(isSuccess);
                done.countDown();
            }

            @Override
            public void onReturnString(String result) {
            }
        };
        c.run(service, cb);
        if (!done.await(15, TimeUnit.SECONDS)) throw new Exception("The printer did not answer (" + what + ")");
        if (!Boolean.TRUE.equals(ok.get())) throw new Exception("The printer reported a problem (" + what + ")");
    }

    interface Call {
        void run(IPosPrinterService s, IPosPrinterCallback cb) throws Exception;
    }

    void printText(String text) throws Exception {
        if (!available()) throw new Exception("The built-in print service is not running. Restart the terminal and try again.");
        if (text == null || text.isEmpty()) throw new Exception("Nothing to print");
        await("text", (s, cb) -> s.printerPrintText(text + "\n", "ST", 24, cb));
        await("print", (s, cb) -> s.printerPerformPrint(3, cb));
    }
}
