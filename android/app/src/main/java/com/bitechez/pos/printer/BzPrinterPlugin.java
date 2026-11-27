package com.bitechez.pos.printer;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * BiteChez printing on Android. The web app builds the receipt (ESC/POS bytes, the same as on desktop) and this
 * plugin only delivers it:
 *   builtin   the terminal's own printer: Sunmi (official Sunmi printer library), iMin (iMin printer SDK),
 *             iPos-family terminals such as some Telpo and Centerm models (their system print service, text only)
 *   bluetooth a paired Bluetooth Classic (SPP) printer
 *   usb       a USB printer (Android USB host, bulk transfer)
 *   lan       a network printer, raw on port 9100
 * Every print resolves only when the printer path reports success, and rejects with a plain message otherwise.
 */
@CapacitorPlugin(
    name = "BzPrinter",
    permissions = {
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN })
    }
)
public class BzPrinterPlugin extends Plugin {

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final String USB_PERMISSION = "com.bitechez.pos.USB_PERMISSION";

    /** One worker per printer path keeps jobs in order and off the UI thread. */
    private final ExecutorService builtinQueue = Executors.newSingleThreadExecutor();
    private final ExecutorService ioQueue = Executors.newCachedThreadPool();

    private SunmiPrinter sunmi;
    private IminPrinter imin;
    private IposPrinter ipos;

    @Override
    public void load() {
        Context ctx = getContext().getApplicationContext();
        sunmi = new SunmiPrinter(ctx);
        imin = new IminPrinter(ctx);
        ipos = new IposPrinter(ctx);
        // Bind early: vendor services take a moment to connect.
        builtinQueue.execute(() -> {
            sunmi.connect();
            ipos.connect();
            imin.connect();
        });
    }

    // ---------- detection ----------

    @PluginMethod
    public void detect(PluginCall call) {
        builtinQueue.execute(() -> {
            JSObject out = new JSObject();
            JSObject device = new JSObject();
            device.put("manufacturer", Build.MANUFACTURER);
            device.put("brand", Build.BRAND);
            device.put("model", Build.MODEL);
            device.put("sdk", Build.VERSION.SDK_INT);
            out.put("device", device);
            JSArray list = new JSArray();
            if (sunmi.available()) list.put(builtin("sunmi", "Sunmi built-in printer", sunmi.model()));
            else if (imin.available()) list.put(builtin("imin", "iMin built-in printer", imin.sdkName()));
            else if (ipos.available()) list.put(builtin("ipos", "Built-in printer", "system print service"));
            out.put("builtin", list);
            // Makers whose built-in printer needs an SDK we don't ship: say so instead of failing silently.
            String m = (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(Locale.ROOT);
            if (list.length() == 0 && m.contains("telpo")) out.put("note", "This Telpo model has no supported print service. Add its printer over USB or Bluetooth, or ask us about Telpo's SDK.");
            if (list.length() == 0 && m.contains("pax")) out.put("note", "PAX built-in printers need PAX's own SDK, which BiteChez does not include yet. Use a USB, Bluetooth or network printer.");
            call.resolve(out);
        });
    }

    private JSObject builtin(String vendor, String name, String detail) {
        JSObject o = new JSObject();
        o.put("vendor", vendor);
        o.put("name", name);
        o.put("detail", detail);
        return o;
    }

    @PluginMethod
    public void listBluetooth(PluginCall call) {
        if (needsBtPermission()) {
            requestPermissionForAlias("bluetooth", call, "btListAfterPermission");
            return;
        }
        resolveBluetooth(call);
    }

    @PermissionCallback
    private void btListAfterPermission(PluginCall call) {
        if (needsBtPermission()) {
            call.reject("Allow Nearby devices for BiteChez to use Bluetooth printers.");
            return;
        }
        resolveBluetooth(call);
    }

    private boolean needsBtPermission() {
        return Build.VERSION.SDK_INT >= 31 && getPermissionState("bluetooth") != PermissionState.GRANTED;
    }

    @SuppressLint("MissingPermission")
    private void resolveBluetooth(PluginCall call) {
        BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
        if (a == null) {
            call.reject("This device has no Bluetooth.");
            return;
        }
        if (!a.isEnabled()) {
            call.reject("Bluetooth is off. Turn it on, pair the printer in Android settings, then try again.");
            return;
        }
        JSArray list = new JSArray();
        Set<BluetoothDevice> bonded = a.getBondedDevices();
        if (bonded != null) {
            for (BluetoothDevice d : bonded) {
                JSObject o = new JSObject();
                o.put("address", d.getAddress());
                o.put("name", d.getName() == null ? d.getAddress() : d.getName());
                int major = d.getBluetoothClass() == null ? 0 : d.getBluetoothClass().getMajorDeviceClass();
                // 0x600 is "imaging" (printers); most cheap printers report "uncategorized" (0x1F00).
                o.put("likelyPrinter", major == 0x600 || major == 0x1F00);
                list.put(o);
            }
        }
        JSObject out = new JSObject();
        out.put("devices", list);
        call.resolve(out);
    }

    @PluginMethod
    public void listUsb(PluginCall call) {
        UsbManager um = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        JSArray list = new JSArray();
        if (um != null) {
            for (UsbDevice d : um.getDeviceList().values()) {
                boolean printer = false;
                for (int i = 0; i < d.getInterfaceCount(); i++) if (d.getInterface(i).getInterfaceClass() == UsbConstants.USB_CLASS_PRINTER) printer = true;
                JSObject o = new JSObject();
                o.put("vendorId", d.getVendorId());
                o.put("productId", d.getProductId());
                o.put("deviceName", d.getDeviceName());
                String name = Build.VERSION.SDK_INT >= 21 ? d.getProductName() : null;
                o.put("name", name == null ? String.format(Locale.ROOT, "USB %04x:%04x", d.getVendorId(), d.getProductId()) : name);
                o.put("printerClass", printer);
                o.put("permission", um.hasPermission(d));
                list.put(o);
            }
        }
        JSObject out = new JSObject();
        out.put("devices", list);
        call.resolve(out);
    }

    // ---------- printing ----------

    @PluginMethod
    public void print(PluginCall call) {
        JSObject t = call.getObject("target");
        String b64 = call.getString("b64", "");
        String text = call.getString("text", "");
        if (t == null) {
            call.reject("No printer given");
            return;
        }
        final byte[] data = Base64.decode(b64, Base64.DEFAULT);
        String kind = t.getString("kind", "");
        Runnable job;
        switch (kind) {
            case "builtin": {
                String vendor = t.getString("vendor", "");
                builtinQueue.execute(() -> {
                    try {
                        if ("sunmi".equals(vendor)) sunmi.print(data);
                        else if ("imin".equals(vendor)) imin.print(data);
                        else if ("ipos".equals(vendor)) ipos.printText(text);
                        else throw new Exception("Unknown built-in printer: " + vendor);
                        call.resolve(ok());
                    } catch (Exception e) {
                        call.reject(message(e));
                    }
                });
                return;
            }
            case "bluetooth":
                if (needsBtPermission()) {
                    call.reject("Allow Nearby devices for BiteChez in Android settings to print over Bluetooth.");
                    return;
                }
                job = () -> sendBluetooth(call, t.getString("address", ""), data);
                break;
            case "usb":
                job = () -> sendUsb(call, t.getInteger("vendorId", 0), t.getInteger("productId", 0), data);
                break;
            case "lan":
                job = () -> sendLan(call, t.getString("host", ""), t.getInteger("port", 9100), data);
                break;
            default:
                call.reject("Unknown printer type: " + kind);
                return;
        }
        ioQueue.execute(job);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject t = call.getObject("target");
        String kind = t == null ? "" : t.getString("kind", "");
        builtinQueue.execute(() -> {
            JSObject out = new JSObject();
            if ("builtin".equals(kind)) {
                String vendor = t.getString("vendor", "");
                String problem = "sunmi".equals(vendor) ? sunmi.problem() : "imin".equals(vendor) ? imin.problem() : "";
                out.put("known", "sunmi".equals(vendor) || "imin".equals(vendor));
                out.put("problem", problem);
            } else if ("lan".equals(kind)) {
                out.put("known", true);
                out.put("problem", reachable(t.getString("host", ""), t.getInteger("port", 9100)) ? "" : "Not reachable on the network");
            } else {
                out.put("known", false);
                out.put("problem", "");
            }
            call.resolve(out);
        });
    }

    @PluginMethod
    public void requestUsb(PluginCall call) {
        UsbManager um = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        UsbDevice d = findUsb(um, call.getInt("vendorId", 0), call.getInt("productId", 0));
        if (d == null) {
            call.reject("The USB printer is not connected.");
            return;
        }
        if (um.hasPermission(d)) {
            call.resolve(ok());
            return;
        }
        Context ctx = getContext();
        BroadcastReceiver r = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                try {
                    c.unregisterReceiver(this);
                } catch (Exception ignored) {
                }
                if (i.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) call.resolve(ok());
                else call.reject("USB permission was not given.");
            }
        };
        ContextCompat.registerReceiver(ctx, r, new IntentFilter(USB_PERMISSION), ContextCompat.RECEIVER_NOT_EXPORTED);
        int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 0, new Intent(USB_PERMISSION).setPackage(ctx.getPackageName()), flags);
        um.requestPermission(d, pi);
    }

    // ---------- transports ----------

    @SuppressLint("MissingPermission")
    private void sendBluetooth(PluginCall call, String address, byte[] data) {
        BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
        if (a == null || !a.isEnabled()) {
            call.reject("Bluetooth is off. Turn it on and try again.");
            return;
        }
        BluetoothSocket s = null;
        try {
            BluetoothDevice d = a.getRemoteDevice(address);
            a.cancelDiscovery();
            try {
                s = d.createRfcommSocketToServiceRecord(SPP);
                s.connect();
            } catch (Exception first) {
                // Some printers only accept an insecure link.
                try {
                    if (s != null) s.close();
                } catch (Exception ignored) {
                }
                s = d.createInsecureRfcommSocketToServiceRecord(SPP);
                s.connect();
            }
            OutputStream os = s.getOutputStream();
            for (int i = 0; i < data.length; i += 4096) os.write(data, i, Math.min(4096, data.length - i));
            os.flush();
            // Closing at once can cut off the end of the receipt on slow printers.
            Thread.sleep(Math.min(3000, 300 + data.length / 20));
            call.resolve(ok());
        } catch (Exception e) {
            call.reject("The Bluetooth printer did not connect. Check it is on, nearby and paired. (" + message(e) + ")");
        } finally {
            try {
                if (s != null) s.close();
            } catch (Exception ignored) {
            }
        }
    }

    private UsbDevice findUsb(UsbManager um, int vendorId, int productId) {
        if (um == null) return null;
        for (UsbDevice d : um.getDeviceList().values()) if (d.getVendorId() == vendorId && d.getProductId() == productId) return d;
        return null;
    }

    private void sendUsb(PluginCall call, int vendorId, int productId, byte[] data) {
        UsbManager um = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        UsbDevice d = findUsb(um, vendorId, productId);
        if (d == null) {
            call.reject("The USB printer is not connected.");
            return;
        }
        if (!um.hasPermission(d)) {
            call.reject("BiteChez needs permission for this USB printer. Open Printers and tap Reconnect.");
            return;
        }
        UsbInterface intf = null;
        UsbEndpoint out = null;
        for (int i = 0; i < d.getInterfaceCount() && out == null; i++) {
            UsbInterface it = d.getInterface(i);
            for (int e = 0; e < it.getEndpointCount(); e++) {
                UsbEndpoint ep = it.getEndpoint(e);
                if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.getDirection() == UsbConstants.USB_DIR_OUT) {
                    intf = it;
                    out = ep;
                    break;
                }
            }
        }
        if (out == null) {
            call.reject("This USB device does not take print data.");
            return;
        }
        UsbDeviceConnection c = um.openDevice(d);
        if (c == null) {
            call.reject("The USB printer could not be opened.");
            return;
        }
        try {
            if (!c.claimInterface(intf, true)) throw new Exception("The USB printer is busy.");
            int chunk = 16 * 1024;
            for (int i = 0; i < data.length; i += chunk) {
                int len = Math.min(chunk, data.length - i);
                byte[] part = new byte[len];
                System.arraycopy(data, i, part, 0, len);
                int n = c.bulkTransfer(out, part, len, 5000);
                if (n < 0) throw new Exception("The USB printer stopped taking data.");
            }
            call.resolve(ok());
        } catch (Exception e) {
            call.reject(message(e));
        } finally {
            try {
                c.releaseInterface(intf);
            } catch (Exception ignored) {
            }
            c.close();
        }
    }

    private void sendLan(PluginCall call, String host, int port, byte[] data) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(host, port), 4000);
            s.setSoTimeout(6000);
            OutputStream os = s.getOutputStream();
            os.write(data);
            os.flush();
            s.shutdownOutput();
            call.resolve(ok());
        } catch (Exception e) {
            call.reject("The printer at " + host + ":" + port + " did not answer. Check it is on and on the same Wi-Fi. (" + message(e) + ")");
        }
    }

    private boolean reachable(String host, int port) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(host, port), 1500);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static JSObject ok() {
        JSObject o = new JSObject();
        o.put("ok", true);
        return o;
    }

    static String message(Exception e) {
        String m = e.getMessage();
        return m == null || m.isEmpty() ? e.getClass().getSimpleName() : m;
    }
}
